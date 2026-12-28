# EpsilonKit Linux development

Before opening a pull request, read the [Engineering handbook](https://madebyepsilon.com/handbook/engineering/) for Epsilon’s review and testing practices.

## Build from a clean checkout

Use Node.js 24.16 or later in the 24.x line, pnpm 12.18.0, Git, Python 3, a C++
toolchain and Electron's Linux runtime libraries. See the [contributor guide](../.github/CONTRIBUTING.md)
for toolchain details. Run the following in a graphical Linux session.

```sh
git clone https://github.com/epsilon-records/epsilonkit.git
cd epsilonkit
pnpm setup:epsilonkit
pnpm dev:epsilonkit
```

The setup command installs the locked workspace dependencies, builds the CLI and
Electron desktop bundles, then verifies the bundled skills CLI. It stops on the first
failure. Rerun it after pulling code changes. It does not install a global command.

This is the local desktop path. For a full build including the mobile web bundle and
Linux Wayland clipboard helper, install Docker and run these additional commands.

```sh
pnpm -C mobile install --frozen-lockfile
pnpm build
```

## Offline CLI smoke test

After setup, run `pnpm verify:cli-bin --smoke`. This checks the built launcher
version, help output and JSON status in a temporary profile without provider
credentials. It expects no running app in that profile, even if your regular
desktop is open. The temporary profile is removed after the check.

## Verify the running app

From another terminal in the checkout, run the following command.

```sh
config/scripts/development/launch/epsilonkit.mjs status --json
```

Check that `result.app.running` is true and `result.runtime.state` is `ready`.
The package exposes the launcher as `epsilonkit` and `epsilonkit-dev`.

## Profile isolation

The launcher defaults to a private home at `~/.epsilonkit`. Set `EPSILONKIT_HOME`
to a dedicated absolute path for another instance and use the same value for its CLI.
The desktop profile lives under `.config/epsilonkit-dev` within that home.
Child processes see this home too, so sign-ins and shell settings may differ.
The launcher preserves `ORCA_BACKGROUND_LAUNCH=1` for unattended runs. It discards
other inherited Orca variables and sets the internal compatibility
variables for its own profile. This separates defaults and does not sandbox file access.

Use this entry point for coexistence testing. Direct Electron launches, the upstream
hot-reload runner and packaged installations are outside this verification.

## Codex execution dependencies

Use the managed Codex installer or the full official CLI package. For a container,
preserve the release directory layout and executable permissions. Mounting only
`bin/codex` can allow chat to respond while tool calls fail. Linux requires
`bin/codex-code-mode-host`, `codex-path/rg` and `codex-resources/bwrap` alongside
the CLI. Keep the remaining package resources with them.

After installation, check that Codex can run a command in a disposable repository
through EpsilonKit. A version check alone does not exercise the execution host.
If tools are missing, reinstall the complete package for the same platform.
