import { streamModelCall } from './providers.js';
import type { MemoryProfile, ProviderAccount } from './types.js';

export const MEMORY_EXTRACTION_PROMPT_ZH = `请根据你对我（以及我们全部历史聊天记录）的了解，为我生成一份高密度、结构化、带时间节点的「个人背景与决策记忆报告」，方便我导入到另一个多 AI 决策工具中继续使用。

请严格按以下 6 个模块整理（没有信息的部分直接略过，严禁编造或脑补）：
1. **基本身份与现状**（学历/专业/职业阶段、所处城市或环境、当前核心目标）
2. **关键时间线事件**（按 YYYY-MM 列出近期重要经历、已经做过的选择、正在推进的项目或考试/求职节点）
3. **能力优势与短板约束**（擅长什么、时间/资金/精力/风险承受边界是什么）
4. **核心价值观与决策偏好**（看重什么、讨厌什么、倾向稳健还是激进、做选择时常纠结的卡点）
5. **沟通风格偏好**（希望 AI 怎么回答我：例如直接给结论、少废话、少和稀泥、重视证据等）
6. **待跟进的长期议题**（目前仍在思考或尚未敲定的重要问题）

要求：客观精炼、条理清晰、总字数控制在 1200–2500 字以内，不要寒暄，直接输出报告正文。`;

export const MEMORY_EXTRACTION_PROMPT_EN = `Based on everything you know about me from our conversation history and saved memories, please generate a concise, structured, dated "Personal Context & Decision Memory Report" so I can import it into my multi-AI decision workspace.

Organize strictly into these 6 sections (omit anything unknown — never fabricate):
1. **Identity & Current Situation** (role/studies/stage, environment, primary goals)
2. **Key Timeline Milestones** (YYYY-MM dated recent events, decisions made, active projects/deadlines)
3. **Strengths & Real Constraints** (skills, time/budget/energy/risk boundaries)
4. **Values & Decision Preferences** (priorities, deal-breakers, risk appetite, recurring trade-offs)
5. **Communication Preferences** (how I prefer AIs to advise me)
6. **Open Long-Term Questions** (ongoing unresolved decisions)

Keep it crisp, factual, and within 800–1,800 words. Output the report body directly with no filler.`;

export function createEmptyMemoryProfile(): MemoryProfile {
  return {
    enabled: true,
    coreSummary: '',
    timeline: [],
    updatedAt: new Date().toISOString()
  };
}

/**
 * Formats the user's local personal memory profile for system prompt injection,
 * wrapped with strict relevance guardrails so objective/macro questions are never
 * forcibly twisted into personal advice.
 */
export function formatMemoryForInjection(profile: MemoryProfile | null | undefined): string | null {
  if (!profile || !profile.enabled) return null;

  let body = (profile.coreSummary || '').trim();
  if (!body && profile.timeline.length > 0) {
    body = profile.timeline
      .slice(0, 5)
      .map((e) => `### [${e.date}] ${e.title}（来源：${e.source}）\n${e.content.trim()}`)
      .join('\n\n');
  }
  if (!body) return null;

  const maxChars = 7500;
  if (body.length > maxChars) {
    body = `${body.slice(0, maxChars)}\n\n…（记忆较长，已截断前 ${maxChars} 字；建议在「个人记忆」页面做一次 AI 智能融合精简）`;
  }

  return [
    '【用户的长期个人背景与时间线记忆（请严格遵守使用边界）】',
    '使用原则：',
    '1. 仅当当前问题涉及用户的个人决策、职业/学业/财务/人生选择，或明确与用户背景相关时，才结合下方记忆给出高度贴合现实约束的建议；',
    '2. 若当前问题属于纯客观探讨、技术原理、宏观趋势或与用户个人无关的知识问答，切勿强行把话题扯回用户个人身上；',
    '3. 若不同时间节点的记录存在变化，一律以更新的日期（YYYY-MM）为准，不要捏造未提及的个人信息。',
    '',
    body
  ].join('\n');
}

export async function mergeMemoryWithAI(params: {
  existingSummary: string;
  newReport: string;
  reportDate: string;
  reportSource: string;
  provider: ProviderAccount;
  model: string;
}): Promise<{ mergedSummary: string; latencyMs: number }> {
  const { existingSummary, newReport, reportDate, reportSource, provider, model } = params;

  const systemPrompt = [
    '你是精准的个人时间线记忆融合引擎。你的职责是把用户「已有的长期记忆画像」与「新导入的 AI 记忆报告」合并为一份干净、无重复、带时间节点的最新个人画像。',
    '严格要求：',
    '1. 保留所有关键事实、约束条件、目标、偏好与时间节点（格式如 [2026-12]）；',
    '2. 去重合并：不同来源（如 ChatGPT 与 Gemini）提到的相同事实合并成一条；',
    '3. 冲突消解：如果新旧信息矛盾，以新报告或更新的日期为准，并在时间线里保留演变轨迹（例如“原计划 X → [2026-12] 调整为 Y”）；',
    '4. 严禁编造任何原文未出现的事实；',
    '5. 按 6 个模块（基本现状 / 关键时间线 / 优势与约束 / 价值观与决策偏好 / 沟通偏好 / 待跟进议题）输出精炼 Markdown，总字数控制在 1500–2600 字以内，方便作为长期系统上下文高效注入；',
    '6. 直接输出融合后的 Markdown 正文，不要加开场白或结束语。'
  ].join('\n');

  const userPrompt = [
    '【已有核心记忆画像】',
    existingSummary.trim() ? existingSummary.trim() : '（暂无已有记录，这是首次导入）',
    '',
    `【新导入的记忆报告（日期：${reportDate}，来源：${reportSource}）】`,
    newReport.trim()
  ].join('\n');

  const res = await streamModelCall({
    provider,
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.2,
    maxOutputTokens: 4096,
    enableWebSearch: false
  });

  const merged = (res.content || '').trim();
  if (!merged) {
    throw new Error('模型未返回融合后的记忆文本，请重试或改用「直接追加保存」');
  }
  return { mergedSummary: merged, latencyMs: res.latencyMs };
}
