import type { Dispatch, SetStateAction } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { BrowserScreencastFrameMetadata } from './browser-screencast-protocol'
import type { MobileBrowserViewMode } from './browser-screencast-request-parameters'
import type { SettledBrowserViewport } from './use-settled-browser-screencast-request'
import type {
  BrowserTouchLayout,
  BrowserZoomState
} from '../page-interaction/browser-touch-geometry'
import type { MobileBrowserTab } from '../../session/tabs/mobile-session-tabs'
import type { BrowserDialogState } from './mobile-browser-stream-events'

export type MobileBrowserStreamArgs = {
  addressFocusedRef: { current: boolean }
  binaryScreencastGranted: boolean
  browserViewMode: MobileBrowserViewMode
  busyRef: { current: boolean }
  cacheKey: string | null
  client: RpcClient | null
  frameMetadata: BrowserScreencastFrameMetadata | null
  frameMetadataRef: { current: BrowserScreencastFrameMetadata | null }
  /** Null while the app is away; each return to the foreground is a new value. */
  foregroundVisit: number | null
  initialFrameUri: string | null
  lastStreamCacheKeyRef: { current: string | null }
  lastZoomResetUrlRef: { current: string }
  layout: BrowserTouchLayout | null
  settledViewport: SettledBrowserViewport
  resetBrowserZoomState: () => void
  screencastSupported: boolean | null
  setAddressValue: Dispatch<SetStateAction<string>>
  setBusy: Dispatch<SetStateAction<boolean>>
  setDialog: Dispatch<SetStateAction<BrowserDialogState | null>>
  /** The host streams page prompts and relays their answers (browser.page-prompts.v1). */
  pagePromptsSupported: boolean
  /** Takes the stream's prompt and download events; true when it handled one. */
  handlePageEvent: (payload: unknown) => boolean
  clearPagePrompt: () => void
  setError: Dispatch<SetStateAction<string | null>>
  setFrameMetadata: Dispatch<SetStateAction<BrowserScreencastFrameMetadata | null>>
  setZoom: Dispatch<SetStateAction<BrowserZoomState>>
  streamGenerationRef: { current: number }
  tab: MobileBrowserTab
  worktreeId: string
  zoomRef: { current: BrowserZoomState }
}
