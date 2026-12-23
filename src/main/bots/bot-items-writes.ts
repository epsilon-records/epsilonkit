// A bot commenting, closing and linking its own items (comments go on closed items too, and from the
// bot that made one with `--for`; the rest only on open ones), any agent linking its own work to any
// open item, and EpsilonKit linking a worker started for an item.

export { BOT_ITEM_USAGE_LIMIT_WAIT, BotItemsWrites } from './bot-items-writes.helper'

/** EpsilonKit's own wait: every worker on the item stopped on its agent's usage limit. */
