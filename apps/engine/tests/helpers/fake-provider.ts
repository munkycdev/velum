/** The completion seam faked — no test makes a network call (TESTING.md). */

import type {
  CompletionProvider,
  CompletionRequest,
  CompletionResponse,
} from '../../src/chat/completion.js';

export class FakeProvider implements CompletionProvider {
  readonly requests: CompletionRequest[] = [];

  constructor(
    private readonly reply: (request: CompletionRequest) => Partial<CompletionResponse> | string,
  ) {}

  complete(request: CompletionRequest): Promise<CompletionResponse> {
    this.requests.push(request);
    const result = this.reply(request);
    const partial = typeof result === 'string' ? { text: result } : result;
    return Promise.resolve({
      text: '',
      model: 'fake-model',
      inputTokens: 100,
      outputTokens: 20,
      ...partial,
    });
  }

  /** The grounding block handed to the model on the last call. */
  get lastGrounding(): string {
    return this.requests.at(-1)?.messages[0]?.content ?? '';
  }
}
