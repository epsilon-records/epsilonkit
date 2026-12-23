export type PreparedBrowserExtensionDirectory = {
  directory: string
  extensionId: string
  /** Changes whenever the worker's scripts change; null means re-register on every load. */
  workerSignature: string | null
  hasWorker: boolean
}
