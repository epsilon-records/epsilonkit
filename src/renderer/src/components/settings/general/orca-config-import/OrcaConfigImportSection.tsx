import { AlertTriangle, FolderOpen, Loader2 } from 'lucide-react'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../../../ui/dialog'
import { Input } from '../../../ui/input'
import { SettingsRow, SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import {
  getOrcaConfigImportSearchEntry,
  ORCA_CONFIG_IMPORT_SECTION_ID
} from './orca-config-import-search'
import { ORCA_CONFIG_OVERWRITE_CONFIRMATION, useOrcaConfigImport } from './useOrcaConfigImport'

const KEY_NAMES_SHOWN = 8

function listKeyNames(keys: readonly string[]): string {
  const listed = keys.slice(0, KEY_NAMES_SHOWN).join(', ')
  return keys.length > KEY_NAMES_SHOWN ? `${listed}, …` : listed
}

export function OrcaConfigImportSection({
  settings
}: {
  settings: GlobalSettings
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getOrcaConfigImportSearchEntry()
  const importer = useOrcaConfigImport(settings)
  const plan = importer.preview?.plans?.[importer.mode]
  const overwrite = importer.mode === 'overwrite'
  const confirmed = !overwrite || importer.confirmText === ORCA_CONFIG_OVERWRITE_CONFIRMATION
  const hasChanges = Boolean(
    plan && (plan.summary.settingsChanged.length > 0 || plan.summary.uiChanged.length > 0)
  )

  return (
    <SettingsGroup id={ORCA_CONFIG_IMPORT_SECTION_ID} title={entry.title}>
      <SearchableSetting {...entry}>
        <SettingsRow
          label={t('settings.general.orcaConfigImport.title', 'Import from Orca')}
          description={t(
            'settings.general.orcaConfigImport.description',
            'Copy settings and interface preferences from an Orca data folder. Merge keeps your EpsilonKit choices; overwrite replaces them.'
          )}
          alignTop
          control={
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => void importer.startPreview()}
            >
              <FolderOpen className="size-4" />
              {t('settings.general.orcaConfigImport.choose', 'Choose Orca folder')}
            </Button>
          }
        />
      </SearchableSetting>

      <Dialog open={importer.open} onOpenChange={importer.handleOpenChange}>
        <DialogContent className="max-w-xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {t('settings.general.orcaConfigImport.dialogTitle', 'Import Orca configuration')}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t(
                'settings.general.orcaConfigImport.dialogDescription',
                'Only configuration is imported. Credentials, accounts, repositories, chats and other content are never copied.'
              )}
            </DialogDescription>
          </DialogHeader>

          {importer.loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t('settings.general.orcaConfigImport.loading', 'Reading the Orca configuration…')}
            </div>
          ) : importer.preview?.error ? (
            <p role="alert" className="text-xs text-destructive">
              {importer.preview.error}
            </p>
          ) : plan ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <SettingsSegmentedControl
                  value={importer.mode}
                  onChange={importer.setMode}
                  options={[
                    {
                      value: 'merge',
                      label: t('settings.general.orcaConfigImport.merge', 'Merge')
                    },
                    {
                      value: 'overwrite',
                      label: t('settings.general.orcaConfigImport.overwrite', 'Overwrite')
                    }
                  ]}
                  ariaLabel={t('settings.general.orcaConfigImport.mode', 'Import mode')}
                  size="sm"
                />
                <span className="text-xs text-muted-foreground">
                  {t('settings.general.orcaConfigImport.source', 'From {{source}}', {
                    source: importer.preview?.sourceLabel ?? 'Orca'
                  })}
                </span>
              </div>

              {overwrite ? (
                <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <p className="text-destructive">
                    {t(
                      'settings.general.orcaConfigImport.overwriteWarning',
                      'Overwrite replaces the settings and interface preferences below with the Orca values. This cannot be undone.'
                    )}
                  </p>
                </div>
              ) : null}

              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  {t(
                    'settings.general.orcaConfigImport.summary',
                    '{{settings}} settings and {{ui}} interface preferences will change.',
                    {
                      settings: plan.summary.settingsChanged.length,
                      ui: plan.summary.uiChanged.length
                    }
                  )}
                </p>
                {plan.summary.conflicts.length > 0 ? (
                  <p>
                    {overwrite
                      ? t(
                          'settings.general.orcaConfigImport.conflictsOverwrite',
                          '{{count}} values you already changed will be replaced.',
                          { count: plan.summary.conflicts.length }
                        )
                      : t(
                          'settings.general.orcaConfigImport.conflictsMerge',
                          '{{count}} values you already changed are kept.',
                          { count: plan.summary.conflicts.length }
                        )}
                  </p>
                ) : null}
                {plan.summary.settingsChanged.length > 0 ? (
                  <p className="select-text wrap-anywhere">
                    {t('settings.general.orcaConfigImport.changedSettings', 'Settings: {{keys}}', {
                      keys: listKeyNames(plan.summary.settingsChanged)
                    })}
                  </p>
                ) : null}
                {plan.summary.uiChanged.length > 0 ? (
                  <p className="select-text wrap-anywhere">
                    {t('settings.general.orcaConfigImport.changedUi', 'Interface: {{keys}}', {
                      keys: listKeyNames(plan.summary.uiChanged)
                    })}
                  </p>
                ) : null}
                {plan.summary.skippedSecrets.length > 0 ? (
                  <p className="select-text wrap-anywhere">
                    {t(
                      'settings.general.orcaConfigImport.skippedSecrets',
                      'Credentials skipped: {{keys}}',
                      { keys: listKeyNames(plan.summary.skippedSecrets) }
                    )}
                  </p>
                ) : null}
                {plan.summary.skippedUnsupported.length > 0 ? (
                  <p className="select-text wrap-anywhere">
                    {t(
                      'settings.general.orcaConfigImport.skippedUnsupported',
                      'Not portable, left behind: {{keys}}',
                      { keys: listKeyNames(plan.summary.skippedUnsupported) }
                    )}
                  </p>
                ) : null}
              </div>

              {overwrite ? (
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">
                    {t(
                      'settings.general.orcaConfigImport.confirmLabel',
                      'Type {{word}} to confirm',
                      { word: ORCA_CONFIG_OVERWRITE_CONFIRMATION }
                    )}
                  </span>
                  <Input
                    value={importer.confirmText}
                    onChange={(event) => importer.setConfirmText(event.target.value)}
                    placeholder={ORCA_CONFIG_OVERWRITE_CONFIRMATION}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              ) : null}

              {importer.applied ? (
                <p className="text-xs text-muted-foreground">
                  {t('settings.general.orcaConfigImport.applied', 'Configuration imported.')}
                </p>
              ) : null}
              {importer.applyError ? (
                <p role="alert" className="text-xs text-destructive">
                  {importer.applyError}
                </p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => importer.handleOpenChange(false)}>
              {t('settings.general.orcaConfigImport.cancel', 'Cancel')}
            </Button>
            <Button
              variant={overwrite ? 'destructive' : 'default'}
              size="sm"
              disabled={!hasChanges || !confirmed || importer.applied}
              onClick={() => void importer.handleApply()}
            >
              {overwrite
                ? t('settings.general.orcaConfigImport.applyOverwrite', 'Overwrite EpsilonKit')
                : t('settings.general.orcaConfigImport.applyMerge', 'Merge into EpsilonKit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsGroup>
  )
}
