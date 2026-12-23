import { ModalBoundary } from '@/app-shell/root-surfaces/app-root-surface-boundaries'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const EpsilonKitYamlTrustDialog = lazy(() => import('./EpsilonKitYamlTrustDialog'))

/** Mounted at the app root so trust prompts work from Settings and toasts when the sidebar is unmounted. */
export function EpsilonKitYamlTrustDialogHost(): React.JSX.Element | null {
  const open = useAppStoreKey(
    'activeModal',
    (activeModal) => activeModal === 'confirm-epsilonkit-yaml-hooks'
  )
  return open ? (
    <ModalBoundary boundaryId="modal.orca-yaml-trust" resetKey>
      <EpsilonKitYamlTrustDialog />
    </ModalBoundary>
  ) : null
}
