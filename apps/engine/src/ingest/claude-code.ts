/**
 * Locating the Claude Code executable the Agent SDK drives.
 *
 * Velum does not ship it. The Agent SDK can bundle a ~250 MB platform binary,
 * which would be four fifths of the installed application and a second copy
 * of a tool most users of this system already have. Instead the executable is
 * part of the provider seam — configuration, like the provider itself — and
 * the engine points the SDK at the installed one.
 *
 * When it is absent nothing breaks: ingest jobs stay queued on the durable
 * queue and Settings says what to install. That is the same "no provider
 * configured" state the engine already handles, reached a different way.
 */

import { accessSync, constants, existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** Candidate binary names, in the order they are worth trying. */
const EXECUTABLE_NAMES =
  process.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude'];

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    // On Windows X_OK is not meaningful; existence is the real test.
    return process.platform === 'win32' && existsSync(path);
  }
}

/** Search PATH for the Claude Code executable. */
function searchPath(env: NodeJS.ProcessEnv): string | undefined {
  for (const dir of (env['PATH'] ?? '').split(delimiter).filter((part) => part.length > 0)) {
    for (const name of EXECUTABLE_NAMES) {
      const candidate = join(dir, name);
      if (existsSync(candidate) && isExecutable(candidate)) return candidate;
    }
  }
  return undefined;
}

/** Well-known install locations, for a GUI app that inherits a thin PATH. */
function wellKnownLocations(env: NodeJS.ProcessEnv): string[] {
  const home = env['USERPROFILE'] ?? env['HOME'];
  if (home === undefined) return [];
  const paths = [join(home, '.claude', 'local', 'claude'), join(home, '.local', 'bin', 'claude')];
  if (process.platform === 'win32') {
    const appData = env['LOCALAPPDATA'];
    if (appData !== undefined) {
      paths.push(join(appData, 'Programs', 'claude', 'claude.exe'));
    }
  } else {
    paths.push('/usr/local/bin/claude', '/opt/homebrew/bin/claude');
  }
  return paths;
}

export interface ClaudeCodeLocation {
  path: string;
  /** How it was found, for honest reporting in diagnostics. */
  source: 'configured' | 'path' | 'well-known';
}

/**
 * Find the Claude Code executable: explicit configuration first, then PATH,
 * then the usual install locations. Returns undefined when it is not
 * installed — a state the caller is expected to report, not to crash on.
 */
export function findClaudeCode(
  env: NodeJS.ProcessEnv = process.env,
): ClaudeCodeLocation | undefined {
  const configured = env['VELUM_CLAUDE_PATH'];
  if (configured !== undefined && configured.length > 0) {
    // A configured path that does not exist is a configuration error worth
    // surfacing, not something to silently fall back from.
    return { path: configured, source: 'configured' };
  }

  const onPath = searchPath(env);
  if (onPath !== undefined) return { path: onPath, source: 'path' };

  for (const candidate of wellKnownLocations(env)) {
    if (existsSync(candidate) && isExecutable(candidate)) {
      return { path: candidate, source: 'well-known' };
    }
  }
  return undefined;
}

/** What to tell the user when AI ingest has no runtime to drive. */
export const CLAUDE_CODE_MISSING_HELP =
  'AI ingest needs the Claude Code executable, which Velum does not bundle. ' +
  'Install it (https://claude.com/claude-code), or set VELUM_CLAUDE_PATH to an existing ' +
  'installation. Captured sources stay queued until then — nothing is lost.';
