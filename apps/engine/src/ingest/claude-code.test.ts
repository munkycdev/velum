import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { findClaudeCode } from './claude-code.js';

const temps: string[] = [];

function tempDirWith(...files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'velum-claude-'));
  temps.push(dir);
  for (const file of files) {
    const full = join(dir, file);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, '', { mode: 0o755 });
  }
  return dir;
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop()!, { recursive: true, force: true });
});

const EXE = process.platform === 'win32' ? 'claude.exe' : 'claude';

describe('finding Claude Code', () => {
  it('prefers an explicitly configured path', () => {
    const found = findClaudeCode({ VELUM_CLAUDE_PATH: '/opt/custom/claude', PATH: '' });
    expect(found).toEqual({ path: '/opt/custom/claude', source: 'configured' });
  });

  it('reports a configured path even when it does not exist, rather than silently falling back', () => {
    // Silently ignoring a stated path would hide a configuration mistake.
    const onPath = tempDirWith(EXE);
    const found = findClaudeCode({
      VELUM_CLAUDE_PATH: '/nowhere/claude',
      PATH: onPath,
    });
    expect(found?.source).toBe('configured');
    expect(found?.path).toBe('/nowhere/claude');
  });

  it('searches PATH when nothing is configured', () => {
    const dir = tempDirWith(EXE);
    const found = findClaudeCode({ PATH: `${tempDirWith()}${delimiter}${dir}` });
    expect(found?.source).toBe('path');
    expect(found?.path).toBe(join(dir, EXE));
  });

  it('falls back to well-known install locations for a thin GUI environment', () => {
    // A packaged app often inherits a PATH that a shell profile never touched.
    const home = tempDirWith(join('.claude', 'local', 'claude'));
    const found = findClaudeCode({ PATH: '', USERPROFILE: home, HOME: home });
    expect(found?.source).toBe('well-known');
  });

  it('returns undefined when Claude Code is not installed', () => {
    const empty = tempDirWith();
    expect(findClaudeCode({ PATH: empty, USERPROFILE: empty, HOME: empty })).toBeUndefined();
  });

  it('ignores an empty configured path rather than treating it as a location', () => {
    const empty = tempDirWith();
    expect(
      findClaudeCode({ VELUM_CLAUDE_PATH: '', PATH: empty, USERPROFILE: empty, HOME: empty }),
    ).toBeUndefined();
  });
});
