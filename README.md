# Antigravity Usage for BB

Provides local Antigravity quotas through BB's `provider-usage.v1` interface. Works with the built-in Provider Usage panel and other consumers such as BB Usage. This checkout is a local fork, not an upstream release.

## Requirements

- BB 0.47+ with Plugin SDK 0.6.79 or compatible; tested on BB 0.47.1.
- An existing Antigravity login. This plugin does **not** install or replace an ACP provider.
- On Unix, a token at `~/.gemini/antigravity-cli/antigravity-oauth-token`. Set `ANTIGRAVITY_TOKEN_PATH` for a different location.

Windows Credential Manager and file-token handling from upstream are retained. The fork's quota changes have not been tested on Windows.

## Reported quotas

The plugin reads both `retrieveUserQuotaSummary` and `fetchAvailableModels`, preferring `daily-cloudcode-pa.googleapis.com` with a fallback to `cloudcode-pa.googleapis.com`.

- Summary buckets preserve their model family and actual window: five hours, seven days, daily, or unknown/custom. A five-hour bucket is no longer labelled weekly.
- Gemini summary buckets, when present, are displayed separately with their actual windows.
- If the summary omits Gemini, the plugin reads the Gemini models' `quotaInfo`. It reports a **custom model-quota overview**, labelled `Gemini · najmniejszy zapas modeli`, using the highest utilization (lowest remaining allowance) among the measured Gemini models. This is not a summed quota and does not imply that those models share one bucket.
- The model overview does **not** claim a five-hour or seven-day duration: that endpoint does not identify those windows. A reset is shown only when all equally most-used models agree on it.
- Missing quota measurements are omitted, never converted into zero usage.
- Failure of either required endpoint is reported as an error rather than silently hiding Gemini. A failed attempt has no new successful observation timestamp.

A live check on the local account returned two Claude/GPT summary windows (five hours and seven days) and model quotas for Gemini, but no named Gemini weekly bucket. The plugin does not fabricate a fourth window.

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
