# Bot app check

`BOT_MCP_APPS` in `src/shared/bots/bot-mcp-apps.ts` is the list of vendor MCP servers that a bot's **Add to** menu offers. The weekly `Bot App Check` workflow probes each one live (an app with a URL `variable` at each of its `choices`, or at its default host) so a server that stops working the way we list it gets noticed before users hit it.

```sh
node config/scripts/bot-apps/bot-app-catalog-smoke.mjs [report.json]
```

It prints one PASS/FAIL line per app, writes a JSON report when given a path, and exits 1 if any app fails.

## What each kind must do

- `signIn: 'none'`: an unauthenticated MCP `initialize`, then `tools/list`, both succeed.
- `signIn: 'browser'`: the bot's CLI will sign in through OAuth, so the server must make that possible without any setup on our side:
  - an unauthenticated `initialize` gets `401` with a `Bearer` `WWW-Authenticate` challenge;
  - protected-resource metadata (RFC 9728) is found at the challenge's `resource_metadata` URL, or at the well-known path when the challenge names none, and its `resource` covers the app URL;
  - one of its authorization servers publishes metadata (RFC 8414, or OpenID discovery as a fallback) with a `registration_endpoint`, response type `code`, and PKCE method `S256`.

Documents are validated with the MCP SDK's own schemas.

## Safety

The probe talks to third-party servers, so it stays read-only and narrow: https only, every host must resolve to public addresses (the connection is pinned to the vetted address), bodies stop at 1 MB, each request has a deadline, GET redirects are followed by hand under the same rules, and the only POST goes to the app's own MCP URL. It never registers a client and never sends credentials.

## Adding an app

Add the entry to `BOT_MCP_APPS`, run the command above, and include its passing output in the PR.

Check the vendor's docs for a list of approved MCP clients first, and skip an app that restricts clients: its server passes this check but refuses Orca's sign-in.

## Files

- `bot-app-catalog-smoke.mjs`: entry point the workflow runs.
- `app-kind-check.mjs`: the per-kind rules.
- `guarded-request.mjs`, `public-address.mjs`: the restricted HTTPS client.

## Slack bot names

`slack-bot-names.mjs` sets each employee bot's Slack display name to "First Last (Title)", as the
bot is named in Orca (for example "Pepper Quill (Chief of Staff)"), through Slack's App Manifest
API, one change per minute (Slack's limit for a configuration token). App names are never changed.
A display name over Slack's 80 characters is flagged as `too long` and left as it is, never
shortened; a bot not named "First Last (Title)" is left alone.
Previews by default; `--apply` changes Slack. Running it by hand needs no setup: the access token
(`xoxe.xoxp-…`) is typed at a hidden prompt and stays in memory.

### Running unattended

A scheduled runner can execute `slack-bot-names.mjs --apply` with no person present. It supplies the
tokens as environment variables (the runner reads them from Infisical), and gets the rotated refresh
token back through a file:

| Variable                             | Meaning                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `SLACK_BOT_NAMES_REFRESH_TOKEN`      | the stored `xoxe-…` refresh token                                             |
| `SLACK_BOT_NAMES_REFRESH_TOKEN_FILE` | file the run writes the new refresh token to, mode 0600                       |
| `SLACK_BOT_NAMES_ACCESS_TOKEN`       | optional: a still-valid `xoxe.xoxp-…` token to use as is (nothing is rotated) |

Each rotation spends the refresh token and returns a new one (Slack's `tooling.tokens.rotate`), so
the runner must write the file's contents back to Infisical after every run, before the next one
starts. A refresh token with nowhere to save the new one makes the run refuse to start rather than
burn the key. The tokens never appear in stdout, stderr or the saved report.

The run rotates before touching any app, and if Slack rejects the access token mid-run it rotates
once more and retries only the apps it lost. Every app is checked, but only ones whose names are
wrong are updated, so a scheduled run with no new bots changes nothing. Apps that still fail
(`app_not_found`, `invalid_manifest`, …) or whose name is too long leave `ALERT:` lines on stderr and exit 1; the runner's
alerting should treat any non-zero exit as a failure needing a person — usually a fresh refresh
token from a Slack admin. Repeated network or Slack-side errors are retried inside the run first.

One-time operator setup: store this app's refresh token in Infisical under
`SLACK_BOT_NAMES_REFRESH_TOKEN`, set `SLACK_BOT_NAMES_REFRESH_TOKEN_FILE` to a path in the runner's
own writable state directory, have the runner copy that file's contents back to the Infisical entry
after each run, and schedule the run (every 15 minutes is enough; it sleeps only when it has work).

Tests: `pnpm test config/scripts/bot-apps/slack-bot-names.test.mjs`.
