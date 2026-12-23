import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type CopyEpsilonKitIdMenuItemCopy = {
  label: string
  tooltip: string
  copied: string
  failed: string
}

// Module level: React Compiler can't lower try/catch/finally inside a component.
async function copyEpsilonKitId(
  resolveEpsilonKitSessionId: () => Promise<string | null>,
  copy: CopyEpsilonKitIdMenuItemCopy,
  onSettled: (() => void) | undefined
): Promise<void> {
  try {
    const epsilonkitSessionId = await resolveEpsilonKitSessionId()
    if (epsilonkitSessionId) {
      await window.api.ui.writeClipboardText(epsilonkitSessionId)
      toast.success(copy.copied)
    } else {
      toast.error(copy.failed)
    }
  } catch {
    toast.error(copy.failed)
  } finally {
    onSettled?.()
  }
}

/** Copies an EpsilonKit id the host resolves at click, `epsilonkit_session_id:<id>`; null resolves as a failure. */
export function CopyEpsilonKitIdMenuItem({
  resolveEpsilonKitSessionId,
  copy,
  onSettled
}: {
  resolveEpsilonKitSessionId: () => Promise<string | null>
  copy: CopyEpsilonKitIdMenuItemCopy
  onSettled?: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuItem
          onSelect={() => void copyEpsilonKitId(resolveEpsilonKitSessionId, copy, onSettled)}
        >
          <Copy />
          {copy.label}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-[220px]">
        {copy.tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

/** Copies the chat's EpsilonKit session ID from the host: `epsilonkit_session_id:<root>`, which `/clear` keeps. */
export function NativeChatCopyEpsilonKitSessionIdMenuItem({
  resolveEpsilonKitSessionId
}: {
  resolveEpsilonKitSessionId: () => Promise<string | null>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <CopyEpsilonKitIdMenuItem
      resolveEpsilonKitSessionId={resolveEpsilonKitSessionId}
      copy={{
        label: t(
          'components.native-chat.contextMenu.copyEpsilonKitSessionId',
          'Copy EpsilonKit Session ID'
        ),
        tooltip: t(
          'components.native-chat.contextMenu.epsilonkitSessionIdTooltip',
          "EpsilonKit's ID for this chat, separate from the agent CLI's own session ID. Agents use it to refer to each other through EpsilonKit."
        ),
        copied: t(
          'components.native-chat.contextMenu.epsilonkitSessionIdCopied',
          'EpsilonKit session ID copied'
        ),
        failed: t(
          'components.native-chat.contextMenu.epsilonkitSessionIdCopyFailed',
          'Unable to copy EpsilonKit session ID'
        )
      }}
    />
  )
}
