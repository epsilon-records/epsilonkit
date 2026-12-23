/**
 * The settings and UI keys an Orca configuration import may write.
 *
 * Import is an allow-list, not a deny-list: a key not named here is skipped, so a new secret-bearing
 * or machine-specific setting cannot leak in just because nobody updated a blocklist. The settings
 * set mirrors the portable-settings allow-list upstream (appearance, terminal, editor, source
 * control, tabs, confirmations, chat). It deliberately leaves out every setting that names a path,
 * command, environment variable, account, permission, host or secret, because importing those from
 * another install can change which code runs or expose credentials.
 */
export const IMPORTABLE_SETTING_KEYS: ReadonlySet<string> = new Set([
  // Appearance
  'theme',
  'uiLanguage',
  'appFontFamily',
  'reduceVisualEffects',
  'showTitlebarAppName',
  'showTasksButton',
  'showAutomationsButton',
  'showArtifactsButton',
  'showSkillsButton',
  'showPinnedWorktreesInGroups',
  'compactWorktreeCards',

  // Terminal
  'terminalFontSize',
  'terminalFontFamily',
  'terminalFontWeight',
  'terminalFontWeightBold',
  'terminalLineHeight',
  'terminalLigatures',
  'terminalInlineImages',
  'terminalDroppedImagesPreview',
  'terminalCursorStyle',
  'terminalCursorBlink',
  'terminalCursorOpacity',
  'terminalThemeDark',
  'terminalThemeLight',
  'terminalUseSeparateLightTheme',
  'terminalDividerColorDark',
  'terminalDividerColorLight',
  'terminalDividerThicknessPx',
  'terminalInactivePaneOpacity',
  'terminalActivePaneOpacity',
  'terminalPaneOpacityTransitionMs',
  'terminalBackgroundOpacity',
  'terminalMinimumContrastRatio',
  'terminalPaddingX',
  'terminalPaddingY',
  'terminalScrollSensitivity',
  'terminalFastScrollSensitivity',
  'terminalTuiScrollSensitivity',
  'terminalScrollbackRows',
  'terminalScrollOnUserInput',
  'terminalMouseHideWhileTyping',
  'terminalFocusFollowsMouse',
  'terminalClipboardOnSelect',
  'terminalCopyTrimsGutter',
  'terminalWordSeparator',
  'terminalShortcutPolicy',
  'terminalScopeHistoryByWorktree',
  'terminalLinkClickBehavior',
  'terminalUrlMiddleClickBehavior',

  // Editor, diffs and Markdown
  'editorFontFamily',
  'editorFontSize',
  'editorFontWeight',
  'editorLineHeight',
  'editorLigatures',
  'codeFontSmoothing',
  'editorAutoSave',
  'editorAutoSaveDelayMs',
  'editorFormatOnSave',
  'editorInsertFinalNewline',
  'editorEndOfLine',
  'editorMinimapEnabled',
  'editorInlineBlame',
  'editorWordWrap',
  'editorPreviewTabsEnabled',
  'richMarkdownSpellcheckEnabled',
  'markdownDefaultViewMode',
  'markdownReviewToolsEnabled',
  'diffDefaultView',
  'diffWordWrap',
  'diffShowWhitespace',
  'diffCollapseUnchangedRegions',
  'combinedDiffFileTreeVisibleByDefault',

  // Files, source control and tasks
  'showGitIgnoredFiles',
  'followSymlinkedDirectories',
  'sourceControlViewMode',
  'sourceControlGroupOrder',
  'sourceControlCompareAgainstUpstream',
  'branchPrefix',
  'branchPrefixCustom',
  'jiraIssueKeyCasing',
  'autoRenameBranchFromWork',
  'refreshLocalBaseRefOnWorktreeCreate',
  'prAutoRefresh',

  // Tabs, links and confirmations
  'ctrlTabOrderMode',
  'confirmClosePinnedTab',
  'tabAutoGenerateTitle',
  'openLinksInApp',
  'openLinksInAppInBackground',
  'openLinksInAppModifierInverts',
  'skipDeleteWorktreeConfirm',
  'skipCloseTerminalWithRunningProcessConfirm',
  'skipDeleteAutomationConfirm',
  'skipDeleteArtifactConfirm',
  'skipDeleteChatConfirm',

  // Agents and chat
  'defaultTuiAgent',
  'agentDefaultSurface',
  'nativeChatAutoName',
  'nativeChatScrollToLatestOnSend',
  'nativeChatTurnDiffSummary',
  'nativeChatCiResultLines',
  'nativeChatInlineVisuals',
  'nativeChatLinkPreviews',
  'nativeChatOpenedPullRequests',
  'nativeChatComposerSpellcheck',
  'nativeChatPromptSuggestions'
])

/**
 * UI keys that are user presentation preferences, not per-device state. Identity and session keys
 * (last active repo/worktree/tab, host scopes, repo/worktree id maps, pane-key maps) are left out:
 * they name objects that do not exist in the importing install, and copying them only strands state.
 */
export const IMPORTABLE_UI_KEYS: ReadonlySet<string> = new Set([
  'sidebarWidth',
  'rightSidebarOpen',
  'rightSidebarTab',
  'rightSidebarExplorerView',
  'rightSidebarWidth',
  'activityBarPosition',
  'activityBarOrder',
  'activityBarBotOrder',
  'activityBarHidden',
  'markdownTocPanelWidth',
  'combinedDiffFileTreeWidth',
  'groupBy',
  'sortBy',
  'projectOrderBy',
  'showActiveOnly',
  'hideSleepingWorkspaces',
  'hideDefaultBranchWorkspace',
  'hideAutomationGeneratedWorkspaces',
  'hideCliCreatedWorkspaces',
  'hideDetachedHeadWorkspaces',
  'hideWorkspacesFromOtherDevices',
  'hidePoppedOutWorkspaces',
  'alwaysShowDefaultBranchWorkspace',
  'hideBotCreatedWorkspaces',
  'agentsShowChildAgents',
  'agentsCompactMode',
  'agentsShowSearch',
  'agentsReadFilter',
  'agentsGroupBy',
  'activityInboxStatusFilter',
  'uiZoomLevel',
  'editorFontZoomLevel',
  'worktreeCardProperties',
  'showAgentModels',
  'agentActivityDisplayMode',
  'workspaceStatuses',
  'workspaceBoardOpacity',
  'workspaceBoardColumnWidth',
  'syncTaskStatusFromWorkspaceBoard',
  'statusBarItems',
  'statusBarVisible',
  'usagePercentageDisplay',
  'statusBarUsageMode',
  'statusBarUsageFormat',
  'browserDefaultZoomLevel'
])

/** Names that mark a credential or machine secret. Used only to explain what was skipped. */
const SECRET_KEY_PATTERN =
  /(^|_|-|[a-z])(api[-_]?key|apikey|secret|token|password|passwd|credential|passphrase|private[-_]?key|cookie|oauth|bearer|signing[-_]?key|webhook)/i

/** Names that mark a machine-specific path, command or host. Used only to explain what was skipped. */
const MACHINE_KEY_PATTERN =
  /(dir|directory|path|shell|command|cmd|binary|executable|host|url|mirror|distro|device|udid|port|proxy|account|session|env)/i

export function isSecretLikeKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key)
}

/**
 * True when a source key is not importable and should be reported as machine-specific rather than
 * a secret. Unknown keys are treated as unsupported; only secret-looking names are called secrets.
 */
export function isMachineLikeKey(key: string): boolean {
  return !isSecretLikeKey(key) && MACHINE_KEY_PATTERN.test(key)
}
