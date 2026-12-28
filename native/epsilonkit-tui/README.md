# EpsilonKit TUI

From the repository root, build the CLI and the TUI together.

```sh
pnpm build:cli
cargo build --release --locked --manifest-path native/epsilonkit-tui/Cargo.toml
node config/scripts/development/launch/epsilonkit.mjs tui
```

With the repository CLI on PATH, use `epsilonkit tui`. Start EpsilonKit desktop first. Use `--demo` for read-only sample data without a runtime. Dark is the default. Use `--light` or press Ctrl+T to switch themes.

## Conversations

Press Ctrl+N with an empty draft. Use Tab to select a local Git worktree before typing. Enter sends the first prompt and creates a Codex chat. Use `epsilonkit tui --agent=pi` to create Pi chats instead. Esc cancels the new draft.

Tab and Shift+Tab cycle open chats. Enter sends one line, Ctrl+U clears a draft, and Page Up and Page Down scroll. Clear or send your draft before switching chats or refreshing the list with Ctrl+R. The selected chat refreshes after three seconds while working and ten seconds while idle. Esc exits.

## Workers

While the selected chat has workers, a panel above the message box shows each one's status, elapsed time, latest step and usual time left. The time left comes from recent finished runs of the same model (or the same agent, when no model is recorded); with too few it says there is no estimate yet. It refreshes every three seconds.

## Approvals

Press Ctrl+P to inspect a pending one-time approval. Review the request, use the arrow keys to select a decision and press Enter to confirm. Esc goes back without answering. If the desktop already answered, refresh the chat. The TUI never retries a decision automatically.

The TUI only handles complete, supported approvals from recent local chat history. Use desktop for questions, standing permissions, requests requiring feedback, person-only prompts and specialized approvals such as plans or URLs. A request must fit on screen before you can confirm it.

Messages pass through the CLI as process arguments and may be visible to local process monitors. Keep secrets out of prompts. Closing the TUI does not cancel a submitted turn. If delivery is uncertain, check the desktop conversation before resending.
