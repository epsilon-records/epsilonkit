import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  statSync
} from 'node:fs'
import { dirname } from 'node:path'
import Database from '../sqlite/sync-database'

const COPY_ATTEMPTS = 8

/** Copies share disk blocks where the file system can (APFS), so a large chat history is instant. */
export function copyFileSharingBlocks(source: string, target: string): void {
  copyFileSync(source, target, constants.COPYFILE_FICLONE)
}

function fileState(path: string): string {
  const { size, mtimeNs, ino } = statSync(path, { bigint: true })
  return `${ino}:${size}:${mtimeNs}`
}

/**
 * Copy a database Orca may be writing right now, without opening it: opening would touch its
 * lock and shared-memory files. Orca appends to the `-wal` file and changes the main file only at
 * a checkpoint, so an unchanged main file proves both copies belong together. SQLite ignores a
 * half-copied last write in the `-wal` file by its checksum.
 */
export function copyLiveDatabase(source: string, target: string): void {
  mkdirSync(dirname(target), { recursive: true })
  for (let attempt = 1; attempt <= COPY_ATTEMPTS; attempt += 1) {
    rmSync(target, { force: true })
    rmSync(`${target}-wal`, { force: true })
    const before = fileState(source)
    copyFileSharingBlocks(source, target)
    if (existsSync(`${source}-wal`)) {
      try {
        copyFileSharingBlocks(`${source}-wal`, `${target}-wal`)
      } catch (error) {
        // Orca closed the database in between, which moves the -wal content into the main file.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error
        }
      }
    }
    if (fileState(source) === before) {
      verifyCopiedDatabase(target)
      return
    }
  }
  throw new Error(`Orca kept changing ${source} while it was being copied`)
}

function verifyCopiedDatabase(path: string): void {
  const db = new Database(path, { fileMustExist: true })
  try {
    const result = db.pragma('quick_check(1)', { simple: true })
    if (result !== 'ok') {
      throw new Error(`The copy of ${path} is damaged: ${String(result)}`)
    }
  } finally {
    db.close()
  }
}
