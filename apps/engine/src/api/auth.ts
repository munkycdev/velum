/**
 * The per-install auth token guarding the localhost API (TechnicalDesign.md
 * security posture). It is a local trust boundary between processes on the
 * user's machine — not an external secret, so it lives beside the instance
 * config, outside the git repo.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

export const AUTH_TOKEN_FILENAME = 'auth-token';

export function loadOrCreateAuthToken(instanceDir: string): string {
  const path = join(instanceDir, AUTH_TOKEN_FILENAME);
  if (existsSync(path)) {
    const token = readFileSync(path, 'utf8').trim();
    if (token.length > 0) return token;
  }
  const token = randomBytes(32).toString('hex');
  writeFileSync(path, `${token}\n`, 'utf8');
  return token;
}
