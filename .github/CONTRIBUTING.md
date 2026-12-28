# Contributing to EpsilonKit

For this fork, start with the [EpsilonKit development guide](../docs/epsilonkit-development.md) and the [Engineering handbook](https://madebyepsilon.com/handbook/engineering/). Follow the repository checks and pull request requirements below. See the [Epsilon contribution guide](https://github.com/epsilon-records/.github/blob/main/CONTRIBUTING.md) for ways to help.

Report vulnerabilities privately through [this fork’s security policy](SECURITY.md). Keep sensitive details out of issues and pull requests.

## Where to start

Use [EpsilonKit Discussions](https://github.com/epsilon-records/epsilonkit/discussions) for public questions, bugs and ideas about this fork. Search existing threads first. Issues are disabled here. If you are unsure which project a public problem affects, start a Discussion here.

Use [Orca issues](https://github.com/stablyai/orca/issues) only for work that concerns upstream Orca. Follow [Orca’s contribution guide](https://github.com/stablyai/orca/blob/main/.github/CONTRIBUTING.md) when contributing there.

## Licenses

The original Orca code remains under the MIT License, copyright © 2026 Lovecast Inc. Original EpsilonKit contributions are covered by the MIT + NO CLAUDE License (MITNC-1.0, `LicenseRef-MITNC-1.0`). Third-party components retain their respective licenses. See [LICENSE](../LICENSE) and the notices for the component you are changing.

## Local Setup

Install Node 24 (24.16.0 or later), the pnpm version in `packageManager` in [`package.json`](../package.json), and the Bun version in [`config/.bun-version`](../config/.bun-version). `pnpm install` compiles native modules, so you also need a C++ toolchain and Python 3 (Xcode Command Line Tools on macOS, Visual Studio Build Tools on Windows, `build-essential` and Electron's libraries on Linux).

```bash
pnpm install
pnpm -C mobile install --frozen-lockfile   # mobile/ has its own lockfile; build and lint need it
pnpm dev
```

`pnpm dev` in a linked Git worktree uses its own profile and ports, so instances in different worktrees run side by side.

See [`docs/development.md`](../docs/development.md) for per-OS packages, Corepack and Windows notes, dev profiles and seeding, cross-architecture and Linux (Docker) builds, and troubleshooting.

## Branch Naming

Use a clear, descriptive branch name that reflects the change, such as `fix/ctrl-backspace-delete-word`, `feat/shift-enter-newline`, or `chore/update-contributor-guide`. Avoid vague names like `test`, `misc`, or `changes`.

## Code Guidelines

- Keep changes scoped to a clear user-facing improvement, bug fix, or refactor.
- Orca targets macOS, Linux, and Windows. Guard platform-specific code with runtime checks, use `CmdOrCtrl` in Electron menu accelerators, show `⌘`/`⇧` labels on macOS and `Ctrl+`/`Shift+` elsewhere, and build paths with `path.join`. See [cross-platform support](../docs/agents-md-refs/cross-platform-support.md).
- Orca must work against local repositories, remote servers, and SSH worktrees. Do not assume a process, file, credential, shell, or network path exists only on the local machine.
- Keep generic behavior provider-neutral across CLI agents, integrations, and git providers; guard integration-specific logic behind explicit checks.
- Follow existing architecture, avoid unnecessary work in hot paths, clean up owned resources, and use concrete module names.
- For UI work, follow [`docs/STYLEGUIDE.md`](../docs/STYLEGUIDE.md) and verify behavior across platforms, light/dark mode, and SSH latency.

### Type Declarations: Prefer `.ts` Over `.d.ts`

Put project-owned types in `.ts` files. `.d.ts` is reserved for ambient shims (e.g., `env.d.ts`). `skipLibCheck: true` applies to our own `.d.ts` files too, so an unresolved type reference there silently becomes `any`. Keep `src/preload/` and `src/shared/` free of `.d.ts` files; pull requests do not check this.

## Checks Before Opening a PR

Pull requests run the tests and desktop type checks, but not lint or formatting, so run these yourself after the `mobile/` install above:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For faster repeat typechecks use `pnpm tc` (or `pnpm tc:node`, `pnpm tc:web`, `pnpm tc:cli`); run `pnpm tc:node` after editing shared tests.

Root checks use the pinned Bun with four threads per project and up to two projects at once. With CPU to spare, try `pnpm tc --bun-threads=8` (up to 16). Different thread counts use separate caches. The E2E lint check caps Bun at 16 threads.

Each worktree keeps its own incremental results in `.cache/typecheck/bun/` across pulls. A successful local project check shares an updated snapshot in the clone’s Git directory under `orca-cache/bun-typecheck-v1/`. A worktree missing that project’s cache can start from a compatible snapshot less than seven days old, even if the primary checkout is idle. Bun rechecks affected files. An ARM Linux job refreshes the separate PR cache from `main` hourly and on toolchain or dependency changes.

Only share caches between trusted worktrees. The checksum detects corruption, but anyone with write access to the clone can replace the snapshot. Set `ORCA_TYPECHECK_SHARED_CACHE=0` to disable both reading and publishing. For a cold check, also remove the worktree’s `.cache/typecheck/bun/` before running `pnpm tc`.

CLI builds use tsrs on Apple Silicon and supported Linux hosts. Set `ORCA_CLI_BUILD_COMPILER=bun` to use Bun checking and TypeScript emission instead.

Tests are the exception: add one only for logic where a silent regression is costly (parsers, security boundaries, data integrity, concurrency invariants), never for UI behavior or wiring; see [test anti-patterns](../docs/agents-md-refs/test-antipatterns.md). If your change affects UI or interaction behavior, verify it on the platforms it could impact.

### Targeting Local Tests

Use `pnpm test`, not raw `vitest`: only it keeps the transform cache that makes repeat runs fast.

```bash
pnpm test src/shared/automations/scheduling/automation-cron-input-validation.test.ts --maxWorkers=2
pnpm test:changed src/main/runtime --maxWorkers=2   # staged, unstaged, and untracked changes
pnpm test --changed=origin/main --maxWorkers=2      # also commits since the merge base
```

Affected tests follow Vitest's static import graph, so run suites explicitly for dynamic imports, fixtures, or subprocess inputs. Local affected tests do not replace CI. If a file passes alone but fails after others, add `// @orca-isolated-worker` to it.

## Pull Requests

Fill in every section of [`.github/pull_request_template.md`](pull_request_template.md): an ELI5, what changed and why, a before and after (screenshots or videos) for any UI or behavior change (only if there is truly no visual or interaction change, write exactly `N/A` and briefly say why), how you tested it, the risk, its performance impact (one line such as `None, because …` is fine when nothing gets slower or heavier), and under Review a short summary from your AI coding agent covering cross-platform, SSH/remote, agent and integration compatibility, performance, UI quality, and security. Keep each PR small and focused on one topic.

Version bumps, tags, and releases are maintainer-managed. Do not include release version changes unless a maintainer asks.

### Community PRs

Outside contributors must link the relevant [EpsilonKit Discussion](https://github.com/epsilon-records/epsilonkit/discussions) in the pull request. A Discussion link satisfies the reference requirement for fork work. Maintainers can link existing context without opening a new thread. If the change also concerns upstream Orca, include an existing upstream issue link when useful.

Credit the people whose work you use, including when adapting an existing pull request.

Keep vulnerability reports private. Follow [the security policy](SECURITY.md) instead of opening a public thread or pull request.
