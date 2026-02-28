# Intent: src/ipc.ts modifications

## What changed
Fixed double timezone offset bug on "once" scheduled tasks.

## Key sections

### schedule_task handler — "once" branch (~line 237)
- Added: timezone suffix detection before parsing. If `schedule_value` has no `Z` or `+/-HH:MM` suffix, appends `Z` to treat it as UTC.
- Reason: The container agent generates UTC timestamps but strips the `Z` suffix to satisfy the MCP tool validation. The host's `new Date()` then re-interprets the bare string as local time, adding the timezone offset a second time. A task meant for "30 seconds from now" ends up 8 hours late (in PST).
- The fix normalizes bare timestamps to UTC before parsing.

## Invariants
- Timestamps that already have a timezone indicator (`Z`, `+05:30`, etc.) are unaffected
- Cron and interval schedule types are unaffected
- All other IPC handlers are unchanged

## Upstream tracking
This is a local workaround. PR #517 (qwibitai/nanoclaw) implements a more comprehensive fix with per-task timezone storage. Once that merges and is pulled via `/update`, this skill can be removed.

## Must-keep
- All existing IPC command handlers
- The cron and interval parsing branches
- All validation and error logging
