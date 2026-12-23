export type ApiObject = Record<string, unknown>
export type ExtensionCallable = (...args: unknown[]) => unknown

export { installBrowserExtensionDocumentTargets } from './browser-extension-document-targets.helper'

/** Main-only namespace listing a tab's frames with EpsilonKit's documentIds; never on `chrome`. */
export const PRELOAD_DOCUMENT_TARGETS_NAMESPACE = 'epsilonkitDocumentTargets'

/** Main's first synthetic tab id (FIRST_DISCARDED_BROWSER_TAB_ID); a test pins the two together. */
export const PRELOAD_FIRST_DISCARDED_TAB_ID = 1_000_000_000

/**
 * EpsilonKit names documents itself in webNavigation and webRequest (Electron gives main no Chromium
 * document id), but Electron's native scripting and tabs.sendMessage resolve only Chromium's ids.
 * Side-effect-free probes resolve EpsilonKit's ids to native document ids before dispatch. Only proven
 * document pairs name executeScript results. It also answers calls to a
 * discarded tab, whose id only EpsilonKit knows, with Chrome's errors instead of Electron's "No tab".
 *
 * Self-contained for the same reason as installBrowserExtensionApis: pages serialize it.
 */
