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

export function createPlanner(config: ProviderConfig): IngestPlanner {
  if (config.provider === 'bedrock') {
    process.env['CLAUDE_CODE_USE_BEDROCK'] = '1';
  }
  return new AgentIngestPlanner({
    provider: config.provider,
    ...(config.model !== undefined ? { model: config.model } : {}),
  });
}

/** Convenience for the CLI: undefined when AI is deliberately disabled. */
export function createPlannerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): IngestPlanner | undefined {
  const config = readProviderConfig(env);
  return config === undefined ? undefined : createPlanner(config);
}
