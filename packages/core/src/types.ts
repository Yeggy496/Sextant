// Core domain types for Sextant — N-Agent Multi-Round Cooperative & Deliberative Platform

export type ProviderProtocol = 'openai-compatible' | 'gemini-native' | 'anthropic-native';

export type ProviderPresetId =
  | 'openai'
  | 'gemini'
  | 'zhipu'
  | 'deepseek'
  | 'claude'
  | 'openrouter'
  | 'ollama'
  | 'custom';

export interface ProviderAccount {
  id: string;
  name: string;
  presetId: ProviderPresetId;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  availableModels: string[];
  supportsNativeSearch: boolean;
  enabled: boolean;
  /** Optional guidance note shown in Providers UI (e.g. relay group name to create key under) */
  groupHint?: string;
}

export interface AgentMember {
  id: string;
  name: string;
  providerId: string;
  model: string;
  color: string;
  roleTitle: string;
  systemPersona: string;
  temperature: number;
  maxOutputTokens: number;
  enableWebSearch: boolean;
  isAutoDefault?: boolean;
}

export type PlaybookTopology = 'parallel_broadcast' | 'sequential_roundtable';

export interface PlaybookPrompts {
  systemBase: string;
  round1: string;
  round1FollowUp: string;
  middleRound: string;
  finalRound: string;
  judgeSystem: string;
  judgeUser: string;
}

export interface Playbook {
  id: string;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  topology: PlaybookTopology;
  defaultRounds: number;
  maxCharsPerTurn: number;
  hardMaxOutputTokens: number;
  compressThresholdChars: number;
  anonymizeJudge: boolean;
  participantPrefix: string;
  participantPrefixEn: string;
  judgeTitle: string;
  judgeTitleEn: string;
  builtIn?: boolean;
  prompts: PlaybookPrompts;
}

export interface SearchConfig {
  mode: 'native_only' | 'dual_track';
  fallbackEngine: 'tavily' | 'duckduckgo' | 'none';
  tavilyApiKey: string;
  maxResults: number;
}

export interface AttachmentItem {
  id: string;
  name: string;
  kind: 'image' | 'text';
  mimeType: string;
  size: number;
  dataUrl?: string;
  textContent?: string;
}

export interface Citation {
  title: string;
  url: string;
  snippet?: string;
  source?: 'native' | 'tavily' | 'duckduckgo';
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export type TurnStatus = 'pending' | 'searching' | 'streaming' | 'done' | 'error' | 'aborted';

export interface TurnRecord {
  agentId: string;
  agentName: string;
  agentColor: string;
  roleTitle: string;
  model: string;
  providerName: string;
  status: TurnStatus;
  reasoning: string;
  content: string;
  citations: Citation[];
  gaps: string[];
  usage: TokenUsage;
  latencyMs: number;
  error?: string;
}

export interface RoundRecord {
  round: number;
  label: string;
  compressedSummary?: string;
  turns: Record<string, TurnRecord>;
}

export interface VerdictRecord {
  judgeAgentId: string;
  judgeName: string;
  model: string;
  providerName: string;
  anonymize: boolean;
  /** Maps anonymous letter (e.g. "A", "B", "C") -> AgentMember.id */
  assignment: Record<string, string>;
  status: TurnStatus;
  reasoning: string;
  content: string;
  citations: Citation[];
  usage: TokenUsage;
  latencyMs: number;
  error?: string;
}

export interface FollowUpBlock {
  id: string;
  question: string;
  attachments: AttachmentItem[];
  createdAt: string;
  rounds: RoundRecord[];
  verdict?: VerdictRecord;
}

export interface SessionRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  playbookId: string;
  playbookName: string;
  topology: PlaybookTopology;
  totalRounds: number;
  participantIds: string[];
  judgeAgentId: string | null;
  webSearchEnabled: boolean;
  question: string;
  attachments: AttachmentItem[];
  rounds: RoundRecord[];
  verdict?: VerdictRecord;
  followUps: FollowUpBlock[];
  totalUsage: TokenUsage;
  totalLatencyMs: number;
}

/**
 * Extension point reserved for V2 Local Timeline Memory Engine.
 * Returning null means no extra personal memory context is injected.
 */
export interface ContextProvider {
  getContextForSession(input: {
    question: string;
    playbook: Playbook;
  }): Promise<string | null>;
}

export interface ChatMessagePart {
  type: 'text' | 'image';
  text?: string;
  dataUrl?: string;
  mimeType?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatMessagePart[];
}

export interface StreamCallParams {
  provider: ProviderAccount;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  enableWebSearch?: boolean;
  signal?: AbortSignal;
  onDelta?: (delta: { reasoning: string; content: string; citations: Citation[] }) => void;
}

export interface StreamCallResult {
  reasoning: string;
  content: string;
  citations: Citation[];
  usage: TokenUsage;
  latencyMs: number;
}

export type CouncilModeId = 'standard_02' | 'major_05' | 'custom';

export interface CouncilTierPreset {
  id: Exclude<CouncilModeId, 'custom'>;
  name: string;
  nameEn: string;
  priceBadge: string;
  priceBadgeEn: string;
  tagline: string;
  taglineEn: string;
  participantIds: string[];
  judgeAgentId: string | null;
  rounds: number;
  playbookId?: string;
}

export interface MemoryTimelineEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** e.g. ChatGPT / Gemini / Claude / Manual / Sextant Session */
  source: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface MemoryProfile {
  enabled: boolean;
  /** Consolidated, dated personal background injected into relevant councils */
  coreSummary: string;
  /** Chronological archive of imported memory reports & updates */
  timeline: MemoryTimelineEntry[];
  updatedAt: string;
}

export interface AppSettings {
  language: 'zh-CN' | 'en-US';
  defaultPlaybookId: string;
  defaultRounds: number;
  defaultWebSearch: boolean;
  defaultUseMemory?: boolean;
  enableDesktopNotification: boolean;
  searchConfig: SearchConfig;
  selectedParticipantIds: string[];
  selectedJudgeAgentId: string | null;
  activeModeId?: CouncilModeId;
  tierPresets?: CouncilTierPreset[];
}
