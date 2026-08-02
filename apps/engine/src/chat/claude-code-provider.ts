/**
 * A completion provider that drives the user's installed Claude Code.
 *
 * The provider seam is configuration, not code, and this is its second
 * backend: instead of an API key, it uses the Claude Code executable the
 * engine already locates for ingest (see claude-code.ts), which carries its
 * own credentials. That means chat works on a machine with Claude Code
 * installed and no separate API key to manage.
 *
 * It is a completion, not an agent loop: no tools, one turn. Velum assembles
 * the context itself and hands the model exactly what it should see — the
 * whole point of the direct-completion path.
 */

import { findClaudeCode } from '../ingest/claude-code.js';
import {
  CompletionError,
  type CompletionProvider,
  type CompletionRequest,
  type CompletionResponse,
} from './completion.js';

type QueryFn = typeof import('@anthropic-ai/claude-agent-sdk').query;

let cachedQuery: Promise<QueryFn> | undefined;

function loadQuery(): Promise<QueryFn> {
  cachedQuery ??= import('@anthropic-ai/claude-agent-sdk')
    .then((module) => module.query)
    .catch((cause: unknown) => {
      cachedQuery = undefined;
      throw new CompletionError(
        `the Claude Agent SDK is not available: ${(cause as Error).message}`,
      );
    });
  return cachedQuery;
}

export interface ClaudeCodeProviderOptions {
  model?: string;
  /** Overrides discovery; otherwise the usual locations are searched. */
  executablePath?: string;
}

export class ClaudeCodeCompletionProvider implements CompletionProvider {
  constructor(private readonly options: ClaudeCodeProviderOptions = {}) {}

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const executable =
      this.options.executablePath ?? findClaudeCode()?.path;
    if (executable === undefined) {
      throw new CompletionError(
        'Claude Code is not installed; set VELUM_CLAUDE_PATH or configure an API key',
      );
    }

    // The conversation is flattened into one prompt: this backend answers a
    // single turn, and Velum already decided exactly what the model sees.
    const prompt = request.messages
      .map((message) =>
        message.role === 'user' ? message.content : `[previously you said]\n${message.content}`,
      )
      .join('\n\n');

    const query = await loadQuery();
    const result = query({
      prompt,
      options: {
        // Replace Claude Code's own system prompt: this is Velum's partner,
        // not a coding agent.
        systemPrompt: request.system,
        allowedTools: [],
        maxTurns: 1,
        pathToClaudeCodeExecutable: executable,
        ...(this.options.model !== undefined ? { model: this.options.model } : {}),
      },
    });

    let text = '';
    let model = this.options.model ?? 'claude-code';
    let inputTokens = 0;
    let outputTokens = 0;

    for await (const message of result) {
      if (message.type === 'assistant') {
        for (const block of message.message.content) {
          if (block.type === 'text') text += block.text;
        }
        model = message.message.model;
      }
      if (message.type === 'result') {
        if (message.subtype !== 'success') {
          throw new CompletionError(`the completion failed: ${message.subtype}`);
        }
        if (typeof message.result === 'string' && message.result.length > text.length) {
          text = message.result;
        }
        inputTokens = message.usage.input_tokens ?? 0;
        outputTokens = message.usage.output_tokens ?? 0;
      }
    }

    return { text: text.trim(), model, inputTokens, outputTokens };
  }
}
