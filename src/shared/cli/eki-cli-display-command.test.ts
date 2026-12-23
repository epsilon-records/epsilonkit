import { describe, expect, it } from 'vitest'
import { ORCA_CLI_SHELL_LAUNCHER, epsilonkitCliDisplayToolInput } from './eki-cli-display-command'

const launcher = ORCA_CLI_SHELL_LAUNCHER

describe('epsilonkitCliDisplayToolInput', () => {
  it.each([
    ['input start', `${launcher} bot item list`, 'eki bot item list'],
    [
      'chain',
      `cd ~/home; ${launcher} a && ${launcher} b\nif ${launcher} c; then { ${launcher} d; }; fi`,
      'cd ~/home; epsilonkit a && epsilonkit b\nif epsilonkit c; then { epsilonkit d; }; fi'
    ],
    [
      'env assignment and timeout',
      `FOO=1 ${launcher} a; timeout 30 ${launcher} b`,
      'FOO=1 epsilonkit a; timeout 30 epsilonkit b'
    ],
    ['quoted env assignment', `FOO="a b" BAR='c' ${launcher} a`, `FOO="a b" BAR='c' epsilonkit a`],
    ['launcher in an assignment value', `FOO="${launcher}" ls`, `FOO="${launcher}" ls`],
    ['escaped separator', `echo \\; ${launcher} bot`, `echo \\; ${launcher} bot`],
    [
      'line continuation inside a quoted argument',
      `echo "first\\\n; ${launcher} bot"`,
      `echo "first\\\n; ${launcher} bot"`
    ],
    ['grep pattern', `rg -F '${launcher}' src`, `rg -F '${launcher}' src`],
    ['quoted argument', `echo "x; ${launcher} y"`, `echo "x; ${launcher} y"`],
    ['unclosed quote', `echo 'a; ${launcher} b`, `echo 'a; ${launcher} b`]
  ])('%s', (_case, input, expected) => {
    expect(epsilonkitCliDisplayToolInput('Bash', input)).toBe(expected)
  })

  it('rewrites only for shell tools', () => {
    expect(epsilonkitCliDisplayToolInput('Grep', `${launcher} bot`)).toBe(`${launcher} bot`)
    expect(epsilonkitCliDisplayToolInput('exec_command', `${launcher} bot`)).toBe('eki bot')
  })
})
