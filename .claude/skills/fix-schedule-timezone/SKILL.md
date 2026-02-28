---
name: fix-schedule-timezone
description: "Fix double timezone offset on 'once' scheduled tasks. Bare timestamps from the container agent are treated as UTC instead of local time."
---

# Fix: Schedule Timezone Offset

Fixes a bug where "once" scheduled tasks fire hours late due to a double timezone offset.

**Root cause:** The container agent sends UTC timestamps without a `Z` suffix (e.g., `2026-02-27T21:13:30`). The host IPC handler passes this to `new Date()` which interprets it as local time, then `.toISOString()` converts back to UTC — adding the timezone offset twice.

**Fix:** In `src/ipc.ts`, append `Z` to bare timestamps before parsing, so they're correctly treated as UTC.

**Upstream:** PR #517 (qwibitai/nanoclaw) implements a more comprehensive per-task timezone fix. Once that merges, this skill can be removed.

## Apply

```bash
npx tsx scripts/apply-skill.ts .claude/skills/fix-schedule-timezone
npm run build
```

Restart the service after applying.
