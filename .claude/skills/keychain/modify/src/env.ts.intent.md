# Intent: src/env.ts modifications

## What changed
Added macOS Keychain as the primary secret source, falling back to `.env` for keys not found in Keychain.

## Key sections

### Imports (top of file)
- Added: `readKeychainSecrets` from `./keychain.js`
- Existing: `fs`, `path`, `logger` unchanged

### readEnvFile() function
- Added: Keychain lookup as first step via `readKeychainSecrets(keys)`
- Added: Early return if all keys found in Keychain (skips `.env` read entirely)
- Added: Filter to only look up remaining keys in `.env`
- Changed: Result starts with `{ ...keychainValues }` instead of empty `{}`
- Unchanged: All `.env` parsing logic (line splitting, quote stripping, comment skipping)

## Design decisions

### Keychain-first, .env fallback
Keychain values always win. If a key is in both Keychain and `.env`, the Keychain value is used. This lets users migrate incrementally — `.env` entries can be removed one by one.

### No-op on non-macOS
`readKeychainSecrets()` returns `{}` when Keychain is unavailable (non-macOS), so the function degrades to its original `.env`-only behavior with no branching needed.

## Invariants
- All existing `.env` parsing logic is preserved exactly
- The function signature and return type are unchanged
- Callers are unaffected — they get the same `Record<string, string>` regardless of source
- Secrets are still never loaded into `process.env`

## Must-keep
- The `.env` fallback path — Keychain is optional, `.env` must always work
- Quote stripping for both single and double quotes
- Comment and empty line skipping
- The logger.debug for missing `.env` file
