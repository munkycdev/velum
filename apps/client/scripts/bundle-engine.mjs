/**
 * Stage the engine into the Tauri bundle.
 *
 * The engine ships inside the client bundle as a self-contained artifact
 * (TechnicalDesign.md, Packaging) and the installer registers it as a
 * user-level background service. The Rust shell looks for
 * `engine/cli/index.js` next to the executable.
 *
 * "Self-contained" means the runtime dependencies too — including
 * better-sqlite3's native binding — so this installs the engine's production
 * dependencies into the staged tree with npm. pnpm's store is a symlink farm
 * that does not survive being copied into an installer payload; a plain npm
 * install produces the flat, copyable tree a bundle needs.
 *
 * Run after `pnpm --filter @velum/engine build`, before `tauri build`.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDir = dirname(dirname(fileURLToPath(import.meta.url)));
const engineDir = join(clientDir, '..', 'engine');
const target = join(clientDir, 'src-tauri', 'engine');

const dist = join(engineDir, 'dist');
if (!existsSync(dist)) {
  console.error('engine is not built: run `pnpm --filter @velum/engine build` first');
  process.exit(1);
}

const enginePackage = JSON.parse(readFileSync(join(engineDir, 'package.json'), 'utf8'));

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// The compiled engine plus the migrations it applies at startup.
cpSync(dist, target, { recursive: true });
cpSync(join(engineDir, 'migrations'), join(target, 'migrations'), { recursive: true });

// @velum/core is a workspace package: vendor its build rather than asking npm
// to resolve a workspace protocol it cannot see.
const coreDist = join(clientDir, '..', '..', 'packages', 'core', 'dist');
if (!existsSync(coreDist)) {
  console.error('@velum/core is not built: run `pnpm build` first');
  process.exit(1);
}
const vendoredCore = join(target, 'vendor', 'core');
cpSync(coreDist, join(vendoredCore, 'dist'), { recursive: true });
writeFileSync(
  join(vendoredCore, 'package.json'),
  `${JSON.stringify(
    {
      name: '@velum/core',
      version: '0.1.0',
      type: 'module',
      main: './dist/index.js',
      types: './dist/index.d.ts',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
      dependencies: { zod: enginePackage.dependencies.zod },
    },
    null,
    2,
  )}\n`,
);

const dependencies = {
  ...enginePackage.dependencies,
  '@velum/core': 'file:./vendor/core',
};

// The engine resolves its migrations by walking up to the package root, so the
// staged tree needs a package.json carrying the same name.
writeFileSync(
  join(target, 'package.json'),
  `${JSON.stringify(
    { name: '@velum/engine', version: enginePackage.version, private: true, type: 'module', dependencies },
    null,
    2,
  )}\n`,
);

console.log('installing engine production dependencies…');
execFileSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'],
  // Node refuses to spawn .cmd files without a shell (CVE-2024-27980); the
  // arguments here are ours, not user input.
  { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' },
);

console.log(`staged engine → ${target}`);
