/**
 * The AI provider seam is configuration, not code (TechnicalDesign.md
 * instance model). A personal instance runs Anthropic direct; a work instance
 * points at an employer-sanctioned provider. No provider-specific behavior
 * lives above this seam — the rest of the engine only sees IngestPlanner.
 *
 * Credentials are never read or stored here: the Agent SDK resolves them from
 * the environment or the OS credential store (AGENTS.md rule 6).
 */

import { AgentIngestPlanner } from './agent-planner.js';
import { findClaudeCode, type ClaudeCodeLocation } from './claude-code.js';
import type { IngestPlanner } from './planner.js';

export const PROVIDERS = ['anthropic', 'bedrock'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export interface ProviderConfig {
  provider: ProviderId;
  model?: string;
}

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

/**
 * Read the provider seam from the environment:
 *   VELUM_AI_PROVIDER  anthropic | bedrock   (default: anthropic)
 *   VELUM_AI_MODEL     optional model override
 *   VELUM_AI_DISABLED  set to any value to run with no planner at all
 *
 * Bedrock is selected by the Agent SDK's own CLAUDE_CODE_USE_BEDROCK flag; we
 * set it here so the choice lives in one place.
 */
export function readProviderConfig(
  env: NodeJS.ProcessEnv = process.env,
): ProviderConfig | undefined {
  if (env['VELUM_AI_DISABLED'] !== undefined) return undefined;
  const provider = (env['VELUM_AI_PROVIDER'] ?? 'anthropic') as ProviderId;
  if (!(PROVIDERS as readonly string[]).includes(provider)) {
    throw new ProviderConfigError(
      `unknown AI provider ${JSON.stringify(provider)}: expected ${PROVIDERS.join(' or ')}`,
    );
  }
  const model = env['VELUM_AI_MODEL'];
  return { provider, ...(model !== undefined ? { model } : {}) };
}

export function createPlanner(
  config: ProviderConfig,
  env: NodeJS.ProcessEnv = process.env,
): IngestPlanner {
  if (config.provider === 'bedrock') {
    process.env['CLAUDE_CODE_USE_BEDROCK'] = '1';
  }
  const claudeCode = findClaudeCode(env);
  return new AgentIngestPlanner({
    provider: config.provider,
    ...(config.model !== undefined ? { model: config.model } : {}),
    ...(claudeCode !== undefined ? { claudeCodePath: claudeCode.path } : {}),
  });
}

export const CHAT_BACKENDS = ['api', 'claude-code'] as const;
export type ChatBackend = (typeof CHAT_BACKENDS)[number];

/**
 * Which backend answers chat and writes summaries.
 *
 * `VELUM_CHAT_BACKEND` decides explicitly. Otherwise: an API key means the
 * Anthropic SDK directly; failing that, an installed Claude Code, which
 * carries its own credentials. Undefined means chat cannot run and should
 * say so rather than failing at the first message.
 */
export function chooseChatBackend(
  env: NodeJS.ProcessEnv = process.env,
): ChatBackend | undefined {
  if (env['VELUM_AI_DISABLED'] !== undefined) return undefined;

  const configured = env['VELUM_CHAT_BACKEND'];
  if (configured !== undefined && configured.length > 0) {
    if (!(CHAT_BACKENDS as readonly string[]).includes(configured)) {
      throw new ProviderConfigError(
        `unknown chat backend ${JSON.stringify(configured)}: expected ${CHAT_BACKENDS.join(' or ')}`,
      );
    }
    return configured as ChatBackend;
  }

  if (env['ANTHROPIC_API_KEY'] !== undefined && env['ANTHROPIC_API_KEY'].length > 0) {
    return 'api';
  }
  return findClaudeCode(env) === undefined ? undefined : 'claude-code';
}

export interface AiRuntimeStatus {
  provider: ProviderId | null;
  model: string | null;
  /** Where the Claude Code executable was found, if at all. */
  claudeCode: ClaudeCodeLocation | null;
  /** True when ingest can actually run right now. */
  ready: boolean;
}

/**
 * What the engine can honestly say about AI ingest, for diagnostics. A
 * missing executable is reported, never guessed around: sources stay queued
 * and the user is told what to install.
 */
export function aiRuntimeStatus(env: NodeJS.ProcessEnv = process.env): AiRuntimeStatus {
  let config: ProviderConfig | undefined;
  try {
    config = readProviderConfig(env);
  } catch {
    // A misconfigured provider is itself diagnostic information.
    config = undefined;
  }
  if (config === undefined) {
    return { provider: null, model: null, claudeCode: null, ready: false };
  }
  const claudeCode = findClaudeCode(env) ?? null;
  return {
    provider: config.provider,
    model: config.model ?? null,
    claudeCode,
    ready: claudeCode !== null,
  };
}

/** Convenience for the CLI: undefined when AI is deliberately disabled. */
export function createPlannerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): IngestPlanner | undefined {
  const config = readProviderConfig(env);
  return config === undefined ? undefined : createPlanner(config);
}
