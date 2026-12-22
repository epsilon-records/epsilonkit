# EpsilonKit TUI

From the repository root, with the development CLI already built, run

```sh
cargo build --release --locked --manifest-path native/epsilonkit-tui/Cargo.toml
node config/scripts/development/launch/epsilonkit.mjs tui --demo --light
```

With the repository CLI on PATH, use `epsilonkit tui`. Start EpsilonKit desktop and open a chat first. The TUI reads open chat sessions through the existing CLI. It checks the selected conversation three seconds after a working response and ten seconds after an idle response. Use Ctrl+R to discover newly opened chats. A new Codex chat becomes visible after the first desktop message. Create chats and respond to approvals in desktop. The read-only `--demo` uses sample data and never contacts the runtime.

Use Tab and Shift+Tab to cycle through chats. Type a single line and press Enter to send. Ctrl+U clears a draft. Clear or send your draft before switching chats or refreshing with Ctrl+R. Page Up and Page Down scroll. Ctrl+T switches themes. Esc exits. Dark is the default. Use `--light` for light mode.

Messages pass through the CLI as process arguments and may be visible to local process monitors. Keep secrets out of prompts. Closing the TUI does not cancel a submitted turn. If delivery is uncertain, check the desktop conversation before resending.
