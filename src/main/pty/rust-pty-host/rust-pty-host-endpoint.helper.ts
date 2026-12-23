export type DetachedRustPtySessionSummary = {
  ptyId: number
  pid: number
  ptsName?: string
  cols: number
  rows: number
  isAlive: boolean
  fgPgid: number
  hasJob: boolean
  usesSystemConpty: boolean
  meta?: string
}
