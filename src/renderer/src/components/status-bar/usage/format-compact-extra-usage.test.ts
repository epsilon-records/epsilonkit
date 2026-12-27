import { afterEach, beforeEach, expect, it } from 'vitest'
import { i18n, translate as t } from '@/i18n/i18n'
import de from '@/i18n/locales/de.json'
import es from '@/i18n/locales/es.json'
import fr from '@/i18n/locales/fr.json'
import pt from '@/i18n/locales/pt.json'
import ru from '@/i18n/locales/ru.json'
import { formatCreditCount } from '../../../../../shared/agent-usage/display/credit-count-format'
import { formatCurrencyAmount } from '../../../../../shared/agent-usage/display/currency-format'
import { formatCompactExtraUsage } from './format-compact-extra-usage'
import { renderUncappedBalanceLine } from './provider-extra-usage-section'

const TEST_CATALOGS = { de, es, fr, pt, ru } as const

let previousLanguage: string
let previousBundles: Map<string, Record<string, unknown> | undefined>

const currency = (balance: number | null) => ({
  enabled: true,
  disabledReason: null,
  resetsAt: null,
  unit: 'currency' as const,
  balance,
  currencyCode: 'USD',
  spent: null,
  spendLimit: null,
  spentPercent: null
})

const credits = (balance: number, unlimited = false) => ({
  enabled: true,
  disabledReason: null,
  resetsAt: null,
  unit: 'credits' as const,
  balance,
  unlimited
})

beforeEach(async () => {
  previousLanguage = i18n.language
  previousBundles = new Map()
  for (const [locale, catalog] of Object.entries(TEST_CATALOGS)) {
    previousBundles.set(locale, structuredClone(i18n.getResourceBundle(locale, 'translation')))
    i18n.addResourceBundle(locale, 'translation', catalog, true, true)
  }
  await i18n.changeLanguage('en')
})

afterEach(async () => {
  for (const [locale, bundle] of previousBundles) {
    i18n.removeResourceBundle(locale, 'translation')
    if (bundle) {
      i18n.addResourceBundle(locale, 'translation', bundle)
    }
  }
  await i18n.changeLanguage(previousLanguage)
})

it('names a currency balance', () => {
  expect(formatCompactExtraUsage(currency(12), t)).toBe(`${formatCurrencyAmount(12, 'USD')} bal`)
})

it('an unavailable currency balance is blank', () => {
  expect(formatCompactExtraUsage(currency(null), t)).toBe('')
})

it('pluralizes unit balances using the rounded displayed count in English', () => {
  const cases: [number, string, string][] = [
    [-1, '0 usage units', '0 usage units available'],
    [Number.NaN, '0 usage units', '0 usage units available'],
    [0, '0 usage units', '0 usage units available'],
    [0.4, '0 usage units', '0 usage units available'],
    [0.5, '1 usage unit', '1 usage unit available'],
    [0.8, '1 usage unit', '1 usage unit available'],
    [1, '1 usage unit', '1 usage unit available'],
    [1.2, '1 usage unit', '1 usage unit available'],
    [1.5, '2 usage units', '2 usage units available'],
    [40, '40 usage units', '40 usage units available']
  ]
  for (const [balance, chip, line] of cases) {
    expect(formatCompactExtraUsage(credits(balance), t)).toBe(chip)
    expect(renderUncappedBalanceLine(credits(balance), t)).toBe(line)
  }
  expect(formatCompactExtraUsage(credits(0, true), t)).toBe('Unlimited')
  expect(renderUncappedBalanceLine(credits(0, true), t)).toBe('Unlimited')
})

it('handles Portuguese zero, singular, and plural unit balances', async () => {
  await i18n.changeLanguage('pt')
  expect(formatCompactExtraUsage(credits(0), t)).toBe('0 unidades de uso')
  expect(renderUncappedBalanceLine(credits(0), t)).toBe('0 unidades de uso disponíveis')
  expect(formatCompactExtraUsage(credits(0.4), t)).toBe('0 unidades de uso')
  expect(formatCompactExtraUsage(credits(0.8), t)).toBe('1 unidade de uso')
  expect(renderUncappedBalanceLine(credits(0.8), t)).toBe('1 unidade de uso disponível')
  expect(formatCompactExtraUsage(credits(1.8), t)).toBe('2 unidades de uso')
  expect(renderUncappedBalanceLine(credits(2), t)).toBe('2 unidades de uso disponíveis')
  const million = formatCreditCount(1_000_000)
  expect(formatCompactExtraUsage(credits(1_000_000), t)).toBe(`${million} unidades de uso`)
  expect(renderUncappedBalanceLine(credits(1_000_000), t)).toBe(
    `${million} unidades de uso disponíveis`
  )
})

it('selects Russian one, few, and many unit forms from the rounded count', async () => {
  await i18n.changeLanguage('ru')
  const cases: [number, string, string][] = [
    [0, '0 единиц использования', 'Доступно 0 единиц использования'],
    [0.8, '1 единица использования', 'Доступна 1 единица использования'],
    [1, '1 единица использования', 'Доступна 1 единица использования'],
    [2, '2 единицы использования', 'Доступно 2 единицы использования'],
    [4, '4 единицы использования', 'Доступно 4 единицы использования'],
    [5, '5 единиц использования', 'Доступно 5 единиц использования'],
    [11, '11 единиц использования', 'Доступно 11 единиц использования'],
    [21, '21 единица использования', 'Доступна 21 единица использования']
  ]
  for (const [balance, chip, line] of cases) {
    expect(formatCompactExtraUsage(credits(balance), t)).toBe(chip)
    expect(renderUncappedBalanceLine(credits(balance), t)).toBe(line)
  }
})

it('selects German, Spanish, and French plural forms from the rounded count', async () => {
  await i18n.changeLanguage('de')
  expect(formatCompactExtraUsage(credits(0), t)).toBe('0 Nutzungseinheiten')
  expect(formatCompactExtraUsage(credits(0.8), t)).toBe('1 Nutzungseinheit')
  expect(renderUncappedBalanceLine(credits(1), t)).toBe('1 Nutzungseinheit verfügbar')
  expect(formatCompactExtraUsage(credits(2), t)).toBe('2 Nutzungseinheiten')

  await i18n.changeLanguage('es')
  expect(formatCompactExtraUsage(credits(0), t)).toBe('0 unidades de uso')
  expect(formatCompactExtraUsage(credits(0.8), t)).toBe('1 unidad de uso')
  expect(renderUncappedBalanceLine(credits(1), t)).toBe('1 unidad de uso disponible')
  expect(formatCompactExtraUsage(credits(2), t)).toBe('2 unidades de uso')

  await i18n.changeLanguage('fr')
  expect(formatCompactExtraUsage(credits(0), t)).toBe('0 unité d’utilisation')
  expect(renderUncappedBalanceLine(credits(0), t)).toBe('0 unité d’utilisation disponible')
  expect(formatCompactExtraUsage(credits(1), t)).toBe('1 unité d’utilisation')
  expect(formatCompactExtraUsage(credits(1.8), t)).toBe('2 unités d’utilisation')
  expect(renderUncappedBalanceLine(credits(2), t)).toBe('2 unités d’utilisation disponibles')
})
