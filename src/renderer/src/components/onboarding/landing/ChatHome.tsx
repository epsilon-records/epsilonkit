import { useRef, useState } from 'react'
import { ArrowUp, FolderPlus, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { useMountedRef } from '@/hooks/useMountedRef'
import { appStoreActions } from '@/store/actions'
import { watchChatOpenIntent } from '@/lib/agent-session/open/chat-open-intent'
import { cancelPendingBotThreadOpen } from '@/lib/agent-session/open/bot-thread-open-lifecycle'
import { allocateEntryRequestId } from '../../sidebar/project-admission/menu/launch-add-project-menu-action'
import { startThread } from '../../sidebar/threads/start-thread'
import { EpsilonKitWordmark } from '../EpsilonKitWordmark'

export function ChatHome(): React.JSX.Element {
  const t = useTranslate()
  const mounted = useMountedRef()
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [prompt, setPrompt] = useState('')
  const submit = async (): Promise<void> => {
    if (pending.current || !prompt.trim()) {
      return
    }
    pending.current = true
    setBusy(true)
    cancelPendingBotThreadOpen()
    const intent = watchChatOpenIntent()
    const cancelled = (): boolean => !mounted.current || intent.moved()
    await startThread(null, cancelled, prompt.trim())
      .catch((error: unknown) => {
        if (!cancelled()) {
          toast.error(
            error instanceof Error ? error.message : t('threads.error', 'Could not start thread')
          )
        }
      })
      .finally(() => {
        intent.stop()
        pending.current = false
        if (mounted.current) {
          setBusy(false)
        }
      })
  }

  return (
    <div className="absolute inset-0 flex overflow-auto scrollbar-sleek bg-background text-foreground">
      <div className="m-auto w-full max-w-2xl px-6 py-10">
        <EpsilonKitWordmark />
        <h1 className="mt-10 mb-5 text-4xl font-extrabold tracking-tight">
          {t('featureTips.botsTeammate.askAnything', 'Ask anything')}
        </h1>
        <form
          className="ek-chat-home flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <Textarea
            rows={3}
            disabled={busy}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            aria-label={t('bots.chats.untitled', 'New chat')}
            placeholder={t('bots.chats.untitled', 'New chat')}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault()
                void submit()
              }
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                onClick={() =>
                  appStoreActions.openModal('add-repo', {
                    entryRequest: { id: allocateEntryRequestId(), kind: 'clone', hostId: null }
                  })
                }
              >
                <FolderPlus />
                {t('auto.components.Landing.f9eaa9e12d', 'Add project')}
              </Button>
              <Button
                type="button"
                disabled={busy}
                variant="ghost"
                size="icon"
                aria-label={t('tabBar.createRow.moreOptions', 'More options')}
                onClick={() => appStoreActions.openModal('add-repo')}
              >
                <MoreHorizontal />
              </Button>
            </div>
            <Button type="submit" disabled={!prompt.trim() || busy}>
              <ArrowUp />
              {t('auto.components.sidebar.SidebarFeedbackDialog.f2e42e1307', 'Send')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
