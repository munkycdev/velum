/**
 * Stage the engine into the Tauri bundle.
 *
 * The engine ships inside the client bundle as a self-contained artifact
 * (TechnicalDesign.md, Packaging) and the installer registers it as a
 * user-level background service. The Rust shell looks for
 * `engine/cli/index.js` next to the executable.
 *
 * Run after `pnpm --filter @velum/engine build`, before `tauri build`.
 */

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// The compiled engine plus the migrations it applies at startup.
cpSync(dist, target, { recursive: true });
cpSync(join(engineDir, 'migrations'), join(target, 'migrations'), { recursive: true });

// The engine resolves its migrations by walking up to the package root, so the
// staged tree needs a package.json carrying the same name.
writeFileSync(
  join(target, 'package.json'),
  `${JSON.stringify({ name: '@velum/engine', version: '0.1.0', private: true, type: 'module' }, null, 2)}\n`,
);

console.log(`staged engine → ${target}`);
console.log(
  'note: production dependencies (including the better-sqlite3 native binding) must be installed into this tree before bundling — see docs/backlog.md',
);
