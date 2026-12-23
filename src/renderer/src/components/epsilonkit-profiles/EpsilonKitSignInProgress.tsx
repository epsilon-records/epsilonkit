import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { CopyTextButton } from '@/components/clipboard/CopyTextButton'
import { Button } from '../ui/button'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { useMountedRef } from '@/hooks/useMountedRef'
import { cn } from '@/lib/class-names'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

function showCopyError(error: unknown): void {
  console.warn('Could not copy the EpsilonKit sign-in link:', error)
  toast.error(
    translate('auto.components.EpsilonKitSignInProgress.copyFailed', 'Could not copy the link.')
  )
}

export function EpsilonKitSignInButton({
  children,
  disabled,
  onConnected,
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'onClick' | 'type'> & {
  onConnected?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const connect = appStoreActions.connectCurrentEpsilonKitProfile
  const signingIn = useAppStoreKey(
    'epsilonkitProfileSignInProgress',
    (epsilonkitProfileSignInProgress) => Boolean(epsilonkitProfileSignInProgress)
  )
  const mountedRef = useMountedRef()
  return (
    <Button
      {...props}
      type="button"
      disabled={disabled || signingIn}
      onClick={() => {
        void connect().then((result) => {
          if (mountedRef.current && result?.status === 'connected') {
            onConnected?.()
          }
        })
      }}
    >
      {signingIn ? (
        <>
          <Loader2 className="animate-spin" />
          {t('auto.components.EpsilonKitSignInProgress.signingIn', 'Signing in…')}
        </>
      ) : (
        children
      )}
    </Button>
  )
}

export function EpsilonKitSignInWaitNotice({
  className,
  cancelLabel
}: {
  className?: string
  cancelLabel?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const link = useAppStoreKey(
    'epsilonkitProfileSignInProgress',
    (epsilonkitProfileSignInProgress) => epsilonkitProfileSignInProgress?.link
  )
  if (!link) {
    return null
  }
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-0.5 text-xs text-muted-foreground',
        className
      )}
    >
      <span className="pr-2">
        {t(
          'auto.components.EpsilonKitSignInProgress.waiting',
          'Waiting for sign-in in your browser'
        )}
      </span>
      <span aria-hidden>·</span>
      <CopyTextButton
        variant="link"
        showLabel
        text={link}
        label={t('auto.components.EpsilonKitSignInProgress.copyLink', 'Copy sign-in link')}
        onCopyError={showCopyError}
      />
      <span aria-hidden>·</span>
      <Button
        type="button"
        variant="link"
        size="xs"
        onClick={() => void window.api.epsilonkitProfiles.cancelSignIn().catch(() => {})}
      >
        {cancelLabel ?? t('auto.components.EpsilonKitSignInProgress.cancel', 'Cancel')}
      </Button>
    </div>
  )
}
