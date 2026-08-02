/**
 * The engine client. All state lives in the engine; this is a thin typed
 * wrapper over localhost HTTP + SSE (AGENTS.md rule 5 — the client renders).
 */

import type {
  CapturedJournal,
  ConversationDetail,
  ConversationSummary,
  Diagnostics,
  EngineEvent,
  Health,
  JournalEntry,
  SendMessageResult,
  PageDetail,
  PageRevision,
  PageSummary,
  ProposalDetail,
  ProposalSummary,
  ReviewDecision,
  SourceDetail,
} from './types.js';

export class EngineError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

export interface EngineClientOptions {
  baseUrl: string;
  authToken: string;
  fetchImpl?: typeof fetch;
}

export class EngineClient {
  private readonly baseUrl: string;
  private readonly authToken: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: EngineClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.authToken = options.authToken;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
        ...init.headers,
      },
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new EngineError(body.error ?? `request failed: ${response.status}`, response.status);
    }
    return (await response.json()) as T;
  }

  health(): Promise<Health> {
    return this.request<Health>('/health');
  }

  // ------------------------------------------------------------- journal

  captureJournal(content: string, date?: string): Promise<CapturedJournal> {
    return this.request<CapturedJournal>('/journal', {
      method: 'POST',
      body: JSON.stringify({ content, ...(date !== undefined ? { date } : {}) }),
    });
  }

  async listJournal(limit = 30): Promise<JournalEntry[]> {
    const body = await this.request<{ entries: JournalEntry[] }>(`/journal?limit=${limit}`);
    return body.entries;
  }

  // ------------------------------------------------------- conversations

  async listConversations(): Promise<ConversationSummary[]> {
    const body = await this.request<{ conversations: ConversationSummary[] }>('/conversations');
    return body.conversations;
  }

  createConversation(title?: string): Promise<ConversationSummary> {
    return this.request<ConversationSummary>('/conversations', {
      method: 'POST',
      body: JSON.stringify(title === undefined ? {} : { title }),
    });
  }

  readConversation(conversationId: string): Promise<ConversationDetail> {
    return this.request<ConversationDetail>(
      `/conversations/${encodeURIComponent(conversationId)}`,
    );
  }

  sendMessage(conversationId: string, content: string): Promise<SendMessageResult> {
    return this.request<SendMessageResult>(
      `/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: JSON.stringify({ content }) },
    );
  }

  // ---------------------------------------------------------------- wiki

  async listPages(): Promise<PageSummary[]> {
    const body = await this.request<{ pages: PageSummary[] }>('/wiki/pages');
    return body.pages;
  }

  readPage(path: string): Promise<PageDetail> {
    return this.request<PageDetail>(`/wiki/page?path=${encodeURIComponent(path)}`);
  }

  async pageHistory(path: string): Promise<PageRevision[]> {
    const body = await this.request<{ revisions: PageRevision[] }>(
      `/wiki/history?path=${encodeURIComponent(path)}`,
    );
    return body.revisions;
  }

  readSource(sourceRef: string): Promise<SourceDetail> {
    // The ref contains a slash by construction; keep it as a path segment.
    return this.request<SourceDetail>(`/sources/${sourceRef}`);
  }

  // -------------------------------------------------------------- review

  async listReview(): Promise<ProposalSummary[]> {
    const body = await this.request<{ proposals: ProposalSummary[] }>('/review');
    return body.proposals;
  }

  inspectProposal(id: string): Promise<ProposalDetail> {
    return this.request<ProposalDetail>(`/review/${id}`);
  }

  approveProposal(id: string): Promise<ReviewDecision> {
    return this.request<ReviewDecision>(`/review/${id}/approve`, { method: 'POST' });
  }

  rejectProposal(id: string): Promise<ReviewDecision> {
    return this.request<ReviewDecision>(`/review/${id}/reject`, { method: 'POST' });
  }

  // --------------------------------------------------------- diagnostics

  diagnostics(): Promise<Diagnostics> {
    return this.request<Diagnostics>('/diagnostics');
  }

  async eventsSince(after: number): Promise<EngineEvent[]> {
    const body = await this.request<{ events: EngineEvent[] }>(`/events?after=${after}`);
    return body.events;
  }

  /** SSE URL; EventSource cannot set headers, so the token rides the query. */
  eventStreamUrl(after?: number): string {
    const cursor = after === undefined ? '' : `&after=${after}`;
    return `${this.baseUrl}/events/stream?token=${encodeURIComponent(this.authToken)}${cursor}`;
  }
}
