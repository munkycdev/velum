import { join } from 'node:path';

import { PackValidationError } from '@velum/core';
import { afterEach, describe, expect, it } from 'vitest';

import { SchemaPackLoadError, loadPackFromDir, loadSchemaPack } from '../../src/schema-pack/loader.js';
import { makeTempDir, writeFixturePack, writeFile, type TempDir } from '../helpers/fixtures.js';

let temp: TempDir | undefined;

afterEach(() => {
  temp?.cleanup();
  temp = undefined;
});

describe('loadPackFromDir', () => {
  it('loads and validates a well-formed pack', () => {
    temp = makeTempDir();
    const packDir = writeFixturePack(join(temp.path, 'pack'));
    const pack = loadPackFromDir(packDir);
    expect(pack.name).toBe('fixture-pack');
    expect(pack.pageTypes.map((p) => p.id)).toEqual(['problem', 'person', 'note', 'index']);
    expect(pack.taxonomies[0]?.ids).toContain('9.1');
  });

  it('fails loudly when the directory is missing', () => {
    expect(() => loadPackFromDir('Z:/does/not/exist')).toThrow(SchemaPackLoadError);
  });

  it('fails loudly when pack.yaml is missing', () => {
    temp = makeTempDir();
    expect(() => loadPackFromDir(temp.path)).toThrow(/pack\.yaml/);
  });

  it('fails loudly on YAML syntax errors', () => {
    temp = makeTempDir();
    writeFile(temp.path, 'pack.yaml', 'name: [unclosed');
    expect(() => loadPackFromDir(temp.path)).toThrow(/not valid YAML/);
  });

  it('surfaces manifest validation errors with their issues', () => {
    temp = makeTempDir();
    writeFile(temp.path, 'pack.yaml', 'name: broken\nversion: "1"\n');
    expect(() => loadPackFromDir(temp.path)).toThrow(PackValidationError);
    expect(() => loadPackFromDir(temp.path)).toThrow(/sensitivity/);
  });
});

describe('loadSchemaPack', () => {
  it('reads from the wiki root schema/ directory', () => {
    temp = makeTempDir();
    writeFixturePack(join(temp.path, 'schema'));
    expect(loadSchemaPack(temp.path).name).toBe('fixture-pack');
  });

  it('fails loudly on an uninitialized wiki root', () => {
    temp = makeTempDir();
    expect(() => loadSchemaPack(temp.path)).toThrow(SchemaPackLoadError);
  });
});
