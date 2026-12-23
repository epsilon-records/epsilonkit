import type { ManagedEkidPreloadApi } from '../../../../../preload/api/runtime/managed-ekid-api'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/** Web fallback stubs cannot manage SSH hosts. */
export function getManagedEkidApi(): ManagedEkidPreloadApi | undefined {
  return isWebClientLocation() ? undefined : window.api.runtimeEnvironments.managedEkid
}
