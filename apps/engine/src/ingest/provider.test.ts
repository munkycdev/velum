import { afterEach, describe, expect, it } from 'vitest';

import {
  ProviderConfigError,
  aiRuntimeStatus,
  chooseChatBackend,
  createPlanner,
  readProviderConfig,
} from './provider.js';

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
    createPlanner({ provider: 'bedrock' }, {});
    expect(process.env['CLAUDE_CODE_USE_BEDROCK']).toBe('1');
  });
});

describe('chat backend selection', () => {
  it('prefers an API key when one is set', () => {
    expect(chooseChatBackend({ ANTHROPIC_API_KEY: 'sk-test', PATH: '' })).toBe('api');
  });

  it('falls back to an installed Claude Code, which carries its own credentials', () => {
    expect(chooseChatBackend({ VELUM_CLAUDE_PATH: '/opt/claude', PATH: '' })).toBe(
      'claude-code',
    );
  });

  it('is undefined when neither is available, so chat can say so up front', () => {
    expect(chooseChatBackend({ PATH: '', USERPROFILE: '', HOME: '' })).toBeUndefined();
  });

  it('respects an explicit choice', () => {
    expect(
      chooseChatBackend({ VELUM_CHAT_BACKEND: 'claude-code', ANTHROPIC_API_KEY: 'sk-test' }),
    ).toBe('claude-code');
  });

  it('fails loudly on an unknown backend', () => {
    expect(() => chooseChatBackend({ VELUM_CHAT_BACKEND: 'ollama' })).toThrow(
      ProviderConfigError,
    );
  });

  it('honors the AI-disabled switch', () => {
    expect(
      chooseChatBackend({ VELUM_AI_DISABLED: '1', ANTHROPIC_API_KEY: 'sk-test' }),
    ).toBeUndefined();
  });
});

describe('AI runtime status', () => {
  it('reports not-ready when Claude Code is absent, without pretending otherwise', () => {
    const status = aiRuntimeStatus({ PATH: '', USERPROFILE: '', HOME: '' });
    expect(status.provider).toBe('anthropic');
    expect(status.claudeCode).toBeNull();
    expect(status.ready).toBe(false);
  });

  it('reports ready with the located runtime when it is configured', () => {
    const status = aiRuntimeStatus({ VELUM_CLAUDE_PATH: '/opt/claude', PATH: '' });
    expect(status.ready).toBe(true);
    expect(status.claudeCode).toEqual({ path: '/opt/claude', source: 'configured' });
  });

  it('reports nothing configured when AI is deliberately disabled', () => {
    const status = aiRuntimeStatus({ VELUM_AI_DISABLED: '1' });
    expect(status).toEqual({ provider: null, model: null, claudeCode: null, ready: false });
  });
});
