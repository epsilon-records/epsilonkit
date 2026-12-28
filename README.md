# EpsilonKit

EpsilonKit is a desktop workspace for building software with AI agents. Start with a conversation, work on a Git project, and review the changes alongside your code and terminal.

[Website](https://epsilonkit.co) · [Development setup](docs/epsilonkit-development.md) · [Report an issue](https://github.com/epsilon-records/epsilonkit/issues)

## Chat first

|                                                                            Light mode                                                                            |                                                                           Dark mode                                                                           |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [![EpsilonKit’s light chat screen with the New chat field and Add project button](docs/assets/epsilonkit-chat-light.png)](docs/assets/epsilonkit-chat-light.png) | [![EpsilonKit’s dark chat screen with the New chat field and Add project button](docs/assets/epsilonkit-chat-dark.png)](docs/assets/epsilonkit-chat-dark.png) |

## Workspace

Select a preview to see it at full size.

|                                                                                 Light mode                                                                                 |                                                                                Dark mode                                                                                |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [![EpsilonKit workspace with the project sidebar and terminal tabs in light mode](docs/assets/epsilonkit-workspace-light.png)](docs/assets/epsilonkit-workspace-light.png) | [![EpsilonKit workspace with the project sidebar and terminal tabs in dark mode](docs/assets/epsilonkit-workspace-dark.png)](docs/assets/epsilonkit-workspace-dark.png) |

<details>
<summary>Sidebar</summary>

|                                                                         Light mode                                                                         |                                                                        Dark mode                                                                        |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------: |
| [![Sidebar with project search, bots and Git worktrees in light mode](docs/assets/epsilonkit-sidebar-light.png)](docs/assets/epsilonkit-sidebar-light.png) | [![Sidebar with project search, bots and Git worktrees in dark mode](docs/assets/epsilonkit-sidebar-dark.png)](docs/assets/epsilonkit-sidebar-dark.png) |

</details>

<details>
<summary>Terminal</summary>

|                                                                                  Light mode                                                                                   |                                                                                 Dark mode                                                                                  |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [![Terminal showing Git status, recent commits and the source directory in light mode](docs/assets/epsilonkit-terminal-light.png)](docs/assets/epsilonkit-terminal-light.png) | [![Terminal showing Git status, recent commits and the source directory in dark mode](docs/assets/epsilonkit-terminal-dark.png)](docs/assets/epsilonkit-terminal-dark.png) |

</details>

## Your first project

1. **Add a project.** Choose **Add project** and paste a Git repository URL. Use the suggested folder or choose another location.
2. **Start a chat.** Ask your agent to explain the project, find a bug, or implement a small change. New profiles start in chat. You can switch to a terminal in Settings.
3. **Review the work.** Inspect the diff, run tests in the integrated terminal, and commit the changes you want to keep.

For a first conversation, try this prompt.

> Find the code that handles startup. Explain how it works and show me the smallest test I can run to verify it.

## Working across tasks

- **Inbox** brings together updates and decisions that need your attention.
- **Conversations** reopen in the active workspace. If you left a terminal selected, chat mode can return to the most recent conversation in that split.
- **Git worktrees** let you work on separate branches without mixing changes in one checkout.
- **Bots and automations** handle recurring work on a schedule you configure.

## Run locally on Linux

For Epsilon’s review and testing practices, see the [Engineering handbook](https://madebyepsilon.com/handbook/engineering/).

Use a graphical Linux session with Git, Node.js 24.16 or later in the 24.x line, pnpm 12.18.0, Python 3, a C++ toolchain, and the Linux runtime libraries for Electron.

```sh
git clone https://github.com/epsilon-records/epsilonkit.git
cd epsilonkit
pnpm setup:epsilonkit
pnpm dev:epsilonkit
```

Setup installs the locked dependencies and builds the desktop app and CLI. The development launcher uses `~/.epsilonkit` by default.

From a second terminal in the same checkout, check that the app is ready.

```sh
config/scripts/development/launch/epsilonkit.mjs status --json
```

Look for `result.app.running` set to `true` and `result.runtime.state` set to `ready`.

If you use Codex, install the complete CLI package so the agent can execute commands. The [Linux development guide](docs/epsilonkit-development.md) covers execution dependencies, isolated profiles, and offline CLI checks.

## License and attribution

EpsilonKit was forked from Orca. The original code remains under the MIT License, copyright © 2026 Lovecast Inc.

Original EpsilonKit contributions are covered by the MIT + NO CLAUDE License (MITNC-1.0). See [LICENSE](LICENSE) for both licenses. Third-party components retain their respective licenses.
