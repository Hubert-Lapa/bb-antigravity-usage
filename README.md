# Antigravity Usage for BB

Provides local Antigravity quotas through BB's `provider-usage.v1` interface. Works with the built-in Provider Usage panel and other consumers such as BB Usage. This checkout is a local fork, not an upstream release.

## Requirements

- BB 0.47+ with Plugin SDK 0.6.79 or compatible; tested on BB 0.47.1.
- An existing Antigravity login. This plugin does **not** install or replace an ACP provider.
- On Unix, a token at `~/.gemini/antigravity-cli/antigravity-oauth-token`. Set `ANTIGRAVITY_TOKEN_PATH` for a different location.

Windows Credential Manager and file-token handling from upstream are retained. The fork's quota changes have not been tested on Windows.

## Reported quotas

The plugin prefers `retrieveUserQuotaSummary` on `daily-cloudcode-pa.googleapis.com`, with a fallback to `cloudcode-pa.googleapis.com`. It calls `fetchAvailableModels` only when the summary omits measured Gemini quotas.

- Summary buckets preserve their model family and actual window: five hours, seven days, daily, or unknown/custom. A five-hour bucket is no longer labelled weekly.
- All measured summary groups are exported dynamically. The live check returns five windows: Gemini 5 h / 7 days, Claude/GPT 5 h / 7 days, and Gemini 4 Argon weekly. Specific group names are preserved; future groups do not need a model allowlist. A bucket removed upstream disappears on the next successful read.
- Both flat and nested `remaining` payloads and optional `quotaSummary` envelopes are supported. Disabled or unmeasured buckets do not become zero-usage quotas. Provider bucket IDs remain stable when group order changes.
- If the summary omits Gemini, the plugin reads the Gemini models' `quotaInfo`. It reports a **custom model-quota overview**, labelled `Gemini · najmniejszy zapas modeli`, using the highest utilization (lowest remaining allowance) among the measured Gemini models. This is not a summed quota and does not imply that those models share one bucket.
- The model overview does **not** claim a five-hour or seven-day duration: that endpoint does not identify those windows. A reset is shown only when all equally most-used models agree on it.
- Missing quota measurements are omitted, never converted into zero usage.
- A complete measured summary does not depend on the model endpoint succeeding. If the model fallback is required and fails, that failure is reported rather than silently hiding Gemini. A failed attempt has no new successful observation timestamp.

### Request identity

Quota requests use `antigravity/cli/1.4.9`, a compatibility identity verified against the installed CLI's `/usage` request. A live A/B comparison using the same account, endpoint and body confirms that the older Hub identity returns Gemini and Claude/GPT but omits Gemini 4 Argon. Both the complete CLI header and its short form return all three groups.

The collector calls Google's API directly; it does not run an agent prompt or scrape terminal output. Dynamic parsing handles added and removed groups in the current response structure, but changes to Google's schema, endpoint or client gating can still require an update. Argon is a distinct weekly bucket (`gemini-argon-wtu-weekly`) on the tested Pro account; no extra five-hour bucket is invented. Its full-allowance reset timestamp moves between reads, so consumers should avoid treating that timestamp as a fixed renewal date while the allowance is full.

## Privacy and credentials

The plugin reads the local login token only to make quota requests. It does not log, display, or persist access or refresh tokens. If the access token is expired, it asks the locally installed `agy` CLI to refresh it by listing available models; this does not start an inference turn. As a fallback, an OAuth client secret may be supplied through `ANTIGRAVITY_OAUTH_CLIENT_SECRET`; the plugin contains no embedded OAuth secret.

The plugin has no declared settings, schedules, or database migrations. It does not delete the external Antigravity login. Endpoint overrides `ANTIGRAVITY_QUOTA_URL` and `ANTIGRAVITY_MODELS_URL` are intended for testing; they receive the access token, so configure only trusted endpoints.

## Build and install this fork

```sh
npm ci
npm run check
npm test
bb plugin build .
bb plugin install path:"$PWD" --yes
```

The plugin ID remains `bb-antigravity-usage`. If a managed Git installation already owns this ID, BB 0.47.1 refuses the path switch and requires removing that installation first. Removal deletes plugin-owned state. Back it up, obtain the operator's approval, and prepare the old version before removal. Do not install a parallel live copy under a different ID.

For an existing local-path installation, rebuild and run:

```sh
bb plugin reload bb-antigravity-usage
```

The official upstream project remains [defacid/bb-antigravity-usage](https://github.com/defacid/bb-antigravity-usage). Installing that repository does not install the changes in this local fork.
