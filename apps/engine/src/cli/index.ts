#!/usr/bin/env node
/**
 * The velum CLI — Stage 1 surface: init, source registration, mechanical lint.
 */

import { readFileSync } from 'node:fs';

import { isSourceKind } from '@velum/core';
import { Command } from 'commander';

import { AUTH_TOKEN_FILENAME } from '../api/auth.js';
import { createPlannerFromEnv } from '../ingest/provider.js';
import { replayIngest } from '../ingest/replay.js';
import { initInstance, openInstance } from '../instance/instance.js';
import { captureJournal } from '../journal/capture.js';
import { formatFindings, lintInstance } from '../lint/lint.js';
import { startEngine } from '../runtime.js';
import { importDirectory, type SensitivityRule } from '../sources/import.js';
import { registerSource } from '../sources/registry.js';

const program = new Command();

program.name('velum').description('Velum engine CLI');

program
  .command('init')
  .description('initialize a new instance from a schema pack')
  .argument('<dir>', 'instance directory to create')
  .requiredOption('--pack <packDir>', 'schema pack directory (must contain pack.yaml)')
  .action(async (dir: string, options: { pack: string }) => {
    const instance = await initInstance({ dir, packDir: options.pack });
    try {
      console.log(
        `initialized instance at ${instance.dir} (pack ${instance.pack.name}@${instance.pack.version})`,
      );
    } finally {
      instance.close();
    }
  });

program
  .command('lint')
  .description('run mechanical lint over the wiki')
  .argument('<dir>', 'instance directory')
  .action((dir: string) => {
    const instance = openInstance(dir);
    try {
      const findings = lintInstance(instance);
      if (findings.length === 0) {
        console.log('lint clean');
        return;
      }
      console.error(formatFindings(findings));
      console.error(`${findings.length} lint finding(s)`);
      process.exitCode = 1;
    } finally {
      instance.close();
    }
  });

program
  .command('serve')
  .description('run the engine: localhost API, wiki watcher, and job runner')
  .argument('<dir>', 'instance directory')
  .option('--port <port>', 'port to bind on 127.0.0.1 (default: ephemeral)', (v) => Number(v))
  .action(async (dir: string, options: { port?: number }) => {
    const instance = openInstance(dir);
    const planner = createPlannerFromEnv();
    const engine = await startEngine(instance, {
      ...(options.port !== undefined ? { port: options.port } : {}),
      ...(planner !== undefined ? { planner } : {}),
    });
    console.log(`velum engine on http://127.0.0.1:${engine.server.port}`);
    console.log(`auth token: ${instance.dir}/${AUTH_TOKEN_FILENAME}`);
    if (planner === undefined) {
      console.log('no AI provider configured — ingest jobs will queue until one is');
    }
    const shutdown = () => {
      void engine.stop().then(() => {
        instance.close();
        process.exit(0);
      });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

program
  .command('journal')
  .description('capture a journal entry (registers the source and enqueues ingest)')
  .argument('<dir>', 'instance directory')
  .option('--file <path>', 'file containing the entry')
  .option('--text <text>', 'entry text')
  .option('--date <date>', 'entry date (YYYY-MM-DD, default today)')
  .action(async (dir: string, options: { file?: string; text?: string; date?: string }) => {
    const content =
      options.text ?? (options.file !== undefined ? readFileSync(options.file, 'utf8') : undefined);
    if (content === undefined) {
      throw new Error('provide --text or --file');
    }
    const instance = openInstance(dir);
    try {
      const captured = await captureJournal(instance, {
        content,
        ...(options.date !== undefined ? { date: options.date } : {}),
      });
      console.log(`captured ${captured.sourceRef} (ingest job ${captured.jobId})`);
    } finally {
      instance.close();
    }
  });

program
  .command('reingest')
  .description('clear the derived wiki and replay ingest over every registered source')
  .argument('<dir>', 'instance directory')
  .action(async (dir: string) => {
    const planner = createPlannerFromEnv();
    if (planner === undefined) {
      throw new Error('reingest needs an AI provider; unset VELUM_AI_DISABLED');
    }
    const instance = openInstance(dir);
    try {
      const result = await replayIngest(instance, planner);
      const applied = result.outcomes.filter((o) => o.outcome === 'auto_applied').length;
      const queued = result.outcomes.length - applied;
      console.log(`replayed ${result.outcomes.length} source(s): ${applied} applied, ${queued} queued for review`);
    } finally {
      instance.close();
    }
  });

program
  .command('import')
  .description('register a directory tree as imported sources and bootstrap ingest')
  .argument('<dir>', 'instance directory')
  .requiredOption('--from <path>', 'directory tree to import')
  .option('--namespace <name>', 'source ref namespace (default: imported)')
  .option(
    '--sensitivity <rule>',
    'path prefix to sensitivity class, e.g. "private/=private" (repeatable)',
    (value: string, previous: SensitivityRule[]) => {
      const split = value.lastIndexOf('=');
      if (split <= 0) {
        throw new Error(`--sensitivity expects "<path-prefix>=<class>", got: ${value}`);
      }
      return [
        ...previous,
        { pathPrefix: value.slice(0, split), sensitivity: value.slice(split + 1) },
      ];
    },
    [] as SensitivityRule[],
  )
  .action(
    async (
      dir: string,
      options: { from: string; namespace?: string; sensitivity: SensitivityRule[] },
    ) => {
      const instance = openInstance(dir);
      try {
        const result = await importDirectory(instance, options.from, {
          ...(options.namespace !== undefined ? { namespace: options.namespace } : {}),
          sensitivityRules: options.sensitivity,
        });
        console.log(
          `imported ${result.imported.length} file(s), skipped ${result.skipped.length} already registered`,
        );
      } finally {
        instance.close();
      }
    },
  );

const source = program.command('source').description('source registry operations');

source
  .command('register')
  .description('register an immutable source from a file')
  .argument('<dir>', 'instance directory')
  .requiredOption('--kind <kind>', 'source kind (journal | imported | conversation | connector)')
  .requiredOption('--ref <sourceRef>', 'source ref, e.g. journal/2026-08-01')
  .requiredOption('--file <path>', 'file whose content becomes the source')
  .action(
    async (dir: string, options: { kind: string; ref: string; file: string }) => {
      if (!isSourceKind(options.kind)) {
        throw new Error(`unknown source kind: ${options.kind}`);
      }
      const instance = openInstance(dir);
      try {
        const registered = await registerSource(instance, {
          kind: options.kind,
          sourceRef: options.ref,
          content: readFileSync(options.file, 'utf8'),
        });
        console.log(`registered ${registered.sourceRef} → ${registered.contentLocation}`);
      } finally {
        instance.close();
      }
    },
  );

program.parseAsync().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
