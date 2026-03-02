---
name: fast-setup
description: Export a working NanoClaw install to a portable archive, or import one onto a fresh clone. Use for backup, migration, or fast testing on new machines. Triggers on "fast-setup", "export config", "import config", "backup nanoclaw", "restore nanoclaw".
---

# Fast Setup (Export / Import)

Portable backup and restore for NanoClaw installs. Captures everything needed to recreate a working setup—minus secrets, message history, and logs—into a `.tar.gz` archive.

**Principle:** Run commands yourself. Only pause for user input when a real decision or credential is needed. Use `AskUserQuestion` for all user-facing questions.

## Mode Selection

AskUserQuestion: Export current install to archive, or Import from an existing archive?

- **Export** → go to [Export Flow](#export-flow)
- **Import** → go to [Import Flow](#import-flow)

---

## Export Flow

### 1. Pre-flight checks

Verify these exist (fail with clear message if missing):

- `store/auth/creds.json` — WhatsApp session
- `store/messages.db` — database
- `.env` — environment config

### 2. Read groups and tasks from SQLite

Run an inline script to dump registered_groups and scheduled_tasks as JSON. This avoids copying the SQLite binary (which contains message history and has version-portability issues).

```bash
npx tsx -e "
const Database = require('better-sqlite3');
const db = new Database('store/messages.db', { readonly: true });
const groups = db.prepare('SELECT * FROM registered_groups').all();
const tasks = db.prepare(\"SELECT * FROM scheduled_tasks WHERE status IN ('active','paused')\").all();
console.log(JSON.stringify({ groups, tasks }));
db.close();
"
```

Parse the JSON output. If it fails, report the error.

### 3. Build staging directory

```bash
STAMP=$(date +%Y%m%d-%H%M%S)
STAGE=/tmp/nanoclaw-backup-${STAMP}
mkdir -p "$STAGE"
```

Copy into `$STAGE`:

| Source | Destination | Notes |
|--------|-------------|-------|
| `store/auth/` | `auth/` | Full recursive copy — all session files |
| `.env` | `env.conf` | Filter: strip lines matching `TOKEN\|KEY\|SECRET\|PASSWORD\|CREDENTIAL` (case-insensitive). Keep `ASSISTANT_NAME`, feature flags, non-secret config. |
| *(from step 2)* | `registered_groups.json` | JSON array from SQLite |
| *(from step 2)* | `scheduled_tasks.json` | JSON array from SQLite |
| `groups/*/` | `groups/*/` | Recursive copy, but **exclude** `logs/` subdirectories |
| `~/.config/nanoclaw/mount-allowlist.json` | `mount-allowlist.json` | Optional — skip if missing |
| `mcp-servers.json` | `mcp-servers.json` | Optional — skip if missing |
| `nanoclaw-state.yaml` | `nanoclaw-state.yaml` | Optional — skip if missing |

### 4. Write manifest

Write `$STAGE/manifest.json`:

```json
{
  "version": "1.0",
  "created_at": "<ISO 8601 timestamp>",
  "hostname": "<hostname>",
  "groups": ["main", "global", ...],
  "assistant_name": "<from .env or 'unknown'>",
  "scheduled_tasks_count": <count>,
  "notes": "Exported by /fast-setup. Secrets stripped from env.conf."
}
```

### 5. Create archive and clean up

```bash
tar -czf "nanoclaw-backup-${STAMP}.tar.gz" -C /tmp "nanoclaw-backup-${STAMP}"
rm -rf "$STAGE"
```

Report: archive path, size, group count, task count.

---

## Import Flow

### 1. Pre-flight checks

Verify:
- `node_modules/` exists (user must have run `npm install` first). If missing, run `npm install`.
- If `store/auth/` already exists and has files, warn: "Existing WhatsApp session found. Import will overwrite it." AskUserQuestion: Continue or abort?

### 2. Find and extract archive

Look for `nanoclaw-backup-*.tar.gz` in the current directory. If multiple found, AskUserQuestion to pick one. If none found, AskUserQuestion for the path.

```bash
tar -xzf <archive> -C /tmp
```

Read and display `manifest.json` — show creation time, hostname, groups, assistant name, task count.

### 3. Restore auth

```bash
mkdir -p store/auth
cp -a /tmp/nanoclaw-backup-*/auth/* store/auth/
```

### 4. Restore environment

Read `env.conf` from the extracted archive. Read existing `.env` if present.

**Merge strategy:**
- Start with existing `.env` content (preserving any credentials already set)
- Add lines from `env.conf` that don't already exist in `.env` (by key name, i.e. everything before `=`)
- This preserves user's existing secrets while restoring non-secret config

Write the merged result to `.env`.

### 5. Create database and insert data

Run an inline `npx tsx` script that uses `better-sqlite3` directly (no compiled source needed). The script must:

1. Create the database at `store/messages.db` (mkdir -p `store/` first)
2. Run the full schema DDL (replicated from `src/db.ts:createSchema()`):

```sql
CREATE TABLE IF NOT EXISTS chats (
  jid TEXT PRIMARY KEY,
  name TEXT,
  last_message_time TEXT,
  channel TEXT,
  is_group INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT,
  chat_jid TEXT,
  sender TEXT,
  sender_name TEXT,
  content TEXT,
  timestamp TEXT,
  is_from_me INTEGER,
  is_bot_message INTEGER DEFAULT 0,
  PRIMARY KEY (id, chat_jid),
  FOREIGN KEY (chat_jid) REFERENCES chats(jid)
);
CREATE INDEX IF NOT EXISTS idx_timestamp ON messages(timestamp);

CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id TEXT PRIMARY KEY,
  group_folder TEXT NOT NULL,
  chat_jid TEXT NOT NULL,
  prompt TEXT NOT NULL,
  schedule_type TEXT NOT NULL,
  schedule_value TEXT NOT NULL,
  next_run TEXT,
  last_run TEXT,
  last_result TEXT,
  status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL,
  context_mode TEXT DEFAULT 'isolated'
);
CREATE INDEX IF NOT EXISTS idx_next_run ON scheduled_tasks(next_run);
CREATE INDEX IF NOT EXISTS idx_status ON scheduled_tasks(status);

CREATE TABLE IF NOT EXISTS task_run_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL,
  run_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  result TEXT,
  error TEXT,
  FOREIGN KEY (task_id) REFERENCES scheduled_tasks(id)
);
CREATE INDEX IF NOT EXISTS idx_task_run_logs ON task_run_logs(task_id, run_at);

CREATE TABLE IF NOT EXISTS router_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  group_folder TEXT PRIMARY KEY,
  session_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS registered_groups (
  jid TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  folder TEXT NOT NULL UNIQUE,
  trigger_pattern TEXT NOT NULL,
  added_at TEXT NOT NULL,
  container_config TEXT,
  requires_trigger INTEGER DEFAULT 1
);
```

3. `INSERT OR REPLACE` each row from `registered_groups.json`
4. `INSERT OR REPLACE` each row from `scheduled_tasks.json`

The script reads the JSON files from the extracted archive directory and uses parameterized statements. Example structure:

```typescript
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const archiveDir = process.argv[2]; // passed as argument
fs.mkdirSync('store', { recursive: true });
const db = new Database('store/messages.db');

// Run schema DDL (paste full DDL here)
db.exec(`...`);

// Insert registered groups
const groups = JSON.parse(fs.readFileSync(path.join(archiveDir, 'registered_groups.json'), 'utf-8'));
const insertGroup = db.prepare(
  `INSERT OR REPLACE INTO registered_groups (jid, name, folder, trigger_pattern, added_at, container_config, requires_trigger)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);
for (const g of groups) {
  insertGroup.run(g.jid, g.name, g.folder, g.trigger_pattern, g.added_at, g.container_config, g.requires_trigger);
}

// Insert scheduled tasks
const tasks = JSON.parse(fs.readFileSync(path.join(archiveDir, 'scheduled_tasks.json'), 'utf-8'));
const insertTask = db.prepare(
  `INSERT OR REPLACE INTO scheduled_tasks (id, group_folder, chat_jid, prompt, schedule_type, schedule_value, context_mode, next_run, last_run, last_result, status, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const t of tasks) {
  insertTask.run(t.id, t.group_folder, t.chat_jid, t.prompt, t.schedule_type, t.schedule_value, t.context_mode || 'isolated', t.next_run, t.last_run, t.last_result, t.status, t.created_at);
}

db.close();
console.log(JSON.stringify({ groups: groups.length, tasks: tasks.length }));
```

Write this as a temp file and run with `npx tsx`.

### 6. Restore group folders

```bash
cp -a /tmp/nanoclaw-backup-*/groups/* groups/
```

### 7. Restore optional files

Copy if present in archive:
- `mount-allowlist.json` → `~/.config/nanoclaw/mount-allowlist.json` (mkdir -p the parent)
- `mcp-servers.json` → `mcp-servers.json`
- `nanoclaw-state.yaml` → `nanoclaw-state.yaml`

### 8. Check for API credentials

Read `.env` and check for `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`. Also check macOS Keychain if on macOS:

```bash
security find-generic-password -s nanoclaw -a CLAUDE_CODE_OAUTH_TOKEN >/dev/null 2>&1
security find-generic-password -s nanoclaw -a ANTHROPIC_API_KEY >/dev/null 2>&1
```

If neither is found in `.env` or Keychain:

AskUserQuestion: Claude subscription (Pro/Max) or Anthropic API key?

- **Subscription:** Tell user to run `claude setup-token` in another terminal, copy the token, add `CLAUDE_CODE_OAUTH_TOKEN=<token>` to `.env`. Do NOT collect the token in chat.
- **API key:** Tell user to add `ANTHROPIC_API_KEY=<key>` to `.env`.

Wait for user to confirm credentials are set before continuing.

### 9. Build container image

```bash
./container/build.sh
```

If this fails, diagnose the error. Common fixes:
- Docker not running → `open -a Docker` (macOS) or `sudo systemctl start docker` (Linux)
- Stale cache → `docker builder prune -f` then retry

### 10. Build and install service

```bash
npm run build && npx tsx setup/index.ts --step service
```

Parse the status block output. Handle failures per the setup skill's step 10 instructions.

### 11. Verify

```bash
npx tsx setup/index.ts --step verify
```

Parse the status block. If STATUS=failed, report which checks failed and suggest fixes (same as setup skill step 11).

### 12. Clean up

```bash
rm -rf /tmp/nanoclaw-backup-*
```

Report success: groups restored, tasks restored, service status. Tell user to test by sending a message in their registered chat.

---

## Archive Contents Reference

```
nanoclaw-backup-YYYYMMDD-HHMMSS/
  manifest.json              # Version, timestamp, groups, assistant name
  auth/                      # Full store/auth/ (WA session files)
  env.conf                   # Non-secret .env lines
  registered_groups.json     # From SQLite as JSON
  scheduled_tasks.json       # Active/paused tasks from SQLite
  mount-allowlist.json       # Optional
  mcp-servers.json           # Optional (no tokens, just env var names)
  nanoclaw-state.yaml        # Optional
  groups/                    # Group folders minus logs/
    global/CLAUDE.md
    main/CLAUDE.md
    ...
```

**Not included:** API keys/tokens, message history, logs, node_modules, task_run_logs.

## Troubleshooting

**"better-sqlite3 not found" during import:** Run `npm install` first. The import script requires better-sqlite3 from node_modules.

**"WhatsApp session expired after import":** Sessions may expire if too much time passes. Re-authenticate: `npx tsx setup/index.ts --step whatsapp-auth -- --method qr-browser`

**"Archive missing registered_groups.json":** The export may have failed to read from SQLite. Re-export from a running install.

**Import on different OS:** Auth files are portable across platforms. The service step auto-detects macOS (launchd) vs Linux (systemd).
