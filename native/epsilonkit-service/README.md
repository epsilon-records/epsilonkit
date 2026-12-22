# EpsilonKit native dogfood

One trusted local Git checkout, one durable conversation and at most one open question per profile. This is a separate SwiftUI and Rust client, independent of the desktop runtime. It does not import desktop settings, chats or permission approvals. Answering a question supplies text to Codex. It never grants shell access.

## Install on macOS 14 or newer

1. Compare `shasum -a 256 EpsilonKit-dogfood.zip` with the private handoff. Unzip and move EpsilonKit.app to Applications. This private build uses ad hoc signatures without notarization. If macOS blocks launch, leave security settings unchanged and report the warning.
2. Install and authenticate a current Codex CLI supporting ephemeral execution, read-only sandboxing, ignoring user config and structured output. Check `command -v codex` and `codex login status` in Terminal. If using a Node installation, keep Node available alongside the executable or via Homebrew.
3. Choose a trusted Git root and your Codex executable. Use Command-Shift-G in the picker for hidden paths. Ask a question such as “Ask me to choose Blue or Green, then repeat my choice.” Use a button or enter a custom answer. Quit and reopen with the same project to continue. Quitting drains the active turn before stopping the worker.
4. For a terminal client while the worker runs, use the following in a fresh shell.

```sh
bin=/Applications/EpsilonKit.app/Contents/MacOS
env -u EPSILONKIT_NODE EPSILONKIT_NATIVE=1 EPSILONKIT_CLI="$bin/epsilonkit-service" "$bin/epsilonkit-tui"
```

Ctrl+N starts the first chat, Ctrl+R refreshes, Ctrl+P shows choices. Use the composer for a custom answer. If the driver stops unexpectedly, review the interrupted turn in the app before explicitly retrying it.

## Optional Slack bridge

Slack stays off until explicitly paired. Use a dedicated Slack app installed only in the intended workspace. Import [the manifest](slack-manifest.yaml), enable App Home and Socket Mode, install with only the bot scope `chat:write`, then create an app-level token with only `connections:write`. No public inbound endpoint or message-history access is required.

In a private terminal run `bash pair-slack.sh` from this directory or the installed app’s Contents/Resources directory. Enter the workspace, app and owner IDs from Slack. Confirm the owner ID carefully. Leave the channel blank for the owner's DM. For an explicitly authorized channel invite the app first and optionally supply the parent message timestamp. Channel members can see questions and choices. Only the paired owner can answer. Supply both tokens at the hidden prompts, never in chat or command arguments. Keep that process running. Ctrl+C disconnects it. Resolve outstanding cards before changing routes.

Only pending questions and choices go to Slack. The app publishes the pending question to the owner's Home tab. Resolution replaces a posted question with a generic confirmation. Local and Slack answers compete for the same locked revision. A stale card cannot enqueue another turn. A network failure between posting and saving a Slack message ID can leave a duplicate card. The revision still protects the answer.

## Local development

Use a current Rust toolchain with file locking support, Python 3.9+ and Git. Run `cargo build --locked` and `cargo test --locked`. Run `python3 smoke.py target/debug/epsilonkit-service` and `python3 -B test_reload.py target/debug/epsilonkit-service` for offline checks. On a Mac with both Apple Rust targets and Xcode, run `bash mac/build.sh` with CARGO_TARGET_DIR unset.

For a separate developer profile export the same private absolute EPSILONKIT_STATE directory to all clients. Default storage is ~/Library/Application Support/EpsilonKit Dogfood. It contains plaintext history and the current revision. Do not share that folder. Each read-only ephemeral Codex turn receives the transcript, so avoid sensitive content. Sessions are intended for short dogfood runs. Codex usage counts against your account.

```sh
export EPSILONKIT_STATE="$HOME/Library/Application Support/EpsilonKit Dev"
export EPSILONKIT_PROJECT="/absolute/path/to/trusted/git/root"
export EPSILONKIT_CODEX="$(command -v codex)"
target/debug/epsilonkit-service serve
```

For hot reload run `python3 reload.py --trust-checkout "$PWD"` **instead of** serve in a developer-owned checkout of this service. Start the app from that same environment with the external worker option. Never enable reload for a checkout that agents, other users or unreviewed PRs can modify. Any Rust edit there can execute as you. Keep the agent's project separate. The supervisor snapshots local src/*.rs changes after a debounce, freezes manifests and schema at startup, builds offline and checks health before draining the prior worker. It waits indefinitely for an active turn. A failed build leaves the current worker running. A failed startup restores the previous executable. Restart the supervisor manually for dependency, schema or supervisor changes. The separate Slack process stays connected.

## Stage a macOS release candidate

Keep using `bash mac/build.sh` for the private ZIP. Never distribute it through the website. Only run the following in a clean, trusted macOS release checkout after authorization to sign and submit to Apple. This requires the same build tools as dogfood, matching Developer ID Application and Installer certificates in Keychain, and a saved notarytool profile.

From `native/epsilonkit-service`, set `EPSILONKIT_APPLICATION_IDENTITY` to the full certificate name (for example `Developer ID Application: Example Inc (ABCDEFGHIJ)`) and `EPSILONKIT_NOTARY_PROFILE` to the profile name. Run `python3 mac/package_public.py 1.2.3` with the intended version. Use three decimal components with a major version of 1–9999 and minor and patch values of 0–99.

The script stages only the signed, notarized and stapled installer and `release.json` in a new private `dist/candidates/1.2.3/` directory. It does not publish or approve. The public bundle uses `co.epsilonkit.native` and installs to /Applications/EpsilonKit.app. Test on clean Macs without a dogfood installation because the application paths coincide.

Before release, verify `shasum -a 256 EpsilonKit-1.2.3-universal.pkg` and byte count against the manifest, check Gatekeeper and test installation and launch on Apple silicon and Intel. Require separate trusted approval of the exact version, filename, size and digest for epsilonkit-web. Keep the candidate manifest with `approved` false until that review. Never expose the staging directory.
