import { execSync } from 'child_process';
import os from 'os';
import { logger } from './logger.js';

const KEYCHAIN_SERVICE = 'com.nanoclaw.secrets';

// Cache: avoids shelling out to `security` on every agent launch.
// null = not yet checked, true/false = result.
let _keychainAvailable: boolean | null = null;
const _secretCache = new Map<string, string | null>();

/**
 * Check if macOS Keychain is available (darwin + security CLI exists).
 */
export function isKeychainAvailable(): boolean {
  if (_keychainAvailable !== null) return _keychainAvailable;
  if (os.platform() !== 'darwin') {
    _keychainAvailable = false;
    return false;
  }
  try {
    execSync('command -v security', { stdio: 'ignore' });
    _keychainAvailable = true;
  } catch {
    _keychainAvailable = false;
  }
  return _keychainAvailable;
}

/**
 * Read a secret from macOS Keychain (cached after first read).
 * Returns the value, or null if not found or not on macOS.
 */
export function readKeychainSecret(account: string): string | null {
  if (!isKeychainAvailable()) return null;
  if (_secretCache.has(account)) return _secretCache.get(account)!;
  try {
    const value = execSync(
      `security find-generic-password -s ${shellQuote(KEYCHAIN_SERVICE)} -a ${shellQuote(account)} -w`,
      { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    const result = value || null;
    _secretCache.set(account, result);
    return result;
  } catch {
    _secretCache.set(account, null);
    return null;
  }
}

/**
 * Write a secret to macOS Keychain.
 * Uses -U flag to update if already exists.
 */
export function writeKeychainSecret(
  account: string,
  password: string,
): boolean {
  if (!isKeychainAvailable()) return false;
  try {
    execSync(
      `security add-generic-password -s ${shellQuote(KEYCHAIN_SERVICE)} -a ${shellQuote(account)} -w ${shellQuote(password)} -U`,
      { stdio: 'ignore' },
    );
    _secretCache.set(account, password);
    return true;
  } catch (err) {
    logger.warn({ account, err }, 'Failed to write to Keychain');
    return false;
  }
}

/**
 * Delete a secret from macOS Keychain.
 */
export function deleteKeychainSecret(account: string): boolean {
  if (!isKeychainAvailable()) return false;
  try {
    execSync(
      `security delete-generic-password -s ${shellQuote(KEYCHAIN_SERVICE)} -a ${shellQuote(account)}`,
      { stdio: 'ignore' },
    );
    _secretCache.delete(account);
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if a secret exists in the Keychain.
 */
export function hasKeychainSecret(account: string): boolean {
  if (!isKeychainAvailable()) return false;
  try {
    execSync(
      `security find-generic-password -s ${shellQuote(KEYCHAIN_SERVICE)} -a ${shellQuote(account)}`,
      { stdio: 'ignore' },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Read multiple secrets from Keychain.
 * Only includes keys that were found.
 */
export function readKeychainSecrets(keys: string[]): Record<string, string> {
  if (!isKeychainAvailable()) return {};
  const result: Record<string, string> = {};
  for (const key of keys) {
    const value = readKeychainSecret(key);
    if (value) result[key] = value;
  }
  return result;
}

/** Shell-quote a string for use in execSync commands. */
function shellQuote(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}
