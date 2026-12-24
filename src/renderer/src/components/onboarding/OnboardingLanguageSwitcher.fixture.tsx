import { EpsilonKitWordmark } from './EpsilonKitWordmark'
import { OnboardingFooter } from './OnboardingFooter'
import { OnboardingStepper } from './OnboardingStepper'
import { STEPS } from './use-onboarding-flow-types'
import { AgentSurfaceStep } from './AgentSurfaceStep'
import { stepCopy } from './onboarding-step-copy'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { OnboardingLanguageSwitcherButton } from './OnboardingLanguageSwitcher'
import type { OnboardingLanguageOffer } from './use-onboarding-language-offer'

const noop = (): void => {}

// Mirrors OnboardingFlow's header row so the control is judged next to the wordmark.
function Header({ offer }: { offer: OnboardingLanguageOffer | null }) {
  return (
    <div className="rounded-xl border border-border bg-card px-8 pt-9 pb-8 text-card-foreground">
      <div className="flex items-center justify-between gap-3">
        <EpsilonKitWordmark />
        <OnboardingLanguageSwitcherButton offer={offer} onOpen={noop} />
      </div>
      <div className="mt-10 mb-2 text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
        Welcome to EpsilonKit
      </div>
      <h1 className="text-[34px] leading-[1.15] font-semibold tracking-tight">
        How do you want to work with agents?
      </h1>
    </div>
  )
}

export const headerDefault = defineFixture({
  width: 900,
  render: () => <Header offer={null} />
})

export const headerOffer = defineFixture({
  width: 900,
  render: () => <Header offer={{ locale: 'it', name: 'italiano' }} />
})

export const headerOfferRtl = defineFixture({
  width: 900,
  render: () => <Header offer={{ locale: 'ar', name: 'العربية' }} />
})

export const headerOfferCjkNarrow = defineFixture({
  width: 420,
  render: () => <Header offer={{ locale: 'yue', name: '粵語' }} />
})

export const welcome = defineFixture({
  width: 1080,
  render: () => (
    <section data-onboarding-modal className="bg-card px-8 pt-9 pb-8 text-card-foreground">
      <div className="flex items-center justify-between gap-3">
        <EpsilonKitWordmark />
        <OnboardingLanguageSwitcherButton offer={null} onOpen={noop} />
      </div>
      <div className="mt-10 flex items-center gap-2">
        <OnboardingStepper
          progressSteps={STEPS.map((step, index) => ({ step, index })).filter(
            ({ step }) => step.id !== 'windows_terminal'
          )}
          stepIndex={0}
          progressStepIndex={0}
          onJump={noop}
        />
      </div>
      <div className="mt-8 mb-2 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
        Welcome to EpsilonKit
      </div>
      <h1 className="text-[34px] font-semibold leading-[1.15] tracking-tight text-foreground">
        {stepCopy.agent_surface.title}
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {stepCopy.agent_surface.subtitle}
      </p>
      <div className="mt-10">
        <AgentSurfaceStep agentSurface="chat" onSelect={noop} />
      </div>
      <OnboardingFooter
        shouldShowSetUpLater
        busyLabel={null}
        onSetUpLater={noop}
        stepIndex={0}
        onBack={noop}
        showPrimary
        primaryBusy={false}
        primaryLabel="Continue"
        shortcutModifierLabel="Ctrl"
        onPrimary={noop}
      />
    </section>
  )
})
