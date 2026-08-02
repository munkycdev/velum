import { afterEach, describe, expect, it } from 'vitest';

import { ProviderConfigError, createPlanner, readProviderConfig } from './provider.js';

const savedBedrockFlag = process.env['CLAUDE_CODE_USE_BEDROCK'];

afterEach(() => {
  if (savedBedrockFlag === undefined) delete process.env['CLAUDE_CODE_USE_BEDROCK'];
  else process.env['CLAUDE_CODE_USE_BEDROCK'] = savedBedrockFlag;
});

describe('provider seam', () => {
  it('defaults to Anthropic direct', () => {
    expect(readProviderConfig({})).toEqual({ provider: 'anthropic' });
  });

  it('reads the provider and model from the environment', () => {
    expect(
      readProviderConfig({ VELUM_AI_PROVIDER: 'bedrock', VELUM_AI_MODEL: 'some-model' }),
    ).toEqual({ provider: 'bedrock', model: 'some-model' });
  });

  it('fails loudly on an unknown provider', () => {
    expect(() => readProviderConfig({ VELUM_AI_PROVIDER: 'openai' })).toThrow(
      ProviderConfigError,
    );
  });

  it('supports running with AI deliberately disabled', () => {
    expect(readProviderConfig({ VELUM_AI_DISABLED: '1' })).toBeUndefined();
  });

  it('selects the Bedrock backend through the SDK flag, not through engine code', () => {
    delete process.env['CLAUDE_CODE_USE_BEDROCK'];
    createPlanner({ provider: 'bedrock' });
    expect(process.env['CLAUDE_CODE_USE_BEDROCK']).toBe('1');
  });
});
