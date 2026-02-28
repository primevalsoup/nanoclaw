# Intent: setup/environment.ts modifications

## What changed
Added Keychain availability detection and credential check to the environment preflight step.

## Key sections

### Imports (top of file)
- Added: `hasKeychainSecret`, `isKeychainAvailable` from `../src/keychain.js`
- Existing: all other imports unchanged

### run() function body
- Added: `keychainAvailable` check via `isKeychainAvailable()`
- Added: `hasKeychainCredentials` check — true if Keychain has `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`
- Added: Both values included in logger output and `emitStatus` payload
- Added: `KEYCHAIN_AVAILABLE` and `HAS_KEYCHAIN_CREDENTIALS` fields in `emitStatus('CHECK_ENVIRONMENT', ...)`
- Unchanged: All existing checks (platform, Docker, Apple Container, .env, auth, registered groups)

## Design decisions

### Keychain check placement
The Keychain check runs after container runtime checks and before the existing config checks. This ordering makes the log output read naturally (platform → runtimes → keychain → config).

### emitStatus fields
The `/setup` SKILL.md references `KEYCHAIN_AVAILABLE` and `HAS_KEYCHAIN_CREDENTIALS` in its Step 4 (Claude Authentication) to determine whether to offer Keychain storage. These field names must match exactly.

## Invariants
- All existing environment checks are preserved
- The emitStatus 'CHECK_ENVIRONMENT' event still fires with STATUS: 'success'
- No existing status fields are removed or renamed
- The function signature is unchanged

## Must-keep
- All existing checks (platform, WSL, headless, Apple Container, Docker, .env, auth, registered groups)
- The `emitStatus('CHECK_ENVIRONMENT', ...)` call with all existing fields
