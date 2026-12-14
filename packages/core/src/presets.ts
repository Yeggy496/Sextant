import type {
  AgentMember,
  CouncilModeId,
  CouncilTierPreset,
  ProviderAccount,
  ProviderPresetId,
  ProviderProtocol
} from './types.js';

export const USD_TO_CNY_RATE = 6.68;
export const OPENLUX_BASE_URL = 'https://api.openlux.ai/v1';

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
 * Calibrated to OpenLux lowest-group USD rates (¥6.68 = $1) for 2026 flagship models,
 * alongside official direct API fallback estimates. Free tiers evaluate to $0.
 */
const MODEL_PRICING_PER_1M: Array<{ match: RegExp; input: number; output: number }> = [
  { match: /glm-4\.7-flash|glm-4\.5-flash|glm-4-flash|:free$/i, input: 0, output: 0 },
  // OpenLux 2026 flagship models (lowest-group discounted USD per 1M tokens)
  { match: /^gpt-6\.2-sol/i, input: 0.0735, output: 0.3677 },
  { match: /^gpt-6\.1-sol/i, input: 0.0735, output: 0.3677 },
  { match: /^gpt-6\.1-terra/i, input: 0.0368, output: 0.1838 },
  { match: /^gpt-6\.3-astra/i, input: 0.2942, output: 1.471 },
  { match: /^gpt-6\.2-astra/i, input: 0.2942, output: 1.471 },
  { match: /^gpt-6-astra/i, input: 0.3677, output: 1.838 },
  { match: /^gemini-4-hydrogen/i, input: 0.2154, output: 1.077 },
  { match: /^gemini-4-neon/i, input: 0.4308, output: 2.154 },
  { match: /^gemini-4-carbon/i, input: 0.5744, output: 2.872 },
  { match: /^gemini-4-argon/i, input: 0.5744, output: 2.872 },
  { match: /^gemini-3\.8-flash/i, input: 0.1985, output: 0.9927 },
  { match: /^gemini-3\.1-pro/i, input: 0.2872, output: 1.723 },
  { match: /^gemini-3-flash/i, input: 0.075, output: 0.45 },
  { match: /^claude-sonnet-5/i, input: 0.1765, output: 0.8824 },
  { match: /^claude-opus-5-5/i, input: 0.353, output: 1.765 },
  { match: /^claude-opus-5$/i, input: 0.4412, output: 2.206 },
  { match: /^deepseek-v4\.1-flash/i, input: 0.09, output: 0.36 },
  { match: /^deepseek-v4-pro/i, input: 0.396, output: 1.188 },
  { match: /^glm-5\.3-flash/i, input: 0.045, output: 0.15 },
  { match: /^glm-5\.4/i, input: 1.05, output: 3.3 },
  { match: /^kimi-k3\.1-pro/i, input: 0.6, output: 3.0 },
  // Official / legacy fallback estimates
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
  // Strip OpenLux smart-routing suffixes like :price, :stable, :speed before price lookup
  const normalizedModel = (model || '').replace(/:(price|floor|speed|nitro|stable|success_rate)$/i, '');
  const entry = MODEL_PRICING_PER_1M.find((p) => p.match.test(normalizedModel));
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

export interface DualTierStarterBundle {
  providers: ProviderAccount[];
  agents: AgentMember[];
  tierPresets: CouncilTierPreset[];
  defaultModeId: Exclude<CouncilModeId, 'custom'>;
}

/**
 * Pre-wired dual-tier decision architecture backed by OpenLux (openlux.ai, $1 min top-up):
 * - Standard Mode (~¥0.2/run): GPT-6.2 Sol + Gemini 4 Hydrogen (3R) -> Claude Sonnet 5.5 Judge
 * - Major Decision Mode (~¥0.5/run): GPT-6.3 Astra + Gemini 4 Carbon (3R) -> Claude Opus 5.5 Judge
 */
export function createOpenLuxStarterBundle(): DualTierStarterBundle {
  const providers: ProviderAccount[] = [
    {
      id: 'provider_openlux_gpt',
      name: 'OpenLux · OpenAI (Codex-Gpt-1)',
      presetId: 'openai',
      protocol: 'openai-compatible',
      baseUrl: OPENLUX_BASE_URL,
      apiKey: '',
      defaultModel: 'gpt-6.2-sol',
      availableModels: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.1-sol', 'gpt-6-astra'],
      supportsNativeSearch: false,
      enabled: true,
      groupHint:
        '在 openlux.ai 建 Key 时分组选「Codex-Gpt-1」（备选 Codex-Gpt-2）防跳贵线路；驱动 ¥0.2 档 GPT-6.2 Sol 与 ¥0.5 档 GPT-6.3 Astra'
    },
    {
      id: 'provider_openlux_gemini',
      name: 'OpenLux · Google (Discounted-Gemini-2)',
      presetId: 'custom',
      protocol: 'openai-compatible',
      baseUrl: OPENLUX_BASE_URL,
      apiKey: '',
      defaultModel: 'gemini-4-hydrogen',
      availableModels: [
        'gemini-4-hydrogen',
        'gemini-4-carbon',
        'gemini-4-neon',
        'gemini-3.8-flash',
        'gemini-3.1-pro-preview',
        'gemini-3-flash-preview'
      ],
      supportsNativeSearch: false,
      enabled: true,
      groupHint:
        '在 openlux.ai 建 Key 时分组选「Discounted-Gemini-2」（备选 Anti-Gemini-2 / Aistudio-Gemini-1）；驱动 ¥0.2 档 Gemini 4 Hydrogen 与 ¥0.5 档 Gemini 4 Carbon'
    },
    {
      id: 'provider_openlux_claude',
      name: 'OpenLux · Claude (Kiro-Claude-1)',
      presetId: 'custom',
      protocol: 'openai-compatible',
      baseUrl: OPENLUX_BASE_URL,
      apiKey: '',
      defaultModel: 'claude-sonnet-5-5',
      availableModels: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-sonnet-5', 'claude-opus-5'],
      supportsNativeSearch: false,
      enabled: true,
      groupHint:
        '在 openlux.ai 建 Key 时分组选「Kiro-Claude-1」（求更稳可选 Claude-Code-1）；驱动 ¥0.2 档 Sonnet 5.5 与 ¥0.5 档 Opus 5.5 独立大法官'
    }
  ];

  const agents: AgentMember[] = [
    {
      id: 'agent_tier_gpt_sol',
      name: 'GPT-6.2 Sol',
      providerId: 'provider_openlux_gpt',
      model: 'gpt-6.2-sol',
      color: '#f4f4f6',
      roleTitle: '¥0.2 档主力 · 结构拆解与执行',
      systemPersona:
        '擅长结构化拆解复杂问题、权衡收益与成本并给出清晰可执行路径，论证克制严谨、拒绝废话。',
      temperature: 0.4,
      maxOutputTokens: 4096,
      enableWebSearch: true
    },
    {
      id: 'agent_tier_gemini_h',
      name: 'Gemini 4 Hydrogen',
      providerId: 'provider_openlux_gemini',
      model: 'gemini-4-hydrogen',
      color: '#d4d4d8',
      roleTitle: '¥0.2 档主力 · 发散调研与全局视角',
      systemPersona:
        '擅长跨领域发散调研、收集多维背景线索与替代选项，专门发现常规思路之外的机会与隐患。',
      temperature: 0.45,
      maxOutputTokens: 4096,
      enableWebSearch: true
    },
    {
      id: 'agent_tier_claude_sonnet',
      name: 'Claude Sonnet 5.5',
      providerId: 'provider_openlux_claude',
      model: 'claude-sonnet-5-5',
      color: '#cbd5e1',
      roleTitle: '¥0.2 档大法官 · 独立审校总判',
      systemPersona:
        '中立严谨的第三方裁判，擅长核对证据链、识破片面论证，拒绝和稀泥，给出明确可执行的拍板建议。',
      temperature: 0.25,
      maxOutputTokens: 4096,
      enableWebSearch: false
    },
    {
      id: 'agent_tier_gpt_astra',
      name: 'GPT-6.3 Astra',
      providerId: 'provider_openlux_gpt',
      model: 'gpt-6.3-astra',
      color: '#ffffff',
      roleTitle: '¥0.5 档顶配 · 战略研判旗舰',
      systemPersona:
        'OpenAI 顶配战略旗舰，专攻高复杂度跨学科推演、长期收益风险评估与严密行动规划。',
      temperature: 0.35,
      maxOutputTokens: 4096,
      enableWebSearch: true
    },
    {
      id: 'agent_tier_gemini_carbon',
      name: 'Gemini 4 Carbon',
      providerId: 'provider_openlux_gemini',
      model: 'gemini-4-carbon',
      color: '#a1a1aa',
      roleTitle: '¥0.5 档顶配 · 深度推理与长程视角',
      systemPersona:
        'Google 顶配旗舰模型，擅长长程推演、深挖隐性变量与极端场景压力测试，与 GPT 形成强互补。',
      temperature: 0.4,
      maxOutputTokens: 4096,
      enableWebSearch: true
    },
    {
      id: 'agent_tier_claude_opus',
      name: 'Claude Opus 5.5',
      providerId: 'provider_openlux_claude',
      model: 'claude-opus-5-5',
      color: '#e4e4e7',
      roleTitle: '¥0.5 档大法官 · 终极拍板总判',
      systemPersona:
        'Anthropic 顶配独立终审大法官，专攻重大人生与商业抉择的深层逻辑验真、风险底线核查与一锤定音。',
      temperature: 0.2,
      maxOutputTokens: 4096,
      enableWebSearch: false
    }
  ];

  const tierPresets: CouncilTierPreset[] = [
    {
      id: 'standard_02',
      name: '标准决策',
      nameEn: 'Standard',
      priceBadge: '≈ ¥0.2 / 次',
      priceBadgeEn: '~¥0.2 / run',
      tagline: 'GPT-6.2 Sol + Gemini 4 Hydrogen 3 轮协同，独立 Claude Sonnet 5.5 拍板',
      taglineEn: 'GPT-6.2 Sol + Gemini 4 Hydrogen (3R) with independent Claude Sonnet 5.5 judge',
      participantIds: ['agent_tier_gpt_sol', 'agent_tier_gemini_h'],
      judgeAgentId: 'agent_tier_claude_sonnet',
      rounds: 3,
      playbookId: 'collaborate'
    },
    {
      id: 'major_05',
      name: '重大决策',
      nameEn: 'Major Decision',
      priceBadge: '≈ ¥0.5 / 次',
      priceBadgeEn: '~¥0.5 / run',
      tagline: '顶配 GPT-6.3 Astra + Gemini 4 Carbon 3 轮深聊，独立 Claude Opus 5.5 终审',
      taglineEn: 'Flagship GPT-6.3 Astra + Gemini 4 Carbon (3R) with Claude Opus 5.5 judge',
      participantIds: ['agent_tier_gpt_astra', 'agent_tier_gemini_carbon'],
      judgeAgentId: 'agent_tier_claude_opus',
      rounds: 3,
      playbookId: 'collaborate'
    }
  ];

  return {
    providers,
    agents,
    tierPresets,
    defaultModeId: 'standard_02'
  };
}
