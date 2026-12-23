// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { OrcaConfigImportPreview } from '../../../../../../shared/epsilonkit-profiles/orca-config-import-types'
import { getDefaultSettings } from '../../../../../../shared/epsilonkit-profiles/constants'
import { useAppStore } from '@/store'
import { ORCA_CONFIG_OVERWRITE_CONFIRMATION, useOrcaConfigImport } from './useOrcaConfigImport'

afterEach(() => vi.unstubAllGlobals())

const emptySummary = {
  settingsChanged: [] as string[],
  uiChanged: [] as string[],
  conflicts: [] as string[],
  skippedSecrets: [] as string[],
  skippedUnsupported: [] as string[]
}

const preview: OrcaConfigImportPreview = {
  found: true,
  sourceLabel: 'orca',
  sourceKind: 'sqlite',
  plans: {
    merge: {
      settings: { theme: 'light' },
      ui: { groupBy: 'none' },
      summary: {
        ...emptySummary,
        settingsChanged: ['theme'],
        uiChanged: ['groupBy']
      }
    },
    overwrite: {
      settings: { theme: 'light', terminalFontSize: 20 },
      ui: { groupBy: 'none' },
      summary: {
        ...emptySummary,
        settingsChanged: ['theme', 'terminalFontSize'],
        uiChanged: ['groupBy'],
        skippedSecrets: ['opencodeSessionCookie']
      }
    }
  }
}

function stubApi(settings: ReturnType<typeof getDefaultSettings>) {
  const set = vi.fn().mockImplementation(async (updates) => ({ ...settings, ...updates }))
  const uiSet = vi.fn().mockResolvedValue(undefined)
  const previewOrcaConfigImport = vi.fn().mockResolvedValue(preview)
  vi.stubGlobal('api', {
    settings: { set, previewOrcaConfigImport },
    ui: { set: uiSet }
  })
  return { set, uiSet, previewOrcaConfigImport }
}

it('applies the merge plan by default and writes both settings and UI', async () => {
  const settings = getDefaultSettings('/home/test')
  useAppStore.setState({ settings })
  const api = stubApi(settings)
  const { result } = renderHook(() => useOrcaConfigImport(settings))

  await act(() => result.current.startPreview())
  expect(result.current.open).toBe(true)
  expect(result.current.preview?.sourceLabel).toBe('orca')

  await act(() => result.current.handleApply())

  expect(api.set).toHaveBeenCalledWith({ theme: 'light' })
  expect(api.uiSet).toHaveBeenCalledWith({ groupBy: 'none' })
  expect(result.current.applied).toBe(true)
})

it('refuses overwrite until IMPORT is typed, then applies the overwrite plan', async () => {
  const settings = getDefaultSettings('/home/test')
  useAppStore.setState({ settings })
  const api = stubApi(settings)
  const { result } = renderHook(() => useOrcaConfigImport(settings))

  await act(() => result.current.startPreview())
  await act(() => result.current.setMode('overwrite'))
  await act(() => result.current.handleApply())
  expect(api.set).not.toHaveBeenCalled()

  await act(() => result.current.setConfirmText(ORCA_CONFIG_OVERWRITE_CONFIRMATION))
  await act(() => result.current.handleApply())
  expect(api.set).toHaveBeenCalledWith({ theme: 'light', terminalFontSize: 20 })
  expect(api.uiSet).toHaveBeenCalledWith({ groupBy: 'none' })
})

it('closes the dialog without applying when the folder picker is canceled', async () => {
  const settings = getDefaultSettings('/home/test')
  useAppStore.setState({ settings })
  const set = vi.fn()
  const uiSet = vi.fn()
  vi.stubGlobal('api', {
    settings: {
      set,
      previewOrcaConfigImport: vi.fn().mockResolvedValue({ found: false, canceled: true })
    },
    ui: { set: uiSet }
  })
  const { result } = renderHook(() => useOrcaConfigImport(settings))

  await act(() => result.current.startPreview())

  expect(result.current.open).toBe(false)
  expect(result.current.preview).toBeNull()
  expect(set).not.toHaveBeenCalled()
})
