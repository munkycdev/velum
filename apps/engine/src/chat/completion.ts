/**
 * The completion seam — where direct (non-agentic) model calls happen.
 *
 * Chat responses and summaries use the provider SDK with explicit context
 * assembly: the caller controls exactly what the model sees, and model
 * identity plus token counts are captured with every response
 * (TechnicalDesign.md). This layer is stateless — it receives context and
 * returns a response; persistence is the caller's job.
 *
 * Tests fake this interface. No unit or integration test makes a network call.
 */

export interface CompletionMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  system: string;
  messages: CompletionMessage[];
  maxTokens: number;
  /** Lower for mechanical work (summaries), higher for partner reasoning. */
  effort?: 'low' | 'medium' | 'high';
}

export interface CompletionResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Set when the model declined; the caller surfaces it rather than retrying. */
  refusal?: { category: string | null; explanation: string | null };
}

export interface CompletionProvider {
  complete(request: CompletionRequest): Promise<CompletionResponse>;
}

export class CompletionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompletionError';
  }
}
