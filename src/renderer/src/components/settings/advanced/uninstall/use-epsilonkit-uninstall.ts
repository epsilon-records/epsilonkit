import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  ORCA_UNINSTALL_STEPS,
  type EpsilonKitUninstallFinishAction,
  type EpsilonKitUninstallPlan,
  type EpsilonKitUninstallRunStepArgs,
  type EpsilonKitUninstallStep
} from '../../../../../../shared/uninstall/epsilonkit-uninstall-types'
import {
  getEpsilonKitUninstallStepStates,
  markEpsilonKitUninstallStepFailed
} from '../../../../../../shared/uninstall/epsilonkit-uninstall-steps'
import { useMountedRef } from '@/hooks/useMountedRef'
import { translate } from '@/i18n/i18n'
import { mergeEpsilonKitUninstallStepResult } from './epsilonkit-uninstall-plan-state'

export type EpsilonKitUninstallPhase = 'idle' | 'reconfirm' | 'running' | 'done'

function reviewPhase(plan: EpsilonKitUninstallPlan): EpsilonKitUninstallPhase {
  const hasResults = ORCA_UNINSTALL_STEPS.some((step) =>
    getEpsilonKitUninstallStepStates(plan, step).some(
      (state) => state === 'removed' || state === 'error' || state === 'kept-shared'
    )
  )
  return hasResults ? 'reconfirm' : 'idle'
}

export type EpsilonKitUninstallModel = {
  plan: EpsilonKitUninstallPlan | null
  loadFailed: boolean
  phase: EpsilonKitUninstallPhase
  runningStep: EpsilonKitUninstallStep | null
  /** `step` or `step:id` keys with a retry in flight. */
  retrying: ReadonlySet<string>
  start: () => void
  retry: (args: EpsilonKitUninstallRunStepArgs) => void
  reload: () => void
  finish: (action: EpsilonKitUninstallFinishAction) => void
}

export function epsilonkitUninstallRetryKey(step: EpsilonKitUninstallStep, id?: string): string {
  return id ? `${step}:${id}` : step
}

const failureDetail = (): string =>
  translate('settings.uninstall.stepFailed', 'EpsilonKit could not finish this step.')

/** Main owns cleanup through Settings unmounts. This view observes progress and submits retries. */
export function useEpsilonKitUninstall(): EpsilonKitUninstallModel {
  const mountedRef = useMountedRef()
  const [plan, setPlan] = useState<EpsilonKitUninstallPlan | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [phase, setPhase] = useState<EpsilonKitUninstallPhase>('idle')
  const [runningStep, setRunningStep] = useState<EpsilonKitUninstallStep | null>(null)
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(() => new Set())
  const loadGeneration = useRef(0)
  const planRef = useRef<EpsilonKitUninstallPlan | null>(null)

  const applyPlan = useCallback((next: EpsilonKitUninstallPlan): void => {
    planRef.current = next
    setPlan(next)
  }, [])

  const review = useCallback(
    (next: EpsilonKitUninstallPlan) => {
      applyPlan(next)
      setRunningStep(null)
      setRetrying(new Set())
      setPhase(reviewPhase(next))
      toast.info(
        translate(
          'settings.uninstall.planChanged',
          'The uninstall plan changed. Review it and confirm again.'
        )
      )
    },
    [applyPlan]
  )

  const reload = useCallback((): void => {
    const generation = ++loadGeneration.current
    setLoadFailed(false)
    window.api.epsilonkitUninstall.getPlan().then(
      (next) => {
        if (mountedRef.current && generation === loadGeneration.current) {
          applyPlan(next)
          setPhase(next.completed ? 'done' : reviewPhase(next))
        }
      },
      (error) => {
        console.error('[uninstall] failed to read the uninstall plan:', error)
        if (mountedRef.current && generation === loadGeneration.current) {
          setLoadFailed(true)
        }
      }
    )
  }, [applyPlan, mountedRef])

  useEffect(() => {
    reload()
  }, [reload])

  const start = useCallback((): void => {
    const planId = plan?.planId
    if (!planId || (phase !== 'idle' && phase !== 'reconfirm')) {
      return
    }
    loadGeneration.current += 1
    setPhase('running')
    void (async () => {
      let committed: Awaited<ReturnType<typeof window.api.epsilonkitUninstall.commitPlan>>
      try {
        committed = await window.api.epsilonkitUninstall.commitPlan(planId, (next, step) => {
          if (mountedRef.current) {
            applyPlan(next)
            setRunningStep(step)
          }
        })
      } catch (error) {
        console.error('[uninstall] failed to validate uninstall plan:', error)
        if (mountedRef.current) {
          setRunningStep(null)
          toast.error(failureDetail())
          setLoadFailed(true)
          setPhase(reviewPhase(plan))
        }
        return
      }
      if (!mountedRef.current) {
        return
      }
      if (committed.status === 'reconfirm') {
        review(committed.plan)
        return
      }
      applyPlan(committed.plan)
      setRunningStep(null)
      setPhase('done')
    })()
  }, [applyPlan, mountedRef, phase, plan, review])

  const retry = useCallback(
    (args: EpsilonKitUninstallRunStepArgs): void => {
      const planId = plan?.planId
      if (!planId || phase !== 'done') {
        return
      }
      const keys = args.only?.map((id) => epsilonkitUninstallRetryKey(args.step, id)) ?? [
        epsilonkitUninstallRetryKey(args.step)
      ]
      setRetrying((prev) => new Set([...prev, ...keys]))
      const fold = (
        update: (current: EpsilonKitUninstallPlan) => EpsilonKitUninstallPlan
      ): void => {
        if (mountedRef.current && planRef.current?.planId === planId) {
          // Into the latest plan, since retries can finish out of order.
          applyPlan(update(planRef.current))
        }
      }
      window.api.epsilonkitUninstall
        .runStep({ ...args, planId })
        .then(
          (next) => {
            if (!mountedRef.current || planRef.current?.planId !== planId) {
              return
            }
            if (next.status === 'reconfirm') {
              review(next.plan)
              return
            }
            fold((current) => mergeEpsilonKitUninstallStepResult(current, next.plan, args))
          },
          (error) => {
            console.error(`[uninstall] retry of ${args.step} failed:`, error)
            fold((current) => markEpsilonKitUninstallStepFailed(current, args, failureDetail()))
          }
        )
        .finally(() => {
          if (mountedRef.current) {
            setRetrying((prev) => new Set([...prev].filter((key) => !keys.includes(key))))
          }
        })
    },
    [applyPlan, mountedRef, phase, plan, review]
  )

  const finish = useCallback(
    (action: EpsilonKitUninstallFinishAction): void => {
      const planId = plan?.planId
      if (!planId || phase !== 'done') {
        return
      }
      window.api.epsilonkitUninstall
        .finish(action, planId)
        .then((updated) => {
          if (!updated || !mountedRef.current || planRef.current?.planId !== planId) {
            return
          }
          if (updated.planId === planId) {
            applyPlan(updated)
          } else {
            review(updated)
          }
        })
        .catch((error) => {
          console.error(`[uninstall] finish(${action}) failed:`, error)
          toast.error(translate('settings.uninstall.finishFailed', 'EpsilonKit could not do that.'))
        })
    },
    [applyPlan, mountedRef, phase, plan, review]
  )

  return { plan, loadFailed, phase, runningStep, retrying, start, retry, reload, finish }
}
