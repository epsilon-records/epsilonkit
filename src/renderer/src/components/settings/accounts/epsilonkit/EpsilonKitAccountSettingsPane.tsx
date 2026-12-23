import { useState } from 'react'
import { BookOpen, CircleUserRound, Files, Info, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useEpsilonKitProfileAuthStatusRefresh } from '@/components/epsilonkit-profiles/use-epsilonkit-profile-auth-status-refresh'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { EpsilonKitProfileSignOutConfirmDialog } from '../../../epsilonkit-profiles/EpsilonKitProfileSignOutConfirmDialog'
import {
  EpsilonKitSignInButton,
  EpsilonKitSignInWaitNotice
} from '../../../epsilonkit-profiles/EpsilonKitSignInProgress'
import { isEpsilonKitCloudConsoleAvailable } from '../../../../../../shared/epsilonkit-cloud-console'
import {
  getDesktopReportingOrgIds,
  getEpsilonKitCloudTeamCapabilities
} from '../../../../../../shared/epsilonkit-profiles/epsilonkit-cloud-team-policy'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import { LinkedAccountsSettings } from './LinkedAccountsSettings'
import { EpsilonKitConsoleRow } from './EpsilonKitConsoleRow'
import { appStoreActions } from '@/store/actions'

export function accountStatusCopy(
  state: 'local' | 'unconfigured' | 'connected' | 'reconnect-required' | undefined,
  email: string | undefined,
  t: Translate = translate
): string {
  if (state === 'connected') {
    return email ?? t('auto.components.settings.epsilonkitAccount.connected', 'Connected')
  }
  if (state === 'reconnect-required') {
    return t(
      'auto.components.settings.epsilonkitAccount.reconnectRequired',
      'Your session expired. Sign in again to use cloud features.'
    )
  }
  if (state === 'unconfigured') {
    return t(
      'auto.components.settings.epsilonkitAccount.unavailable',
      'EpsilonKit sign-in is unavailable in this build.'
    )
  }
  if (state === 'local') {
    return t(
      'auto.components.settings.epsilonkitAccount.signedOut',
      'Sign in to use Artifacts, EpsilonKit Relay and other cloud features.'
    )
  }
  return t('auto.components.settings.epsilonkitAccount.checking', 'Checking account status…')
}

function AccountBenefit({
  icon: Icon,
  title,
  description,
  className
}: {
  icon: typeof Files
  title: string
  description: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

/** An EpsilonKit account's row: who it is, its status line, then the row's actions. */
export function EpsilonKitAccountHeader({
  name,
  line,
  children
}: {
  name: string | undefined
  line: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CircleUserRound className="size-5" />
      </div>
      <div className="min-w-0 grow basis-48 space-y-1">
        <p className="text-sm font-medium">
          {name?.trim() ||
            t('auto.components.settings.epsilonkitAccount.account', 'EpsilonKit account')}
        </p>
        <p className="text-xs text-muted-foreground wrap-anywhere">{line}</p>
      </div>
      {children}
    </div>
  )
}

export function EpsilonKitAccountSettingsPane(): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const authStatus = useAppStoreKey('epsilonkitProfileAuthStatus')
  const signOut = appStoreActions.signOutCurrentEpsilonKitProfile
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const connected = authStatus?.state === 'connected'
  const canConnect = authStatus?.configured === true
  const teamCapabilities = getEpsilonKitCloudTeamCapabilities(authStatus)
  const policy = teamCapabilities?.teamPolicy
  const reportingOrgIds = getDesktopReportingOrgIds(teamCapabilities)
  const reportingTeams =
    authStatus?.organizations
      ?.filter(({ orgId }) => reportingOrgIds.includes(orgId))
      .map(({ name }) => name) ?? []
  const showReporting = reportingOrgIds.length > 0
  const reportingDetails = t(
    'auto.components.settings.epsilonkitAccount.reportingDetails',
    'Device reporting details'
  )

  useEpsilonKitProfileAuthStatusRefresh()

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const result = await signOut()
    setSigningOut(false)
    if (result) {
      setSignOutOpen(false)
    }
  }

  return (
    <>
      <div className="space-y-6">
        <EpsilonKitAccountHeader
          name={authStatus?.cloud?.displayName}
          line={accountStatusCopy(authStatus?.state, authStatus?.cloud?.email, t)}
        >
          {connected ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={signingOut}
              onClick={() => setSignOutOpen(true)}
            >
              {t('auto.components.settings.epsilonkitAccount.signOut', 'Sign out')}
            </Button>
          ) : (
            <EpsilonKitSignInButton size="sm" disabled={!canConnect}>
              {authStatus?.state === 'reconnect-required'
                ? t('auto.components.settings.epsilonkitAccount.signInAgain', 'Sign in again')
                : t('auto.components.settings.epsilonkitAccount.signIn', 'Sign in to EpsilonKit')}
            </EpsilonKitSignInButton>
          )}
          {connected ? null : <EpsilonKitSignInWaitNotice className="basis-full" />}
        </EpsilonKitAccountHeader>

        {authStatus?.managedGate?.managed && (
          <p className="text-settings-detail text-muted-foreground">
            {t(
              'auto.components.settings.epsilonkitAccount.mdmManaged',
              'Sign-in is required on this device by your organization.'
            )}
          </p>
        )}

        {policy && (
          <div className="flex items-center gap-1 text-settings-detail text-muted-foreground">
            <p>
              {t(
                'auto.components.settings.epsilonkitAccount.managed',
                'Your team manages some EpsilonKit settings.'
              )}
            </p>
            {showReporting && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={reportingDetails}
                  >
                    <Info aria-hidden className="size-3.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  aria-label={reportingDetails}
                  className="w-80 max-w-[calc(100vw-2rem)]"
                >
                  <div className="space-y-2 p-3 text-sm">
                    <p>
                      {reportingTeams.length === reportingOrgIds.length
                        ? t(
                            'auto.components.settings.epsilonkitAccount.deviceReportNamedViewers',
                            'Owners and admins at {{teams}} can view reports from this device.',
                            { teams: new Intl.ListFormat(locale).format(reportingTeams) }
                          )
                        : t(
                            'auto.components.settings.epsilonkitAccount.deviceReportViewers',
                            'Team owners and admins can view reports from this device.'
                          )}
                    </p>
                    <p>
                      {t(
                        'auto.components.settings.epsilonkitAccount.reportingDisclosure',
                        'The Devices view shows your EpsilonKit version, release channel, device name, platform, update status, required plugins EpsilonKit couldn’t install, and when the device last reported.'
                      )}
                    </p>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}
        {isEpsilonKitCloudConsoleAvailable(authStatus) ? <EpsilonKitConsoleRow /> : null}
        {connected ? (
          <LinkedAccountsSettings hostId={LOCAL_EXECUTION_HOST_ID} hostName={null} />
        ) : null}

        <div className="@container/benefits space-y-4 border-t border-border/60 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            {t(
              'auto.components.settings.epsilonkitAccount.benefitsTitle',
              'Included with your account'
            )}
          </p>
          <div className="space-y-5">
            <div className="grid gap-5 @min-[480px]/benefits:grid-cols-2 @min-[480px]/benefits:gap-0 @min-[480px]/benefits:divide-x @min-[480px]/benefits:divide-border/60">
              <AccountBenefit
                icon={Files}
                className="@min-[480px]/benefits:pr-6"
                title={t(
                  'auto.components.settings.epsilonkitAccount.artifactsTitle',
                  'Artifact sharing'
                )}
                description={t(
                  'auto.components.settings.epsilonkitAccount.artifactsDescription',
                  'Publish HTML and Markdown files, then manage every shared link from EpsilonKit.'
                )}
              />
              <AccountBenefit
                icon={Smartphone}
                className="@min-[480px]/benefits:pl-6"
                title={t(
                  'auto.components.settings.epsilonkitAccount.relayTitle',
                  'EpsilonKit Relay'
                )}
                description={t(
                  'auto.components.settings.epsilonkitAccount.relayDescription',
                  'Connect EpsilonKit Mobile to this desktop across cellular or any Wi-Fi.'
                )}
              />
            </div>
            {/* Put the third benefit below at full width so it cannot squeeze the existing pair. */}
            <AccountBenefit
              icon={BookOpen}
              className="border-t border-border/60 pt-5"
              title={t('auto.components.settings.epsilonkitAccount.skillsTitle', 'Skill sharing')}
              description={t(
                'auto.components.settings.epsilonkitAccount.skillsDescription',
                'Share skills through an unlisted link and install them on other devices.'
              )}
            />
          </div>
        </div>
      </div>

      <EpsilonKitProfileSignOutConfirmDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        onConfirm={() => void confirmSignOut()}
        signingOut={signingOut}
      />
    </>
  )
}
