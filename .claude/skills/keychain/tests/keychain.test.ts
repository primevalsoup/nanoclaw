import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const skillDir = path.join(__dirname, '..');

describe('keychain skill package', () => {
  it('has a valid manifest', () => {
    const manifestPath = path.join(skillDir, 'manifest.yaml');
    expect(fs.existsSync(manifestPath)).toBe(true);
    const content = fs.readFileSync(manifestPath, 'utf-8');
    expect(content).toContain('skill: keychain');
    expect(content).toContain('src/keychain.ts');
  });

  it('has the keychain module in add/', () => {
    const addFile = path.join(skillDir, 'add', 'src', 'keychain.ts');
    expect(fs.existsSync(addFile)).toBe(true);
    const content = fs.readFileSync(addFile, 'utf-8');
    expect(content).toContain('com.nanoclaw.secrets');
    expect(content).toContain('isKeychainAvailable');
    expect(content).toContain('readKeychainSecret');
    expect(content).toContain('writeKeychainSecret');
    expect(content).toContain('deleteKeychainSecret');
    expect(content).toContain('hasKeychainSecret');
    expect(content).toContain('readKeychainSecrets');
  });

  it('has modified env.ts with keychain integration', () => {
    const envFile = path.join(skillDir, 'modify', 'src', 'env.ts');
    expect(fs.existsSync(envFile)).toBe(true);
    const content = fs.readFileSync(envFile, 'utf-8');
    expect(content).toContain('readKeychainSecrets');
    expect(content).toContain('./keychain.js');
  });

  it('has modified environment.ts with keychain detection', () => {
    const envFile = path.join(skillDir, 'modify', 'setup', 'environment.ts');
    expect(fs.existsSync(envFile)).toBe(true);
    const content = fs.readFileSync(envFile, 'utf-8');
    expect(content).toContain('isKeychainAvailable');
    expect(content).toContain('KEYCHAIN_AVAILABLE');
    expect(content).toContain('HAS_KEYCHAIN_CREDENTIALS');
  });

  it('has modified verify.ts with keychain credential check', () => {
    const verifyFile = path.join(skillDir, 'modify', 'setup', 'verify.ts');
    expect(fs.existsSync(verifyFile)).toBe(true);
    const content = fs.readFileSync(verifyFile, 'utf-8');
    expect(content).toContain('hasKeychainSecret');
    expect(content).toContain('../src/keychain.js');
  });

  it('has intent files for all modified files', () => {
    const intents = [
      'modify/src/env.ts.intent.md',
      'modify/setup/environment.ts.intent.md',
      'modify/setup/verify.ts.intent.md',
    ];
    for (const intent of intents) {
      const intentPath = path.join(skillDir, intent);
      expect(fs.existsSync(intentPath), `Missing: ${intent}`).toBe(true);
    }
  });
});
