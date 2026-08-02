/**
 * The real completion provider, on the Anthropic SDK.
 *
 * Loaded lazily like the Agent SDK, so an engine with no AI configured never
 * pulls it in. The provider seam above this is configuration (Anthropic
 * direct, or an employer-sanctioned backend); no provider-specific behavior
 * lives above it.
 */

import {
  CompletionError,
  type CompletionProvider,
  type CompletionRequest,
  type CompletionResponse,
} from './completion.js';

/** Strong model for partner conversation and ingest judgment (AIDesign.md). */
export const DEFAULT_CHAT_MODEL = 'claude-opus-5';

type AnthropicModule = typeof import('@anthropic-ai/sdk');

let cached: Promise<AnthropicModule> | undefined;

function loadSdk(): Promise<AnthropicModule> {
  cached ??= import('@anthropic-ai/sdk').catch((cause: unknown) => {
    cached = undefined;
    throw new CompletionError(
      `the Anthropic SDK is not available in this installation: ${(cause as Error).message}`,
    );
  });
  return cached;
}

export interface AnthropicProviderOptions {
  model?: string;
  /** Omitted, the SDK resolves credentials from the environment. */
  apiKey?: string;
}

export class AnthropicCompletionProvider implements CompletionProvider {
  constructor(private readonly options: AnthropicProviderOptions = {}) {}

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const sdk = await loadSdk();
    const client = new sdk.default(
      this.options.apiKey === undefined ? {} : { apiKey: this.options.apiKey },
    );
    const model = this.options.model ?? DEFAULT_CHAT_MODEL;

    // Streaming: partner turns can be long, and a non-streaming request at
    // this max_tokens risks an HTTP timeout.
    const stream = client.messages.stream({
      model,
      max_tokens: 8192,
      // Adaptive thinking: the partner decides how much reasoning a question
      // deserves rather than us guessing per request.
      thinking: { type: 'adaptive' },
      output_config: { effort: request.effort ?? 'high' },
      // The system prompt is stable across a conversation and sits ahead of
      // everything volatile, so it stays cacheable.
      system: [
        { type: 'text', text: request.system, cache_control: { type: 'ephemeral' } },
      ],
      messages: request.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    });

    const message = await stream.finalMessage();

    // Safety classifiers can decline; that is a content outcome, not an error,
    // and it must be surfaced rather than retried into a fabrication.
    if (message.stop_reason === 'refusal') {
      return {
        text: '',
        model: message.model,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        refusal: {
          category: message.stop_details?.category ?? null,
          explanation: message.stop_details?.explanation ?? null,
        },
      };
    }

    const text = message.content
      .filter((block): block is Extract<typeof block, { type: 'text' }> => block.type === 'text')
      .map((block) => block.text)
      .join('');

    return {
      text,
      model: message.model,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    };
  }
}
