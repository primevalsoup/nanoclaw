# Intent: setup/verify.ts modifications

## What changed
Added Keychain as the first source checked for credentials in the verification step.

## Key sections

### Imports (top of file)
- Added: `hasKeychainSecret` from `../src/keychain.js`
- Existing: all other imports unchanged

### Step 3: Check credentials
- Changed: Now checks Keychain first via `hasKeychainSecret('CLAUDE_CODE_OAUTH_TOKEN')` and `hasKeychainSecret('ANTHROPIC_API_KEY')`
- Changed: `.env` check is now the fallback (only runs if Keychain has neither key)
- The overall result is still `credentials = 'configured' | 'missing'` — callers are unaffected

## Invariants
- All other verification steps (service, container runtime, WhatsApp auth, registered groups, mount allowlist) are unchanged
- The emitStatus 'VERIFY' event still fires with the same fields
- The overall status logic is unchanged
- The exit code behavior is unchanged

## Must-keep
- All 6 verification steps in order
- The `emitStatus('VERIFY', ...)` call with all existing fields
- The `process.exit(1)` on failure
