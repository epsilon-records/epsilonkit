import { useState } from 'react'
import type {
  OrcaConfigImportMode,
  OrcaConfigImportPreview
} from '../../../../../../shared/epsilonkit-profiles/orca-config-import-types'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { useMountedRef } from '../../../../hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { appStoreActions } from '@/store/actions'

export type UseOrcaConfigImportReturn = {
  open: boolean
  preview: OrcaConfigImportPreview | null
  loading: boolean
  mode: OrcaConfigImportMode
  confirmText: string
  applied: boolean
  applyError: string | null
  startPreview: () => Promise<void>
  setMode: (mode: OrcaConfigImportMode) => void
  setConfirmText: (text: string) => void
  handleApply: () => Promise<void>
  handleOpenChange: (open: boolean) => void
}

/** Overwrite is destructive, so its Apply stays disabled until this exact word is typed. */
export const ORCA_CONFIG_OVERWRITE_CONFIRMATION = 'IMPORT'

export function useOrcaConfigImport(
  // Settings may still be loading; the parent keeps hook order and apply waits for a value.
  settings: GlobalSettings | null
): UseOrcaConfigImportReturn {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<OrcaConfigImportPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<OrcaConfigImportMode>('merge')
  const [confirmText, setConfirmText] = useState('')
  const [applied, setApplied] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const mountedRef = useMountedRef()

  async function startPreview(): Promise<void> {
    if (!window.api.settings.previewOrcaConfigImport) {
      return
    }
    setOpen(true)
    setLoading(true)
    setApplied(false)
    setApplyError(null)
    setConfirmText('')
    try {
      const result = await window.api.settings.previewOrcaConfigImport({ kind: 'chooseDirectory' })
      if (!mountedRef.current) {
        return
      }
      if (result.canceled) {
        setOpen(false)
        setPreview(null)
        return
      }
      setPreview(result)
    } catch (err) {
      const message =
        readIpcErrorDetail(err) ??
        t(
          'settings.general.orcaConfigImport.unknownError',
          'Could not read the Orca configuration.'
        )
      if (mountedRef.current) {
        setPreview({ found: false, error: message })
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }

  async function handleApply(): Promise<void> {
    const plan = preview?.plans?.[mode]
    if (!settings || !plan || applied || loading) {
      return
    }
    if (mode === 'overwrite' && confirmText !== ORCA_CONFIG_OVERWRITE_CONFIRMATION) {
      return
    }
    setApplyError(null)
    try {
      if (Object.keys(plan.settings).length > 0) {
        await appStoreActions.updateSettingsOrThrow(plan.settings)
      }
      if (Object.keys(plan.ui).length > 0) {
        await window.api.ui.set(plan.ui)
      }
      if (mountedRef.current) {
        setApplied(true)
      }
    } catch (err) {
      const message =
        readIpcErrorDetail(err) ??
        t('settings.general.orcaConfigImport.applyFailed', 'Could not import the configuration.')
      if (mountedRef.current) {
        setApplyError(message)
      }
    }
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen)
    if (!nextOpen) {
      setPreview(null)
      setLoading(false)
      setApplied(false)
      setApplyError(null)
      setConfirmText('')
    }
  }

  return {
    open,
    preview,
    loading,
    mode,
    confirmText,
    applied,
    applyError,
    startPreview,
    setMode,
    setConfirmText,
    handleApply,
    handleOpenChange
  }
}
