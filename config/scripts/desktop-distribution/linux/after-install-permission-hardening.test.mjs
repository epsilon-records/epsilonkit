import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const scriptPath = join(
  import.meta.dirname,
  '../../../../resources/linux/packaging/after-install.sh'
)
const scriptSource = readFileSync(scriptPath, 'utf8')
const roots = []

// The postinst hardcodes /opt and /usr/bin; relocating them into a temp root lets the
// real script run unprivileged while keeping every guard and chmod under test.
function runRelocated(setup) {
  const root = mkdtempSync(join(tmpdir(), 'epsilonkit-after-install-'))
  roots.push(root)
  mkdirSync(join(root, 'opt'), { recursive: true })
  mkdirSync(join(root, 'usr/bin'), { recursive: true })
  setup(root)
  const relocated = scriptSource
    .replaceAll('/opt', `${root}/opt`)
    .replaceAll('/usr/bin', `${root}/usr/bin`)
  const relocatedPath = join(root, 'after-install.sh')
  writeFileSync(relocatedPath, relocated)
  execFileSync('bash', [relocatedPath])
  return root
}

const mode = (path) => lstatSync(path).mode & 0o7777

afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe.skipIf(process.platform === 'win32')('after-install.sh permission hardening', () => {
  it('never chmods through a symlinked install root', () => {
    const root = runRelocated((r) => {
      mkdirSync(join(r, 'victim'))
      // chmod via execFileSync after mkdir: umask would otherwise clear the write bits under test.
      execFileSync('chmod', ['777', join(r, 'victim')])
      symlinkSync(join(r, 'victim'), join(r, 'opt/EpsilonKit'))
    })
    expect(mode(join(root, 'victim'))).toBe(0o777)
  })

  it('never sets setuid through a planted chrome-sandbox symlink', () => {
    const root = runRelocated((r) => {
      mkdirSync(join(r, 'opt/epsilonkit-ide'))
      writeFileSync(join(r, 'victim-bin'), '#!/bin/sh\n')
      symlinkSync(join(r, 'victim-bin'), join(r, 'opt/epsilonkit-ide/chrome-sandbox'))
    })
    expect(mode(join(root, 'victim-bin')) & 0o4000).toBe(0)
  })

  it('still strips group/world write bits and registers the CLI shim on a real tree', () => {
    const root = runRelocated((r) => {
      mkdirSync(join(r, 'opt/epsilonkit/resources/bin'), { recursive: true })
      writeFileSync(join(r, 'opt/epsilonkit/resources/bin/eki'), '#!/bin/sh\n')
      execFileSync('chmod', ['755', join(r, 'opt/epsilonkit/resources/bin/eki')])
      writeFileSync(join(r, 'opt/epsilonkit/resources/loose-file'), 'x')
      execFileSync('chmod', ['777', join(r, 'opt/epsilonkit/resources')])
      execFileSync('chmod', ['666', join(r, 'opt/epsilonkit/resources/loose-file')])
    })
    expect(mode(join(root, 'opt/epsilonkit/resources')) & 0o022).toBe(0)
    expect(mode(join(root, 'opt/epsilonkit/resources/loose-file')) & 0o022).toBe(0)
    // Case-insensitive: on macOS dev machines the /opt/EpsilonKit candidate matches this opt/epsilonkit tree first.
    expect(readlinkSync(join(root, 'usr/bin/eki')).toLowerCase()).toBe(
      join(root, 'opt/epsilonkit/resources/bin/eki').toLowerCase()
    )
  })

  it('chmods each find match per-path so a hardened parent precedes every child lstat', () => {
    // "{} +" batches paths and runs chmod after the whole walk, reopening the window where a
    // local user swaps an lstat-ed path for a symlink before root chmods it. The race itself
    // cannot be exercised deterministically, so pin the shape of the walk instead.
    expect(scriptSource).not.toContain('{} +')
    expect(scriptSource).toContain('-exec chmod go-w {} \\;')
  })
})

describe.skipIf(process.platform !== 'linux')('EpsilonKit package CLI', () => {
  it.each(['remove', '0'])(
    'keeps EpsilonKit untouched across install, upgrade and %s',
    (action) => {
      const root = runRelocated((r) => {
        const app = join(r, 'opt/EpsilonKit')
        mkdirSync(join(app, 'resources/bin'), { recursive: true })
        const shim = readFileSync(join(scriptPath, '../../bin/eki'))
        writeFileSync(join(app, 'resources/bin/eki'), shim, { mode: 0o755 })
        writeFileSync(
          join(app, 'epsilonkit-ide'),
          '#!/bin/sh\nset -eu\ntest "$ELECTRON_RUN_AS_NODE" = 1\ntest -z "${ORCA_SESSION_ID-}" || exit 1\nprintf "%s\\n" "$@"\n',
          { mode: 0o755 }
        )
        symlinkSync(
          '/opt/EpsilonKit/resources/bin/epsilonkit-ide',
          join(r, 'usr/bin/epsilonkit-ide')
        )
      })
      const cli = join(root, 'usr/bin/eki')
      const remove = readFileSync(join(scriptPath, '../after-remove.sh'), 'utf8')
        .replaceAll('/opt/', `${root}/opt/`)
        .replaceAll('/usr/bin/', `${root}/usr/bin/`)
      execFileSync('bash', ['-c', remove, 'postrm', '1'])
      expect(
        execFileSync(cli, ['two words'], {
          env: {
            PATH: process.env.PATH,
            ORCA_CLI_COMMAND: '/bin/false',
            ORCA_SESSION_ID: 'foreign'
          },
          encoding: 'utf8'
        })
      ).toBe(
        `${join(root, 'opt/EpsilonKit/resources/app.asar.unpacked/out/cli/index.js')}\ntwo words\n`
      )
      execFileSync('bash', ['-c', remove, 'postrm', action])
      expect(existsSync(cli)).toBe(false)
      expect(readlinkSync(join(root, 'usr/bin/epsilonkit-ide'))).toBe(
        '/opt/EpsilonKit/resources/bin/epsilonkit-ide'
      )
    }
  )
})
