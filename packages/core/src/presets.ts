import type { AgentMember, ProviderAccount, ProviderPresetId, ProviderProtocol } from './types.js';

export interface ProviderPreset {
  id: ProviderPresetId;
  name: string;
  nameZh: string;
  protocol: ProviderProtocol;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  supportsNativeSearch: boolean;
  keyHint: string;
  keyHintZh: string;
  defaultColor: string;
  defaultRoleTitle: string;
}

export const AGENT_COLORS = [
  '#f4f4f6',
  '#a1a1aa',
  '#d4d4d8',
  '#71717a',
  '#e4e4e7',
  '#52525b',
  '#fafafa',
  '#8c8c96',
  '#cbd5e1',
  '#94a3b8'
];

export const PROVIDER_PRESETS: Record<ProviderPresetId, ProviderPreset> = {
  openai: {
    id: 'openai',
    name: 'OpenAI',
    nameZh: 'OpenAI (GPT)',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-5-mini', 'gpt-5', 'o3-mini'],
    supportsNativeSearch: true,
    keyHint: 'sk-... (platform.openai.com)',
    keyHintZh: 'sk-...（platform.openai.com）',
    defaultColor: '#f4f4f6',
    defaultRoleTitle: '战略分析参谋'
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    nameZh: 'Google Gemini',
    protocol: 'gemini-native',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    supportsNativeSearch: true,
    keyHint: 'AIza... (aistudio.google.com — Free tier available)',
    keyHintZh: 'AIza...（aistudio.google.com，含免费额度）',
    defaultColor: '#d4d4d8',
    defaultRoleTitle: '情报调研参谋'
  },
  zhipu: {
    id: 'zhipu',
    name: 'Zhipu AI (GLM)',
    nameZh: '智谱 AI (GLM-4.7-Flash 免费)',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4.7-flash',
    suggestedModels: ['glm-4.7-flash', 'glm-4.5-flash', 'glm-4.7', 'glm-4-plus'],
    supportsNativeSearch: true,
    keyHint: 'BigModel API Key (open.bigmodel.cn — glm-4.7-flash is free)',
    keyHintZh: '智谱开放平台 Key（open.bigmodel.cn，glm-4.7-flash 免费）',
    defaultColor: '#a1a1aa',
    defaultRoleTitle: '首席总判 / 综合军师'
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    nameZh: 'DeepSeek',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-reasoner',
    suggestedModels: ['deepseek-reasoner', 'deepseek-chat'],
    supportsNativeSearch: false,
    keyHint: 'sk-... (platform.deepseek.com)',
    keyHintZh: 'sk-...（platform.deepseek.com）',
    defaultColor: '#e4e4e7',
    defaultRoleTitle: '深度推理参谋'
  },
  claude: {
    id: 'claude',
    name: 'Anthropic Claude',
    nameZh: 'Anthropic Claude',
    protocol: 'anthropic-native',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-20250514',
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    supportsNativeSearch: false,
    keyHint: 'sk-ant-... (console.anthropic.com)',
    keyHintZh: 'sk-ant-...（console.anthropic.com）',
    defaultColor: '#cbd5e1',
    defaultRoleTitle: '严谨审校参谋'
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    nameZh: 'OpenRouter（聚合多模型）',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'google/gemini-2.5-flash',
      'anthropic/claude-sonnet-4',
      'deepseek/deepseek-r1'
    ],
    supportsNativeSearch: false,
    keyHint: 'sk-or-... (openrouter.ai — one key for 100+ models)',
    keyHintZh: 'sk-or-...（openrouter.ai，一个 Key 调全球主流模型）',
    defaultColor: '#94a3b8',
    defaultRoleTitle: '跨模型参谋'
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (Local)',
    nameZh: 'Ollama（本地离线模型）',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    suggestedModels: ['qwen2.5:14b', 'deepseek-r1:14b', 'llama3.3', 'gemma3:12b'],
    supportsNativeSearch: false,
    keyHint: 'No API key required (enter "ollama" or leave blank)',
    keyHintZh: '本地免 Key（留空或填 ollama 即可）',
    defaultColor: '#71717a',
    defaultRoleTitle: '本地离线参谋'
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    nameZh: '自定义 OpenAI 兼容接口',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.example.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: [],
    supportsNativeSearch: false,
    keyHint: 'Any OpenAI-compatible relay or self-hosted endpoint',
    keyHintZh: '任意 OpenAI 兼容中转站或私有部署接口',
    defaultColor: '#a1a1aa',
    defaultRoleTitle: '自定义参谋'
  }
};

/**
 * Rough USD pricing per 1M tokens (input / output) for live cost transparency.
 * Users always see exact token counts; free tiers explicitly evaluate to $0.
 */
const MODEL_PRICING_PER_1M: Array<{ match: RegExp; input: number; output: number }> = [
  { match: /glm-4\.7-flash|glm-4\.5-flash|glm-4-flash|:free$/i, input: 0, output: 0 },
  { match: /glm-4\.7|glm-4-plus/i, input: 0.7, output: 2.0 },
  { match: /deepseek-reasoner|deepseek-r1/i, input: 0.55, output: 2.19 },
  { match: /deepseek-chat|deepseek-v3/i, input: 0.27, output: 1.1 },
  { match: /gemini-2\.5-flash|gemini-2\.0-flash/i, input: 0.15, output: 0.6 },
  { match: /gemini-2\.5-pro|gemini-1\.5-pro/i, input: 1.25, output: 5.0 },
  { match: /gpt-5-mini|gpt-4o-mini|o3-mini|o4-mini/i, input: 0.15, output: 0.6 },
  { match: /gpt-5|gpt-4o/i, input: 2.5, output: 10.0 },
  { match: /claude-3-5-haiku|claude-haiku/i, input: 0.8, output: 4.0 },
  { match: /claude-.*sonnet/i, input: 3.0, output: 15.0 },
  { match: /claude-.*opus/i, input: 15.0, output: 75.0 }
];

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number, presetId?: ProviderPresetId): number {
  if (presetId === 'ollama') return 0;
  const entry = MODEL_PRICING_PER_1M.find((p) => p.match.test(model || ''));
  if (!entry) return 0;
  return (inputTokens * entry.input + outputTokens * entry.output) / 1_000_000;
}

export function createInitialProviders(): ProviderAccount[] {
  const starterIds: ProviderPresetId[] = ['openai', 'gemini', 'zhipu', 'deepseek'];
  return starterIds.map((pid) => {
    const p = PROVIDER_PRESETS[pid];
    return {
      id: `provider_${pid}`,
      name: p.nameZh,
      presetId: pid,
      protocol: p.protocol,
      baseUrl: p.defaultBaseUrl,
      apiKey: '',
      defaultModel: p.defaultModel,
      availableModels: [...p.suggestedModels],
      supportsNativeSearch: p.supportsNativeSearch,
      enabled: true
    };
  });
}

export function createAutoAgentForProvider(provider: ProviderAccount, index = 0): AgentMember {
  const preset = PROVIDER_PRESETS[provider.presetId] || PROVIDER_PRESETS.custom;
  const shortName =
    provider.presetId === 'openai'
      ? 'ChatGPT'
      : provider.presetId === 'gemini'
        ? 'Gemini'
        : provider.presetId === 'zhipu'
          ? 'GLM-4.7-Flash'
          : provider.presetId === 'deepseek'
            ? 'DeepSeek'
            : provider.presetId === 'claude'
              ? 'Claude'
              : provider.name;

  return {
    id: `agent_auto_${provider.id}`,
    name: shortName,
    providerId: provider.id,
    model: provider.defaultModel,
    color: preset.defaultColor || AGENT_COLORS[index % AGENT_COLORS.length],
    roleTitle: preset.defaultRoleTitle,
    systemPersona: '',
    temperature: 0.4,
    maxOutputTokens: 4096,
    enableWebSearch: provider.supportsNativeSearch,
    isAutoDefault: true
  };
}
