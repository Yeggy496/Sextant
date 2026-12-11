import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  BUILTIN_PLAYBOOKS,
  createAutoAgentForProvider,
  createInitialProviders,
  type AgentMember,
  type AppSettings,
  type Playbook,
  type ProviderAccount,
  type SessionRecord
} from '@sextant/core';

export interface SessionSummary {
  id: string;
  title: string;
  playbookId: string;
  playbookName: string;
  totalRounds: number;
  participantCount: number;
  createdAt: string;
  updatedAt: string;
  estimatedCostUsd: number;
}

const ENC_PREFIX = 'enc:v1:';

function encryptSecret(plain: string): string {
  if (!plain) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(plain);
      return `${ENC_PREFIX}${buf.toString('base64')}`;
    }
  } catch {
    // fallback to plain when OS keychain is unavailable (e.g. headless CI)
  }
  return plain;
}

function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const buf = Buffer.from(stored.slice(ENC_PREFIX.length), 'base64');
      return safeStorage.decryptString(buf);
    }
  } catch {
    return '';
  }
  return '';
}

function getDataDir(): string {
  const dir = path.join(app.getPath('userData'), 'sextant-data');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true });
  return dir;
}

function readJsonFile<T>(filename: string, fallback: T): T {
  const filePath = path.join(getDataDir(), filename);
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filename: string, data: unknown): void {
  const filePath = path.join(getDataDir(), filename);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export function loadProviders(): ProviderAccount[] {
  const saved = readJsonFile<ProviderAccount[] | null>('providers.json', null);
  const list = saved && saved.length > 0 ? saved : createInitialProviders();
  return list.map((p) => ({
    ...p,
    apiKey: decryptSecret(p.apiKey || '')
  }));
}

export function saveProviders(providers: ProviderAccount[]): ProviderAccount[] {
  const encrypted = providers.map((p) => ({
    ...p,
    apiKey: encryptSecret((p.apiKey || '').trim())
  }));
  writeJsonFile('providers.json', encrypted);
  return providers;
}

export function loadAgents(providers: ProviderAccount[]): AgentMember[] {
  const saved = readJsonFile<AgentMember[] | null>('agents.json', null);
  if (saved && saved.length > 0) return saved;
  const initial = providers.map((p, idx) => createAutoAgentForProvider(p, idx));
  writeJsonFile('agents.json', initial);
  return initial;
}

export function saveAgents(agents: AgentMember[]): AgentMember[] {
  writeJsonFile('agents.json', agents);
  return agents;
}

/**
 * Ensures every enabled provider that has an API key (or is Ollama) has at least one ready-to-use advisor.
 */
export function syncAutoAgentsWithProviders(
  providers: ProviderAccount[],
  existingAgents: AgentMember[]
): AgentMember[] {
  const next = [...existingAgents];
  const validProviderIds = new Set(providers.map((p) => p.id));

  // Remove orphaned auto agents whose provider was deleted
  const cleaned = next.filter((a) => validProviderIds.has(a.providerId));

  providers.forEach((p, idx) => {
    const hasAgent = cleaned.some((a) => a.providerId === p.id);
    if (!hasAgent) {
      cleaned.push(createAutoAgentForProvider(p, idx));
    } else {
      // Keep auto-default agent's model aligned if user edited the provider's defaultModel and never customized it
      const auto = cleaned.find((a) => a.id === `agent_auto_${p.id}`);
      if (auto && !auto.model) {
        auto.model = p.defaultModel;
      }
    }
  });

  return saveAgents(cleaned);
}

export function loadPlaybooks(): Playbook[] {
  const custom = readJsonFile<Playbook[]>('playbooks.json', []);
  const byId = new Map<string, Playbook>();
  for (const bp of BUILTIN_PLAYBOOKS) {
    byId.set(bp.id, bp);
  }
  for (const cp of custom) {
    byId.set(cp.id, cp);
  }
  return Array.from(byId.values());
}

export function savePlaybooks(playbooks: Playbook[]): Playbook[] {
  writeJsonFile('playbooks.json', playbooks);
  return playbooks;
}

export function loadSettings(agents: AgentMember[]): AppSettings {
  const defaultParticipants = agents.slice(0, 2).map((a) => a.id);
  const defaultJudge =
    agents.find((a) => a.providerId === 'provider_zhipu')?.id ||
    agents[2]?.id ||
    null;

  const defaults: AppSettings = {
    language: 'zh-CN',
    defaultPlaybookId: 'collaborate',
    defaultRounds: 3,
    defaultWebSearch: true,
    enableDesktopNotification: true,
    searchConfig: {
      mode: 'dual_track',
      fallbackEngine: 'duckduckgo',
      tavilyApiKey: '',
      maxResults: 5
    },
    selectedParticipantIds: defaultParticipants,
    selectedJudgeAgentId: defaultJudge
  };

  const saved = readJsonFile<Partial<AppSettings>>('settings.json', {});
  return {
    ...defaults,
    ...saved,
    searchConfig: {
      ...defaults.searchConfig,
      ...(saved.searchConfig || {}),
      tavilyApiKey: decryptSecret(saved.searchConfig?.tavilyApiKey || '')
    }
  };
}

export function saveSettings(settings: AppSettings): AppSettings {
  const toSave: AppSettings = {
    ...settings,
    searchConfig: {
      ...settings.searchConfig,
      tavilyApiKey: encryptSecret((settings.searchConfig?.tavilyApiKey || '').trim())
    }
  };
  writeJsonFile('settings.json', toSave);
  return settings;
}

export function listSessionSummaries(): SessionSummary[] {
  const list = readJsonFile<SessionSummary[]>('sessions/index.json', []);
  return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function loadSessionById(id: string): SessionRecord | null {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  return readJsonFile<SessionRecord | null>(`sessions/${safeId}.json`, null);
}

export function saveSession(session: SessionRecord): SessionSummary[] {
  const safeId = session.id.replace(/[^a-zA-Z0-9_-]/g, '');
  writeJsonFile(`sessions/${safeId}.json`, session);

  const list = listSessionSummaries().filter((s) => s.id !== session.id);
  const summary: SessionSummary = {
    id: session.id,
    title: session.title || session.question.slice(0, 48),
    playbookId: session.playbookId,
    playbookName: session.playbookName,
    totalRounds: session.totalRounds,
    participantCount: session.participantIds.length,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    estimatedCostUsd: session.totalUsage?.estimatedCostUsd || 0
  };
  const next = [summary, ...list].slice(0, 100);
  writeJsonFile('sessions/index.json', next);
  return next;
}

export function deleteSessionById(id: string): SessionSummary[] {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(getDataDir(), `sessions/${safeId}.json`);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
  const next = listSessionSummaries().filter((s) => s.id !== id);
  writeJsonFile('sessions/index.json', next);
  return next;
}
