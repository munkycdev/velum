/** Shapes served by the engine API. Mirrors apps/engine's response types. */

export interface Health {
  ok: boolean;
  pack: { name: string; version: string };
}

export interface CapturedJournal {
  sourceId: string;
  sourceRef: string;
  jobId: string;
}

export interface JournalEntry {
  sourceId: string;
  sourceRef: string;
  capturedAt: string;
  content: string;
}

export interface PageSummary {
  path: string;
  name: string;
  title: string;
  type: string | null;
  sensitivity: string | null;
  section: string | null;
}

export interface ResolvedCitation {
  raw: string;
  line: number;
  sourceRef: string;
  fragment: string | null;
  receipt: string | null;
  sourceId: string | null;
  sourceKind: string | null;
  capturedAt: string | null;
}

export interface PageLink {
  target: string;
  line: number;
  path: string | null;
}

export interface PageDetail extends PageSummary {
  raw: string;
  citations: ResolvedCitation[];
  outboundLinks: PageLink[];
  inboundLinks: Array<{ path: string; title: string }>;
}

export interface PageRevision {
  hash: string;
  date: string;
  message: string;
  author: string;
}

export interface SourceDetail {
  sourceId: string;
  sourceRef: string;
  kind: string;
  acquisitionKind: string;
  capturedAt: string;
  sensitivity: string | null;
  externalReference: string | null;
  content: string;
  citedBy: Array<{ path: string; title: string }>;
}

export interface ProposalSummary {
  proposalId: string;
  sourceRef: string;
  status: string;
  confidence: number;
  rationale: string;
  pages: string[];
  createdAt: string;
}

export interface LintFinding {
  rule: string;
  path?: string;
  line?: number;
  message: string;
}

export interface ProposalDetail extends ProposalSummary {
  diffs: Array<{ pagePath: string; before: string | null; after: string }>;
  lintFindings: LintFinding[] | null;
}

export type ReviewDecision =
  | { decision: 'approved'; commit: string }
  | { decision: 'apply_failed'; findings: LintFinding[]; reason: string }
  | { decision: 'rejected' };

export interface Diagnostics {
  instance: {
    dir: string;
    wikiRoot: string;
    pack: { name: string; version: string };
    user: { name: string; email: string } | null;
  };
  provider: {
    provider: string;
    model: string | null;
    ready: boolean;
    claudeCodePath: string | null;
    claudeCodeSource: string | null;
    help: string | null;
  } | null;
  counts: {
    sources: number;
    pages: number;
    pendingProposals: number;
    jobsPending: number;
    jobsFailed: number;
  };
  lint: {
    clean: boolean;
    findings: LintFinding[];
    byRule: Array<{ rule: string; count: number }>;
  };
  recentJobs: Array<{
    jobId: string;
    type: string;
    status: string;
    retryCount: number;
    lastError: string | null;
    createdAt: string;
    completedAt: string | null;
  }>;
}

export interface ConversationSummary {
  conversationId: string;
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
  promotedSourceId: string | null;
  promotedAt: string | null;
}

export interface ChatMessage {
  messageId: string;
  conversationId: string;
  sequence: number;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** JSON array of wiki page paths this reply was grounded in. */
  groundedIn: string | null;
  createdAt: string;
}

export interface ConversationDetail {
  conversation: ConversationSummary;
  messages: ChatMessage[];
  summary: { summaryId: string; version: number; content: string; model: string } | null;
}

export interface SendMessageResult {
  userMessage: ChatMessage;
  reply: ChatMessage;
  groundedIn: string[];
  refusal: { category: string | null; explanation: string | null } | null;
}

export interface EngineEvent {
  seq: number;
  eventId: string;
  kind: string;
  subjectId: string | null;
  payload: unknown;
  occurredAt: string;
}
