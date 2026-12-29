# Secrets Inventory and Rotation Procedure (P0-4)

Scope: how secrets are configured, what is checked, and how to rotate each one. This
document does not contain any secret value. No production secret was rotated in this pass.

## 1. Inventory

| Variable | Purpose | Required in production | Rotation impact |
|---|---|---|---|
| `BRAHMA_OWNER_TOKEN` | owner authentication | yes (process refuses to start without it) | every owner browser session and automation must re-authenticate |
| `BRAHMA_OPERATOR_TOKEN` | operator authentication (optional) | no | operator sessions |
| `BRAHMA_HMAC_SECRET` (or `BRAHMA_TOKEN_SECRET`, alias) | signs capability tokens (≥ 32 chars) | yes, for privileged execution and approvals | outstanding tokens become invalid (expire within 300 s anyway) |
| device pairing secret | per-device heartbeat HMAC | per paired device | the device must be re-paired; the old secret stops working |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `ALO_OPENAI_COMPAT_KEY` | model providers | as needed | provider-side revoke and reissue |
| `GITHUB_TOKEN` / `GH_TOKEN` | GitHub read and PR creation | only for GitHub features | revoke the old token in GitHub |
| `HOMEASSISTANT_TOKEN` | Home Assistant | only for smart-home features | Home Assistant long-lived token |
| `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_ACCESS_TOKEN` | Spotify OAuth | only for Spotify | re-authorize |
| `RESTIC_PASSWORD` or `RESTIC_PASSWORD_FILE` | encrypted backup repository | for restic backups | **rotating the repository password requires `restic key add` and then removal of the old key. Never change it without a verified restore.** |

Rules: secrets live in the server environment or a 0600 file (`ubuntu/systemd`
`EnvironmentFile`, or `systemd-creds`). They are never placed in git, `.env.example`
(which contains placeholders only), frontend code, logs or audit entries.

## 2. Checks already in place

- Production refuses to start without `BRAHMA_OWNER_TOKEN` (verified: FATAL exit).
- HMAC secrets shorter than 32 characters are refused; development uses an ephemeral per-process secret.
- Startup logs report only the presence and mode of the secret (`tokenSecretStatus`), never the value.
- `redactSecrets` is applied to audit entries, errors and UI output; credential-shaped
  memory writes are refused (`CREDENTIAL_REFUSED`).
- Tests assert that secret values do not appear in refusal output (`platform-server` suite).

## 3. Rotation procedure (owner runs on the target host)

Run these steps in order. Stop after any failed check.

1. **Prepare.** Take a fresh backup (`executor backup.create` or the restic script) and
   confirm `backup.verify` passes. Note the current `systemctl is-active alo-brahma`.
2. **Generate** the new value on the host, never in chat: `openssl rand -hex 32`.
3. **Write** the new value into the 0600 env file for the service. Do not echo it.
4. **Restart** `alo-brahma` (`systemctl restart alo-brahma`). Capability tokens issued
   under the old HMAC secret stop verifying. This is intended.
5. **Check** `GET /api/brahma/ready` and `GET /api/brahma/status` (owner token). Confirm
   `tokenConfigured` is true and `authMode` is `token`.
6. **Devices are not affected by the HMAC rotation.** Each device pairing secret is an
   independent random value (stored only as a hash). Re-pair a device only if its own secret
   was exposed: revoke the record first (`POST /api/brahma/servers/revoke`), then pair again.
7. **Revoke** the old provider or GitHub token in the provider console. Do this only after
   the new one is verified with `GET /api/brahma/providers` or `GET /api/brahma/github/status`.
8. **Record** the rotation date and reason in the operator log. Do not record the value.

## 4. Emergency revocation

- Owner token compromised: set a new `BRAHMA_OWNER_TOKEN`, restart, and treat every audit entry since the suspected time as untrusted until reviewed.
- Capability token compromised: revoke by `jti` (`revokeCapabilityToken`). The revocation is durable.
- Device compromised: `POST /api/brahma/servers/revoke` with its `deviceId`.

## 5. Not verified in this environment

- Live rotation on Server A (BLOCKED: owner access and approval).
- Provider-side revocation (BLOCKED: no provider accounts used here).
