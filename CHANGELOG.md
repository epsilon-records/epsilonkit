# EpsilonKit 1.5.0

The first EpsilonKit release. It contains the source code only. There is no app to download yet.

EpsilonKit is a desktop workspace for building software with AI agents. It started as a fork of [Orca](https://github.com/stablyai/orca).

## Highlights

- **Chat first.** A new profile opens in a chat, and your last chat comes back after a restart.
- **Its own look and name.** EpsilonKit has its own light and dark design, window titles and notifications.
- **More separate from Orca.** The command-line tool, the Linux and Windows app names and the development profile no longer share names with Orca.
- **Chat in the terminal.** `epsilonkit tui` opens a chat client for the terminal. You build it yourself with Cargo first.
- **One command to set up development on Linux.** Run `pnpm setup:epsilonkit`, then `pnpm dev:epsilonkit`.

## Before you use it

- **Mac and Windows:** we have not released an app for either. The Mac app follows once it is safe to run next to Orca.
- **Orca:** EpsilonKit does not yet copy your setup from Orca.
- **Orca updates:** this version is based on official Orca of 21 December 2026. Newer Orca changes come in a later release.
- **Online services:** some features, such as sign-in and sharing, still use Orca's services.

## Install

Follow [Run locally on Linux](https://github.com/epsilon-records/epsilonkit#run-locally-on-linux) in the README.

## License

Original EpsilonKit code uses the MIT + NO CLAUDE License (MITNC-1.0). Code from Orca stays under the MIT License, copyright © 2026 Lovecast Inc. See [LICENSE](https://github.com/epsilon-records/epsilonkit/blob/main/LICENSE).

## Full change log

### New

- Build the EpsilonKit service on Windows ([#23](https://github.com/epsilon-records/epsilonkit/pull/23))
- Style EpsilonKit sidebar, active rows, tabs and menus ([#4](https://github.com/epsilon-records/epsilonkit/pull/4))
- Redesign native EpsilonKit app and detect installed provider CLIs ([#3](https://github.com/epsilon-records/epsilonkit/pull/3))
- Run one native Codex conversation with durable Slack questions, safe reload and a SwiftUI client ([0665bf6115f](https://github.com/epsilon-records/epsilonkit/commit/0665bf6115f))
- Create local chats and confirm revision-bound one-time approvals in the TUI ([b47844ec358](https://github.com/epsilon-records/epsilonkit/commit/b47844ec358))
- Add Rust terminal chat client and light and dark demo via epsilonkit tui ([2348d8c93a8](https://github.com/epsilon-records/epsilonkit/commit/2348d8c93a8))
- Open chat on fresh desktop profiles and restore conversations using the terminal host ([ece35f6024a](https://github.com/epsilon-records/epsilonkit/commit/ece35f6024a))
- Start new EpsilonKit profiles in chat and simplify Git project setup ([138e0f742f2](https://github.com/epsilon-records/epsilonkit/commit/138e0f742f2))
- Use EpsilonKit in window titles, dashboard and tray notifications ([0346a657a00](https://github.com/epsilon-records/epsilonkit/commit/0346a657a00))
- Introduce EpsilonKit desktop branding and neobrutalist light and dark defaults ([bffdaf4ab78](https://github.com/epsilon-records/epsilonkit/commit/bffdaf4ab78))
- Provide one-command Linux desktop development setup ([464f2674a9a](https://github.com/epsilon-records/epsilonkit/commit/464f2674a9a))

### Fixed

- Use EpsilonKit names in package checks and the Linux launcher ([#24](https://github.com/epsilon-records/epsilonkit/pull/24))
- Repair the shared checks: organization files and four unit tests ([#21](https://github.com/epsilon-records/epsilonkit/pull/21))
- Restore the EpsilonKit source deleted from main ([#20](https://github.com/epsilon-records/epsilonkit/pull/20))
- Keep the selected terminal chat synchronized across desktop turns and restarts ([a62841a8e14](https://github.com/epsilon-records/epsilonkit/commit/a62841a8e14))
- Open Inbox and restore the last chat in the active workspace split ([e0050331a27](https://github.com/epsilon-records/epsilonkit/commit/e0050331a27))
- Respect Linux package-owned EpsilonKit CLI links and preserve Orca commands ([463f225a98d](https://github.com/epsilon-records/epsilonkit/commit/463f225a98d))
- Isolate Windows CLI registration and launch the EpsilonKit desktop executable ([8d67d0a1fa6](https://github.com/epsilon-records/epsilonkit/commit/8d67d0a1fa6))
- Keep the macOS EpsilonKit CLI fallback and launcher separate from Orca ([3b44f738091](https://github.com/epsilon-records/epsilonkit/commit/3b44f738091))
- Isolate EpsilonKit Linux package hooks and CLI from Orca ([150126b661d](https://github.com/epsilon-records/epsilonkit/commit/150126b661d))
- Leave the Orca URL handler untouched on packaged Windows startup ([9b5cd9f3cf6](https://github.com/epsilon-records/epsilonkit/commit/9b5cd9f3cf6))
- Reject cached managed runtimes missing required execution tools ([52b682d11af](https://github.com/epsilon-records/epsilonkit/commit/52b682d11af))
- Reject relative EpsilonKit homes before creating a profile ([ee11b751230](https://github.com/epsilon-records/epsilonkit/commit/ee11b751230))
- Preserve background launches while isolating EpsilonKit sessions ([66f731bdbc5](https://github.com/epsilon-records/epsilonkit/commit/66f731bdbc5))
- Keep item attachment links legible across accent colors and keyboard focus ([1d1dae1c0e3](https://github.com/epsilon-records/epsilonkit/commit/1d1dae1c0e3))
- Separate EpsilonKit desktop identity and isolate Linux development CLI and runtime homes ([37aae39fac6](https://github.com/epsilon-records/epsilonkit/commit/37aae39fac6))

### Documentation

- Update Storybook with every UI change ([#45](https://github.com/epsilon-records/epsilonkit/pull/45))
- Allow a DNS change by hand only when GitHub is down ([#44](https://github.com/epsilon-records/epsilonkit/pull/44))
- Make dnscontrol the only way to change DNS ([#42](https://github.com/epsilon-records/epsilonkit/pull/42))
- Add the policy for forks and upstream updates ([#39](https://github.com/epsilon-records/epsilonkit/pull/39))
- Set the role of the Oracle and when it may override ([#38](https://github.com/epsilon-records/epsilonkit/pull/38))
- Let decisions start with the person doing the work ([#37](https://github.com/epsilon-records/epsilonkit/pull/37))
- Set one format for versions and commit messages ([#32](https://github.com/epsilon-records/epsilonkit/pull/32))
- Show workspace, sidebar and terminal previews in both themes ([51daff9845a](https://github.com/epsilon-records/epsilonkit/commit/51daff9845a))
- Show light and dark chat home screenshots in the README ([6876b9b88d1](https://github.com/epsilon-records/epsilonkit/commit/6876b9b88d1))
- Replace inherited README with EpsilonKit workflow and setup guide ([b01673ebb74](https://github.com/epsilon-records/epsilonkit/commit/b01673ebb74))
- Consolidate EpsilonKit and upstream Orca terms in LICENSE ([c8f2be0106f](https://github.com/epsilon-records/epsilonkit/commit/c8f2be0106f))
- Document MITNC-1.0 for EpsilonKit contributions and retain upstream MIT terms ([dbcddcd886c](https://github.com/epsilon-records/epsilonkit/commit/dbcddcd886c))

### Tests

- Expect the chat home on first launch ([#26](https://github.com/epsilon-records/epsilonkit/pull/26))
- Wait out setup's own reads before counting focus reads ([#25](https://github.com/epsilon-records/epsilonkit/pull/25))
- Compare both extracted macOS slices to the original native builds ([67b4781a9fc](https://github.com/epsilon-records/epsilonkit/commit/67b4781a9fc))
- Validate the EpsilonKit desktop executable in Windows payload checks ([a379541ec5c](https://github.com/epsilon-records/epsilonkit/commit/a379541ec5c))
- Verify the built EpsilonKit CLI in a disposable offline profile ([f9c4f7e033b](https://github.com/epsilon-records/epsilonkit/commit/f9c4f7e033b))
- Verify EpsilonKit CLI routing from an inherited Orca environment ([37ed293d77d](https://github.com/epsilon-records/epsilonkit/commit/37ed293d77d))
- Cover default and explicit launcher homes from the EpsilonKit Codex trial ([77e247a0fea](https://github.com/epsilon-records/epsilonkit/commit/77e247a0fea))

### Maintenance

- Prepare a private step for building Mac installers; nothing from it is released ([#2](https://github.com/epsilon-records/epsilonkit/pull/2))
- Add P=NP Oracle to the employee records ([#46](https://github.com/epsilon-records/epsilonkit/pull/46))
- Put the Chief of Staff between the founder and the officers ([#40](https://github.com/epsilon-records/epsilonkit/pull/40))
- Make Verity Hale Head of Communications ([#41](https://github.com/epsilon-records/epsilonkit/pull/41))
- Record reporting lines, product owners and titles ([#34](https://github.com/epsilon-records/epsilonkit/pull/34))
- Update hono to 4.13.26 in the cloud apps ([#22](https://github.com/epsilon-records/epsilonkit/pull/22))
- Set MusicKit status to prelaunch ([#27](https://github.com/epsilon-records/epsilonkit/pull/27))
- Record organizational policies in EpsilonKit ([#8](https://github.com/epsilon-records/epsilonkit/pull/8))
- Add Organization-as-Code registry with RSI home URL ([dfa0912d6a5](https://github.com/epsilon-records/epsilonkit/commit/dfa0912d6a5))
- Apply repository manifest formatting ([f8cc0165df7](https://github.com/epsilon-records/epsilonkit/commit/f8cc0165df7))
- Use explicit blocks in the EpsilonKit development launcher ([18e8fb3e68f](https://github.com/epsilon-records/epsilonkit/commit/18e8fb3e68f))
