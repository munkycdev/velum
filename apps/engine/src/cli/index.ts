#!/usr/bin/env node
/**
 * The velum CLI — Stage 1 surface: init, source registration, mechanical lint.
 */

import { readFileSync } from 'node:fs';

import { isSourceKind } from '@velum/core';
import { Command } from 'commander';

import { initInstance, openInstance } from '../instance/instance.js';
import { formatFindings, lintInstance } from '../lint/lint.js';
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
