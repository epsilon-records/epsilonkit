import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, dialog } from 'electron'
import { prepareEarlyMainUiLanguage, translateMain } from '../../i18n/main-i18n'
import {
  setUpFromOrcaOnFirstStart,
  type OrcaFirstStartReport
} from '../../orca-first-start/orca-first-start'
import { findOrcaSetup, ORCA_SETUP_SOURCE_ENV } from '../../orca-first-start/orca-setup-location'
import { getDefaultWorkspaceDir } from '../../../shared/orca-profiles/constants'
import { isBackgroundLaunch } from '../../window/activation/foreground-activation-policy'
import { handleMainProcessPreflightFailure } from '../main-process-preflight-failure'

/** Returns false when the copy failed and the start has to stop. */
export function completeOrcaFirstStart(userDataPath: string, isServeMode: boolean): boolean {
  try {
    runOrcaFirstStart({ userDataPath, showSummary: !isServeMode && !isBackgroundLaunch() })
    return true
  } catch (error) {
    handleMainProcessPreflightFailure(error)
    return false
  }
}

/** Runs once, under the profile lock and before any store opens. Throws when the copy fails. */
function runOrcaFirstStart(options: { userDataPath: string; showSummary: boolean }): void {
  // Development and test starts use throwaway profiles, so they copy only when asked to.
  if (!app.isPackaged && !process.env[ORCA_SETUP_SOURCE_ENV]) {
    return
  }
  const homeDir = homedir()
  const result = setUpFromOrcaOnFirstStart({
    source: findOrcaSetup({
      homeDir,
      platform: process.platform,
      env: process.env,
      targetUserData: options.userDataPath
    }),
    target: { userData: options.userDataPath, home: join(homeDir, '.epsilonkit') },
    workspaceDir: getDefaultWorkspaceDir(homeDir)
  })
  if (result.state === 'failed') {
    const reason = result.error instanceof Error ? result.error.message : String(result.error)
    // Starting empty would hide the problem and use up the first start; quitting keeps it repeatable.
    throw new Error(
      translateMain(
        'orcaFirstStart.failed',
        'EpsilonKit could not copy your Orca setup. Orca was not changed. Open EpsilonKit again to retry. Reason: {{reason}}',
        { reason }
      )
    )
  }
  if (result.state === 'copied') {
    console.log('[orca-first-start] copied the Orca setup:', JSON.stringify(result.report))
    if (options.showSummary) {
      void showOrcaFirstStartSummary(result.report)
    }
  }
}

async function showOrcaFirstStartSummary(report: OrcaFirstStartReport): Promise<void> {
  await app.whenReady()
  await prepareEarlyMainUiLanguage()
  await dialog.showMessageBox({
    type: 'info',
    title: translateMain('orcaFirstStart.title', 'Your Orca setup was copied'),
    message: translateMain(
      'orcaFirstStart.copied',
      'Copied from Orca: {{bots}} bots, {{chats}} chats, {{items}} items, {{automations}} automations and {{projects}} projects, with your settings.',
      {
        bots: report.bots,
        chats: report.chats,
        items: report.items,
        automations: report.automations,
        projects: report.projects
      }
    ),
    detail: translateMain(
      'orcaFirstStart.detail',
      'All bots are paused and all automations are off, so nothing runs twice. Pause a bot in Orca before you turn it on here.\n\nSign in again to: your account, Slack, Linear, GitHub connections, Google, Telegram, other connected services, extra Claude and Codex accounts, and paired phones and servers.\n\nNot copied: open terminals, running work, messages between bots and usage history. Orca was not changed.'
    )
  })
}
