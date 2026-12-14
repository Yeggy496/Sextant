import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  BUILTIN_PLAYBOOKS,
  createAutoAgentForProvider,
  createEmptyMemoryProfile,
  createOpenLuxStarterBundle,
  type AgentMember,
  type AppSettings,
  type MemoryProfile,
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

function isEmptyLegacyStarterProviders(list: ProviderAccount[]): boolean {
  const legacyIds = new Set([
    'provider_openai',
    'provider_gemini',
    'provider_zhipu',
    'provider_deepseek',
    'provider_zhiqiao_openai',
    'provider_zhiqiao_deepseek',
    'provider_zhiqiao_default'
  ]);
  const allLegacy = list.length > 0 && list.every((p) => legacyIds.has(p.id));
  const anyKeyConfigured = list.some((p) => decryptSecret(p.apiKey || '').trim().length > 0);
  return allLegacy && !anyKeyConfigured;
}

export function loadProviders(): ProviderAccount[] {
  const saved = readJsonFile<ProviderAccount[] | null>('providers.json', null);
  if (!saved || saved.length === 0 || isEmptyLegacyStarterProviders(saved)) {
    const bundle = createOpenLuxStarterBundle();
    saveProviders(bundle.providers);
    saveAgents(bundle.agents);
    return bundle.providers;
  }
  return saved.map((p) => ({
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
  const hasOpenLux = providers.some((p) => p.id === 'provider_openlux_gpt');
  const initial = hasOpenLux
    ? createOpenLuxStarterBundle().agents
    : providers.map((p, idx) => createAutoAgentForProvider(p, idx));
  writeJsonFile('agents.json', initial);
  return initial;
}

/**
 * Installs or restores the pre-wired 3-key OpenLux (GPT + Gemini + Claude) + 6-advisor
 * + ¥0.2 / ¥0.5 dual-tier framework, preserving any API keys already entered in matching slots.
 */
export function applyOpenLuxTierTemplate(): {
  providers: ProviderAccount[];
  agents: AgentMember[];
  settings: AppSettings;
} {
  const bundle = createOpenLuxStarterBundle();
  const existingProviders = loadProviders();
  const existingById = new Map(existingProviders.map((p) => [p.id, p]));

  const mergedProviders: ProviderAccount[] = bundle.providers.map((bp) => {
    const prev = existingById.get(bp.id);
    return prev ? { ...bp, apiKey: prev.apiKey } : bp;
  });

  // Preserve any extra custom providers that already have an API key configured
  const bundleProviderIds = new Set(bundle.providers.map((p) => p.id));
  for (const prev of existingProviders) {
    if (!bundleProviderIds.has(prev.id) && (prev.apiKey.trim() || prev.presetId === 'ollama')) {
      mergedProviders.push(prev);
    }
  }

  const savedProviders = saveProviders(mergedProviders);

  const existingAgents = readJsonFile<AgentMember[]>('agents.json', []);
  const bundleAgentIds = new Set(bundle.agents.map((a) => a.id));
  const validProviderIds = new Set(savedProviders.map((p) => p.id));
  const extraAgents = existingAgents.filter(
    (a) => !bundleAgentIds.has(a.id) && validProviderIds.has(a.providerId) && !a.isAutoDefault
  );
  const savedAgents = saveAgents([...bundle.agents, ...extraAgents]);

  const currentSettings = loadSettings(savedAgents);
  const standardTier = bundle.tierPresets[0];
  const nextSettings = saveSettings({
    ...currentSettings,
    defaultPlaybookId: standardTier.playbookId || 'collaborate',
    defaultRounds: standardTier.rounds,
    activeModeId: 'standard_02',
    tierPresets: bundle.tierPresets,
    selectedParticipantIds: [...standardTier.participantIds],
    selectedJudgeAgentId: standardTier.judgeAgentId
  });

  return { providers: savedProviders, agents: savedAgents, settings: nextSettings };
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
  const bundle = createOpenLuxStarterBundle();
  const agentIdSet = new Set(agents.map((a) => a.id));
  const standardTier = bundle.tierPresets[0];
  const hasTierAgents = standardTier.participantIds.every((id) => agentIdSet.has(id));

  const defaultParticipants = hasTierAgents
    ? [...standardTier.participantIds]
    : agents.slice(0, 2).map((a) => a.id);
  const defaultJudge =
    hasTierAgents && standardTier.judgeAgentId && agentIdSet.has(standardTier.judgeAgentId)
      ? standardTier.judgeAgentId
      : agents.find((a) => a.providerId === 'provider_zhipu')?.id ||
        agents[2]?.id ||
        null;

  const defaults: AppSettings = {
    language: 'zh-CN',
    defaultPlaybookId: 'collaborate',
    defaultRounds: 3,
    defaultWebSearch: true,
    defaultUseMemory: true,
    enableDesktopNotification: true,
    searchConfig: {
      mode: 'dual_track',
      fallbackEngine: 'duckduckgo',
      tavilyApiKey: '',
      maxResults: 5
    },
    selectedParticipantIds: defaultParticipants,
    selectedJudgeAgentId: defaultJudge,
    activeModeId: hasTierAgents ? 'standard_02' : 'custom',
    tierPresets: bundle.tierPresets
  };

  const saved = readJsonFile<Partial<AppSettings>>('settings.json', {});
  const activeMode = saved.activeModeId === 'major_05' ? 'major_05' : 'standard_02';
  const activeTier = bundle.tierPresets.find((tp) => tp.id === activeMode) || standardTier;

  return {
    ...defaults,
    ...saved,
    activeModeId: activeMode,
    tierPresets: bundle.tierPresets,
    selectedParticipantIds: hasTierAgents ? [...activeTier.participantIds] : defaults.selectedParticipantIds,
    selectedJudgeAgentId: hasTierAgents ? activeTier.judgeAgentId : defaults.selectedJudgeAgentId,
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

export function loadMemoryProfile(): MemoryProfile {
  const saved = readJsonFile<Partial<MemoryProfile> | null>('memory.json', null);
  if (!saved) return createEmptyMemoryProfile();
  return {
    enabled: saved.enabled !== false,
    coreSummary: typeof saved.coreSummary === 'string' ? saved.coreSummary : '',
    timeline: Array.isArray(saved.timeline) ? saved.timeline : [],
    updatedAt: saved.updatedAt || new Date().toISOString()
  };
}

export function saveMemoryProfile(profile: MemoryProfile): MemoryProfile {
  const next: MemoryProfile = {
    enabled: profile.enabled !== false,
    coreSummary: profile.coreSummary || '',
    timeline: Array.isArray(profile.timeline) ? profile.timeline : [],
    updatedAt: new Date().toISOString()
  };
  writeJsonFile('memory.json', next);
  return next;
}
