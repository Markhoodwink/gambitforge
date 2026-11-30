import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_CHANGELOG, APP_VERSION, APP_VERSION_SHORT } from './appChangelog';

describe('appChangelog version consistency', () => {
  it('matches package.json version 0.14.4', () => {
    const pkgPath = resolve(__dirname, '../../package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as { version: string };

    expect(pkg.version).toBe('0.14.4');
    expect(APP_VERSION).toBe('0.14.4');
    expect(APP_VERSION_SHORT).toBe('v0.14.4');
    expect(APP_CHANGELOG[0].version).toBe('0.14.4');
    expect(APP_CHANGELOG[0].highlights.length).toBeGreaterThanOrEqual(3);
  });
});
