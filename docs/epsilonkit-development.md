# EpsilonKit Linux development

After building the desktop and CLI, run `pnpm dev:epsilonkit` from the checkout.
Use `config/scripts/development/launch/epsilonkit.mjs status --json` to check the running app.
The package exposes the same launcher as `epsilonkit` and `epsilonkit-dev`.
Building the CLI does not install a global command.

The launcher defaults to a private home at `~/.epsilonkit`. Set `EPSILONKIT_HOME`
to a dedicated absolute path for another instance and use the same value for its CLI.
The desktop profile lives under `.config/epsilonkit-dev` within that home.
Child processes see this home too, so sign-ins and shell settings may differ.
The launcher discards inherited Orca variables and sets the internal compatibility
variables for its own profile. This separates defaults and does not sandbox file access.

Use this entry point for coexistence testing. Direct Electron launches, the upstream
hot-reload runner and packaged installations are outside this verification.
