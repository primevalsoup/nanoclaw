import fs from 'fs';
import path from 'path';
import { readKeychainSecrets } from './keychain.js';
import { logger } from './logger.js';

/**
 * Read values for the requested keys.
 * Checks macOS Keychain first (per-key), then falls back to .env file.
 * Does NOT load anything into process.env — callers decide what to
 * do with the values. This keeps secrets out of the process environment
 * so they don't leak to child processes.
 */
export function readEnvFile(keys: string[]): Record<string, string> {
  // Try Keychain first (no-op on non-macOS)
  const keychainValues = readKeychainSecrets(keys);

  // Determine which keys still need .env lookup
  const remainingKeys = keys.filter((k) => !(k in keychainValues));

  if (remainingKeys.length === 0) {
    return keychainValues;
  }

  // Fall back to .env for remaining keys
  const envFile = path.join(process.cwd(), '.env');
  let content: string;
  try {
    content = fs.readFileSync(envFile, 'utf-8');
  } catch (err) {
    logger.debug({ err }, '.env file not found, using defaults');
    return keychainValues;
  }

  const result: Record<string, string> = { ...keychainValues };
  const wanted = new Set(remainingKeys);

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!wanted.has(key)) continue;
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (value) result[key] = value;
  }

  return result;
}
