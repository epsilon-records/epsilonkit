import { useTranslate } from '@/i18n/use-translate'
import logo from '../../../../../resources/epsilonkit-mark.svg'

export function EpsilonKitWordmark(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="ek-wordmark flex items-center gap-3 text-base font-semibold tracking-tight">
      <span className="ek-mark">
        <img src={logo} alt="" className="size-7 invert dark:invert-0" />
      </span>
      {t('auto.components.onboarding.OnboardingFlow.a249f81538', 'EpsilonKit')}
    </div>
  )
}
