---
name: keychain
description: "macOS Keychain integration for encrypted secret storage. Installs Keychain support into the codebase and provides ongoing secret management (list, add, remove, migrate, status)."
---

# macOS Keychain Integration

This skill adds macOS Keychain support to NanoClaw for encrypted-at-rest secret storage, then provides ongoing credential management. Secrets stored in Keychain are checked before `.env` at runtime — no code changes needed after installation.

**macOS only.** On Linux, secrets remain in `.env`.

## Phase 1: Pre-flight

### Check platform

```bash
[[ "$(uname)" == "Darwin" ]] && command -v security &>/dev/null && echo "KEYCHAIN_AVAILABLE" || echo "KEYCHAIN_UNAVAILABLE"
```

If KEYCHAIN_UNAVAILABLE: Tell the user macOS Keychain requires macOS with the `security` CLI. Stop here.

### Check if already applied

Read `.nanoclaw/state.yaml`. If `keychain` is in `applied_skills`, skip to Phase 3 (Manage Secrets). The code changes are already in place.

Also check if `src/keychain.ts` already exists — if so, the skill may have been applied manually. Confirm with the user and skip to Phase 3.

## Phase 2: Apply Code Changes

Run the skills engine to apply this skill's code package. The package files are in this directory alongside this SKILL.md.

### Initialize skills system (if needed)

If `.nanoclaw/` directory doesn't exist yet:

```bash
npx tsx scripts/apply-skill.ts --init
```

### Apply the skill

```bash
npx tsx scripts/apply-skill.ts .claude/skills/keychain
```

This deterministically:
- Adds `src/keychain.ts` (Keychain CRUD module wrapping the `security` CLI)
- Three-way merges Keychain lookup into `src/env.ts` (checks Keychain before `.env`)
- Three-way merges Keychain detection into `setup/environment.ts` (reports `KEYCHAIN_AVAILABLE` and `HAS_KEYCHAIN_CREDENTIALS`)
- Three-way merges Keychain credential check into `setup/verify.ts` (checks Keychain before `.env` for verification)
- Records the application in `.nanoclaw/state.yaml`

If the apply reports merge conflicts, read the intent files:
- `modify/src/env.ts.intent.md` — Keychain-first lookup with `.env` fallback
- `modify/setup/environment.ts.intent.md` — Keychain availability detection
- `modify/setup/verify.ts.intent.md` — Keychain credential verification

### Validate code changes

```bash
npm run build
```

Build must be clean before proceeding.

### Restart service

The code changes require a restart to take effect:

```bash
# macOS (launchd)
launchctl kickstart -k gui/$(id -u)/com.nanoclaw

# Linux (systemd)
systemctl --user restart nanoclaw
```

## Phase 3: Manage Secrets

**Principle:** Never display secret values in chat. Show only account names, existence status, and storage location.

If the user's intent is clear from context, proceed directly to the relevant section. Otherwise:

AskUserQuestion: What would you like to do?
- **List** — Show which secrets are stored in Keychain
- **Add** — Store a new secret in Keychain
- **Remove** — Delete a secret from Keychain
- **Migrate** — Move secrets from `.env` to Keychain (and clean up `.env`)
- **Status** — Check credential health (Keychain vs `.env`, missing secrets)

### List

Show all NanoClaw secrets in Keychain by account name:

```bash
security dump-keychain 2>/dev/null | grep -B4 '"svce"<blob>="com.nanoclaw.secrets"' | grep '"acct"<blob>=' | sed 's/.*"acct"<blob>="//' | sed 's/"//' | sort
```

Present as a bullet list. If empty: "No NanoClaw secrets found in Keychain."

### Add

**Choose secret:**

AskUserQuestion with known NanoClaw secret names plus a custom option:
- CLAUDE_CODE_OAUTH_TOKEN (Claude subscription token)
- ANTHROPIC_API_KEY (Anthropic API key)
- SOCIALDATA_API_KEY (SocialData API key)
- TWITTERAPIIO_API_KEY (TwitterAPI.io key)
- TWITTER_USER_ID (Twitter/X user ID)
- SLACK_BOT_TOKEN (Slack bot token)
- SLACK_APP_TOKEN (Slack app-level token)
- DISCORD_BOT_TOKEN (Discord bot token)
- TELEGRAM_BOT_TOKEN (Telegram bot token)
- Custom (ask user for the name)

**Check existence:**

```bash
security find-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" >/dev/null 2>&1 && echo "EXISTS" || echo "NOT_FOUND"
```

If EXISTS: ask user whether to overwrite. If no, stop.

**Store the secret:**

Do NOT collect the secret value in chat. Tell the user to run this command themselves:

```
security add-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" -w "PASTE_VALUE_HERE" -U
```

For CLAUDE_CODE_OAUTH_TOKEN: remind the user to run `claude setup-token` first to get the token.

After the user confirms they ran it, verify:

```bash
security find-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" >/dev/null 2>&1 && echo "STORED" || echo "FAILED"
```

**Restart note:** If this is a new secret (not previously in `.env`), NanoClaw needs a restart to pick it up due to in-memory caching. Offer to restart.

### Remove

List current secrets (same as List section), then let the user choose which to remove.

AskUserQuestion: Are you sure you want to delete ACCOUNT_NAME from Keychain? This cannot be undone.

```bash
security delete-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" 2>&1
```

Verify removal:

```bash
security find-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" >/dev/null 2>&1 && echo "STILL_EXISTS" || echo "DELETED"
```

Offer to restart service (cached value will persist until restart).

### Migrate (`.env` to Keychain)

**Identify secrets in `.env`:**

Read the `.env` file. Identify lines that are secrets — keys matching patterns like `*TOKEN*`, `*KEY*`, `*SECRET*`, `*PASSWORD*`.

Exclude non-secret config vars that must stay in `.env`:
- `ASSISTANT_NAME`, `ASSISTANT_HAS_OWN_NUMBER`
- `SLACK_ONLY`, `TELEGRAM_ONLY`
- `CONTAINER_IMAGE`, `CONTAINER_TIMEOUT`, `CONTAINER_MAX_OUTPUT_SIZE`
- `MAX_CONCURRENT_CONTAINERS`, `IDLE_TIMEOUT`
- `LOG_LEVEL`, `TZ`

**Confirm migration:**

AskUserQuestion: These secrets were found in `.env` and can be migrated to Keychain: (list them). Migrate all, or choose specific ones?
- Migrate all
- Choose specific ones
- Cancel

**Migrate each secret:**

For each secret, read the value from `.env` and write to Keychain in a single Bash command. The value is piped — never shown in chat:

```bash
VALUE=$(grep '^ACCOUNT_NAME=' .env | head -1 | cut -d= -f1 --complement | sed "s/^['\"]//;s/['\"]$//") && \
  security add-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" -w "$VALUE" -U && \
  echo "MIGRATED" || echo "FAILED"
```

Verify each one:

```bash
security find-generic-password -s "com.nanoclaw.secrets" -a "ACCOUNT_NAME" >/dev/null 2>&1 && echo "VERIFIED" || echo "NOT_FOUND"
```

If any migration fails, stop and report which succeeded and which failed.

**Clean up `.env`:**

AskUserQuestion: All secrets have been migrated to Keychain. Remove the migrated entries from `.env`?
- Yes, clean up `.env`
- No, keep `.env` as backup

If yes: Read `.env` with the Read tool, remove the migrated lines (keep comments and non-secret config), write back with the Write tool. Do NOT use `sed -i`.

No restart needed for migration — the same values are now in Keychain, and `readEnvFile()` checks Keychain first.

### Status / Health Check

**Gather data:**

Get Keychain contents:

```bash
security dump-keychain 2>/dev/null | grep -B4 '"svce"<blob>="com.nanoclaw.secrets"' | grep '"acct"<blob>=' | sed 's/.*"acct"<blob>="//' | sed 's/"//' | sort
```

Get `.env` secret entries:

```bash
grep -E '^[A-Z_]*(TOKEN|KEY|SECRET|PASSWORD)=' .env 2>/dev/null | cut -d= -f1 | sort
```

**Present health report as a table:**

| Secret | Keychain | .env | Status |
|--------|----------|------|--------|
| CLAUDE_CODE_OAUTH_TOKEN | Yes | No | OK |
| ANTHROPIC_API_KEY | No | No | -- |
| SOCIALDATA_API_KEY | Yes | Yes | Duplicated |

Status values:
- **OK** — present in Keychain (preferred) or `.env`
- **Duplicated** — present in both (recommend running migrate to consolidate)
- **Missing** — required auth secret not found anywhere
- **--** — optional, not configured

At minimum, one of `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` must be present. Flag if neither is found.

Include recommendations:
- Duplicates: suggest running migrate
- Missing auth: critical warning
- Secrets only in `.env`: suggest migrating to Keychain for encryption at rest

## Troubleshooting

**"The specified item could not be found"** — Normal. Means the secret doesn't exist in Keychain.

**Keychain access prompt (system dialog)** — macOS may ask for permission. User must click "Allow" or "Always Allow". For repeated prompts: open Keychain Access.app, find `com.nanoclaw.secrets` entries, set access control to "Allow all applications".

**No `.env` file** — Fine when all secrets are in Keychain. Status check should note this.

**Permission denied on `.env`** — Check with `ls -la .env`, fix with `chmod 600 .env`.

**Restart requirements** — NanoClaw caches Keychain lookups in memory. Adding new secrets or changing values requires a service restart. Migration from `.env` does not (same values, already loaded).
