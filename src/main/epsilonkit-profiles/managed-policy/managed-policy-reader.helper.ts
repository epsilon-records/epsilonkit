export type WindowsRegQueryResult = {
  code: number | null
  stdout: string
  timedOut: boolean
  outputTruncated?: boolean
}
