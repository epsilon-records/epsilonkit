// @protected-copy: drawn inside the security-surface setup dialog
import React from 'react'

import { SlackSetupDialogSurface, type SlackSetupDialogProps } from './SlackSetupDialogSurface'

import { BotSlackSetupFlow } from './BotSlackSetupDialog.helper'

export function BotSlackSetupDialog(props: SlackSetupDialogProps): React.JSX.Element {
  return <SlackSetupDialogSurface {...props} Flow={BotSlackSetupFlow} />
}
