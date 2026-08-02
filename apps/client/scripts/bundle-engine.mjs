/**
 * Package the engine for shipping inside the Tauri bundle.
 *
 * Three problems this solves, all of which were real (see docs/backlog.md):
 *
 * 1. The engine must not need Node on the user's machine. A private copy of
 *    the Node runtime ships beside the bundle, so the shell spawns something
 *    it owns rather than whatever `node` happens to be on PATH.
 *
 *    Node's Single Executable Application would fold the two into one file,
 *    but inside a SEA `require()` resolves built-in modules only — it cannot
 *    load better-sqlite3's native binding, which the engine needs. Two files
 *    that work beat one file that doesn't.
 * 2. The payload must not be the whole dependency tree. esbuild collapses
 *    every pure-JS dependency into one file, and only the single native
 *    binding the target platform needs ships alongside it.
 * 3. A bundled engine cannot resolve files by walking its own package
 *    directory, so the paths it used to discover (migrations, the SQLite
 *    binding) are stated explicitly at launch.
 *
 * The Claude Agent SDK's JavaScript ships; the ~250 MB Claude Code binary it
 * can bundle does not. That executable is part of the provider seam — the
 * engine drives the user's own installation (see src/ingest/claude-code.ts).
 * Shipping it would make four fifths of the application a second copy of a
 * tool most users of this system already have, and would hard-code one
 * provider into a seam that is meant to be configuration.
 *
 * Run after `pnpm build`, before `tauri build`.
 */

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDir = dirname(dirname(fileURLToPath(import.meta.url)));
const engineDir = join(clientDir, '..', 'engine');
const target = join(clientDir, 'src-tauri', 'engine');
const work = join(engineDir, '.package');

const require = createRequire(import.meta.url);
/** Build tooling lives in the engine package, not here. */
const fromEngine = (specifier) => require.resolve(specifier, { paths: [engineDir] });
const run = (file, args, options = {}) =>
  execFileSync(file, args, {
    stdio: 'inherit',
    // Node refuses to spawn .cmd without a shell (CVE-2024-27980); every
    // argument here is ours, never user input.
    shell: process.platform === 'win32' && file.endsWith('.cmd'),
    ...options,
  });

if (!existsSync(join(engineDir, 'dist'))) {
  console.error('engine is not built: run `pnpm build` first');
  process.exit(1);
}

rmSync(work, { recursive: true, force: true });
rmSync(target, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(target, { recursive: true });

// ---------------------------------------------------------------- 1. bundle

console.log('bundling engine…');
const bundlePath = join(work, 'engine.cjs');
run(process.execPath, [
  fromEngine('esbuild/bin/esbuild'),
  join(engineDir, 'dist', 'cli', 'index.js'),
  '--bundle',
  `--outfile=${bundlePath}`,
  '--platform=node',
  // SEA runs a CommonJS script.
  '--format=cjs',
  '--target=node22',
  // better-sqlite3's JavaScript bundles fine; only its .node binary cannot,
  // and that is loaded from disk by absolute path (VELUM_SQLITE_BINDING).
  '--external:*.node',
  '--external:bindings',
  '--external:prebuild-install',
  // Optional and large: loaded lazily, shipped separately when present.
  '--external:@anthropic-ai/claude-agent-sdk',
  '--log-level=warning',
]);

// ------------------------------------------------- 2. native binding + data

/** The package root for a dependency, found by walking up from its entry. */
const packageRoot = (specifier) => {
  let dir = dirname(fromEngine(specifier));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`could not locate the ${specifier} package root`);
    dir = parent;
  }
  return dir;
};

// better-sqlite3's exports map hides the binding, so find it by path. A
// source build puts it under build/Release; an installed prebuild unpacks to
// the same place, but check both rather than assume.
const sqliteRoot = packageRoot('better-sqlite3');
const bindingCandidates = [
  join(sqliteRoot, 'build', 'Release', 'better_sqlite3.node'),
  join(sqliteRoot, 'prebuilds', `${process.platform}-${process.arch}.node`),
  join(sqliteRoot, 'prebuilds', `${process.platform}-${process.arch}`, 'better_sqlite3.node'),
];
const sqliteBinding = bindingCandidates.find((candidate) => existsSync(candidate));
if (sqliteBinding === undefined) {
  console.error(`could not find better-sqlite3's native binding under ${sqliteRoot}`);
  process.exit(1);
}
copyFileSync(sqliteBinding, join(target, 'better_sqlite3.node'));

cpSync(join(engineDir, 'migrations'), join(target, 'migrations'), { recursive: true });

// ------------------------------------------------------- 3. private runtime

// A copy of the Node runtime the shell owns, so nothing depends on what is
// on the user's PATH. Its signature stays intact because nothing is injected.
const runtimeName = process.platform === 'win32' ? 'velum-engine.exe' : 'velum-engine';
copyFileSync(process.execPath, join(target, runtimeName));
copyFileSync(bundlePath, join(target, 'engine.cjs'));

// ------------------------------------------------- 4. optional Agent SDK

const agentSdkDir = join(target, 'agent-sdk');
try {
  const sdkEntry = fromEngine('@anthropic-ai/claude-agent-sdk');
  let sdkRoot = dirname(sdkEntry);
  while (!existsSync(join(sdkRoot, 'package.json'))) sdkRoot = dirname(sdkRoot);
  mkdirSync(agentSdkDir, { recursive: true });
  cpSync(sdkRoot, join(agentSdkDir, 'node_modules', '@anthropic-ai', 'claude-agent-sdk'), {
    recursive: true,
    dereference: true,
    // Never copy a bundled platform binary: the engine drives the user's own
    // Claude Code installation, and these packages are ~250 MB each.
    filter: (source) => !/claude-agent-sdk-(win32|darwin|linux)-/.test(source),
  });
  console.log('  included the Claude Agent SDK (drives an installed Claude Code)');
} catch {
  console.log('  Claude Agent SDK not found — AI ingest will queue until one is available');
}

rmSync(work, { recursive: true, force: true });

const size = (dir) =>
  execFileSync(process.execPath, [
    '-e',
    `const {readdirSync,statSync}=require('fs');const {join}=require('path');
     const walk=d=>readdirSync(d,{withFileTypes:true}).reduce((n,e)=>n+(e.isDirectory()?walk(join(d,e.name)):statSync(join(d,e.name)).size),0);
     process.stdout.write(String(walk(${JSON.stringify(dir)})))`,
  ]).toString();

console.log(`staged engine → ${target} (${(Number(size(target)) / 1024 / 1024).toFixed(1)} MB)`);
