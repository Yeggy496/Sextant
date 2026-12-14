import {
  extractGapsFromText,
  renderTemplate,
  stripGapCommentMarkers
} from './playbooks.js';
import { streamModelCall } from './providers.js';
import { formatSearchContextForPrompt, runUniversalWebSearch } from './search.js';
import type {
  AgentMember,
  AttachmentItem,
  ChatMessage,
  ChatMessagePart,
  Citation,
  ContextProvider,
  Playbook,
  ProviderAccount,
  RoundRecord,
  SearchConfig,
  StreamCallParams,
  StreamCallResult,
  TokenUsage,
  TurnRecord,
  VerdictRecord
} from './types.js';

export type ModelInvoker = (params: StreamCallParams) => Promise<StreamCallResult>;

export interface OrchestratorEvents {
  onStage?: (info: { stage: 'round' | 'compress' | 'judge' | 'done'; round?: number; totalRounds?: number; message?: string }) => void;
  onTurnUpdate?: (info: { round: number; turn: TurnRecord }) => void;
  onRoundComplete?: (info: { round: number; record: RoundRecord }) => void;
  onVerdictUpdate?: (verdict: VerdictRecord) => void;
}

export interface RunMultiAgentInput {
  question: string;
  attachments?: AttachmentItem[];
  playbook: Playbook;
  totalRounds: number;
  participants: AgentMember[];
  judge: AgentMember | null;
  providersById: Record<string, ProviderAccount>;
  searchConfig: SearchConfig;
  webSearchEnabled: boolean;
  isFollowUp?: boolean;
  previousContextSummary?: string;
  contextProvider?: ContextProvider;
  signal?: AbortSignal;
  events?: OrchestratorEvents;
  /** Optional custom invoker for unit testing / mocking */
  invoker?: ModelInvoker;
}

export interface RunMultiAgentOutput {
  rounds: RoundRecord[];
  verdict?: VerdictRecord;
  totalUsage: TokenUsage;
  totalLatencyMs: number;
}

function emptyUsage(): TokenUsage {
  return { inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0 };
}

function addUsage(a: TokenUsage, b?: TokenUsage): TokenUsage {
  if (!b) return a;
  return {
    inputTokens: a.inputTokens + (b.inputTokens || 0),
    outputTokens: a.outputTokens + (b.outputTokens || 0),
    estimatedCostUsd: a.estimatedCostUsd + (b.estimatedCostUsd || 0)
  };
}

function letterForIndex(idx: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return letters[idx] || String(idx + 1);
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildUserContentWithAttachments(
  promptText: string,
  attachments: AttachmentItem[] | undefined,
  includeImages: boolean
): string | ChatMessagePart[] {
  if (!attachments || attachments.length === 0) return promptText;

  const textAttachments = attachments.filter((a) => a.kind === 'text' && a.textContent);
  const imageAttachments = includeImages ? attachments.filter((a) => a.kind === 'image' && a.dataUrl) : [];

  let combinedText = promptText;
  if (textAttachments.length > 0) {
    const blocks = textAttachments.map((a) => {
      const body = (a.textContent || '').slice(0, 12000);
      return `--- 附件：${a.name} ---\n${body}`;
    });
    combinedText = `${promptText}\n\n【随附文档内容】\n${blocks.join('\n\n')}`;
  }

  if (imageAttachments.length === 0) {
    return combinedText;
  }

  const parts: ChatMessagePart[] = [{ type: 'text', text: combinedText }];
  for (const img of imageAttachments) {
    parts.push({
      type: 'image',
      dataUrl: img.dataUrl,
      mimeType: img.mimeType
    });
  }
  return parts;
}

function getStanceInstruction(playbookId: string, participantIndex: number): string {
  if (playbookId !== 'adversarial') return '';
  if (participantIndex % 2 === 0) {
    return '本场你担任【蓝方（推进与可行性建设派）】：重点挖掘收益、可行落地路径与化解风险的手段。';
  }
  return '本场你担任【红方（审慎与反方红队）】：重点做极限压力测试，挖出最容易失败的隐患、机会成本与更稳妥的退路。';
}

function buildSystemPrompt(
  agent: AgentMember,
  playbook: Playbook,
  extraContext: string | null
): string {
  const base = renderTemplate(playbook.prompts.systemBase, {
    maxChars: playbook.maxCharsPerTurn
  });
  const parts = [base];
  if (agent.roleTitle) {
    parts.push(`你的席位称谓：${agent.name}（${agent.roleTitle}）`);
  }
  if (agent.systemPersona?.trim()) {
    parts.push(`【你的专属人设与专长】\n${agent.systemPersona.trim()}`);
  }
  if (extraContext?.trim()) {
    parts.push(extraContext.trim());
  }
  return parts.join('\n\n');
}

function getRoundLabel(playbook: Playbook, round: number, totalRounds: number): string {
  if (playbook.id === 'collaborate') {
    if (round === 1) return '第 1 轮 · 军师情报搜集';
    if (round === totalRounds) return `第 ${round} 轮 · 合议定策`;
    return `第 ${round} 轮 · 接力查证与合议`;
  }
  if (playbook.id === 'critique') {
    if (round === 1) return '第 1 轮 · 独立体检';
    if (round === totalRounds) return `第 ${round} 轮 · 锁定必改项`;
    return `第 ${round} 轮 · 交叉复核`;
  }
  if (playbook.id === 'adversarial') {
    if (round === 1) return '第 1 轮 · 红蓝立论';
    if (round === totalRounds) return `第 ${round} 轮 · 边界定夺`;
    return `第 ${round} 轮 · 正面拆招`;
  }
  if (round === 1) return '第 1 轮 · 独立盲答';
  if (round === totalRounds) return `第 ${round} 轮 · 最终收口`;
  return `第 ${round} 轮 · 理性交叉讨论`;
}

export class SextantOrchestrator {
  private invoker: ModelInvoker;

  constructor(invoker?: ModelInvoker) {
    this.invoker = invoker || streamModelCall;
  }

  private async executeSingleTurn(params: {
    agent: AgentMember;
    provider: ProviderAccount;
    messages: ChatMessage[];
    round: number;
    playbook: Playbook;
    webSearchEnabled: boolean;
    searchQuery: string;
    searchConfig: SearchConfig;
    signal?: AbortSignal;
    events?: OrchestratorEvents;
  }): Promise<TurnRecord> {
    const {
      agent,
      provider,
      messages,
      round,
      playbook,
      webSearchEnabled,
      searchQuery,
      searchConfig,
      signal,
      events
    } = params;

    const turn: TurnRecord = {
      agentId: agent.id,
      agentName: agent.name,
      agentColor: agent.color,
      roleTitle: agent.roleTitle,
      model: agent.model,
      providerName: provider.name,
      status: 'pending',
      reasoning: '',
      content: '',
      citations: [],
      gaps: [],
      usage: emptyUsage(),
      latencyMs: 0
    };

    const wantSearch = webSearchEnabled && agent.enableWebSearch;
    const useNativeSearch = wantSearch && provider.supportsNativeSearch;
    const useFallbackSearch = wantSearch && !provider.supportsNativeSearch && searchConfig.mode === 'dual_track';

    const effectiveMessages = [...messages];
    let fallbackCitations: Citation[] = [];

    if (useFallbackSearch) {
      turn.status = 'searching';
      events?.onTurnUpdate?.({ round, turn: { ...turn } });
      fallbackCitations = await runUniversalWebSearch(searchQuery, searchConfig, signal);
      if (fallbackCitations.length > 0) {
        const searchText = formatSearchContextForPrompt(fallbackCitations);
        const last = effectiveMessages[effectiveMessages.length - 1];
        if (last && last.role === 'user') {
          if (typeof last.content === 'string') {
            effectiveMessages[effectiveMessages.length - 1] = {
              ...last,
              content: `${last.content}\n\n${searchText}`
            };
          } else {
            effectiveMessages[effectiveMessages.length - 1] = {
              ...last,
              content: [...last.content, { type: 'text', text: `\n\n${searchText}` }]
            };
          }
        }
      }
    }

    if (signal?.aborted) {
      turn.status = 'aborted';
      events?.onTurnUpdate?.({ round, turn: { ...turn } });
      return turn;
    }

    turn.status = 'streaming';
    turn.citations = [...fallbackCitations];
    events?.onTurnUpdate?.({ round, turn: { ...turn } });

    const maxTokens = Math.min(
      agent.maxOutputTokens || 4096,
      playbook.hardMaxOutputTokens || 4096
    );

    const runCall = async () =>
      this.invoker({
        provider,
        model: agent.model,
        messages: effectiveMessages,
        temperature: agent.temperature,
        maxOutputTokens: maxTokens,
        enableWebSearch: useNativeSearch,
        signal,
        onDelta: ({ reasoning, content, citations }) => {
          turn.reasoning = reasoning;
          turn.content = content;
          turn.citations = [...fallbackCitations, ...citations];
          events?.onTurnUpdate?.({ round, turn: { ...turn } });
        }
      });

    try {
      let res: StreamCallResult;
      try {
        res = await runCall();
      } catch (firstErr) {
        // Retry once on transient network/429 errors (not on abort or auth 401/403)
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const isAbort = signal?.aborted || (firstErr instanceof Error && firstErr.name === 'AbortError');
        const isAuthErr = /HTTP 401|HTTP 403|API Key/i.test(msg);
        if (isAbort || isAuthErr) throw firstErr;
        await new Promise((r) => setTimeout(r, 900));
        res = await runCall();
      }

      turn.status = 'done';
      turn.reasoning = res.reasoning;
      turn.content = stripGapCommentMarkers(res.content);
      turn.gaps = extractGapsFromText(res.content);
      turn.citations = [...fallbackCitations, ...res.citations];
      turn.usage = res.usage;
      turn.latencyMs = res.latencyMs;
      events?.onTurnUpdate?.({ round, turn: { ...turn } });
      return turn;
    } catch (err) {
      const isAbort = signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      turn.status = isAbort ? 'aborted' : 'error';
      turn.error = isAbort ? '已中止' : err instanceof Error ? err.message : String(err);
      events?.onTurnUpdate?.({ round, turn: { ...turn } });
      return turn;
    }
  }

  /**
   * Automatically compresses peer outputs when N >= 4 or aggregate length exceeds threshold
   * to prevent context/token explosion across multi-agent rounds.
   */
  private async compressRoundIfNeeded(params: {
    roundRecord: RoundRecord;
    playbook: Playbook;
    compressorAgent: AgentMember | null;
    providersById: Record<string, ProviderAccount>;
    signal?: AbortSignal;
    events?: OrchestratorEvents;
  }): Promise<string | undefined> {
    const { roundRecord, playbook, compressorAgent, providersById, signal, events } = params;
    const doneTurns = Object.values(roundRecord.turns).filter((t) => t.status === 'done' && t.content);
    const totalChars = doneTurns.reduce((sum, t) => sum + t.content.length, 0);

    if (doneTurns.length < 4 && totalChars <= playbook.compressThresholdChars) {
      return undefined;
    }
    if (!compressorAgent) return undefined;
    const provider = providersById[compressorAgent.providerId];
    if (!provider || (provider.presetId !== 'ollama' && !provider.apiKey?.trim())) {
      return undefined;
    }

    events?.onStage?.({
      stage: 'compress',
      round: roundRecord.round,
      message: `第 ${roundRecord.round} 轮总字数达 ${totalChars} 字，正在提炼核心要点摘要防 Token 爆炸...`
    });

    const rawBundle = doneTurns
      .map((t) => `### ${t.agentName}（${t.roleTitle || t.model}）\n${t.content}`)
      .join('\n\n---\n\n');

    try {
      const res = await this.invoker({
        provider,
        model: compressorAgent.model,
        messages: [
          {
            role: 'system',
            content:
              '你是精准的会议纪要压缩器。请把多位 AI 在本轮的发言压缩为高密度结构化摘要（保留每位发言者的核心判断、关键数据/证据、主要分歧和待核实缺口），总字数控制在 2200 字以内，不要编造任何原话中不存在的内容。'
          },
          { role: 'user', content: rawBundle }
        ],
        temperature: 0.2,
        maxOutputTokens: 2800,
        enableWebSearch: false,
        signal
      });
      return res.content.trim() || undefined;
    } catch {
      return undefined;
    }
  }

  private buildPeerBundleForAgent(
    agent: AgentMember,
    prevRound: RoundRecord,
    participants: AgentMember[]
  ): { peerOutputs: string; gapsSection: string } {
    const peerTurns = participants
      .filter((p) => p.id !== agent.id)
      .map((p) => prevRound.turns[p.id])
      .filter((t): t is TurnRecord => Boolean(t && t.content));

    const peerGaps = peerTurns.flatMap((t) =>
      (t.gaps || []).map((g) => `- [${t.agentName} 提出] ${g}`)
    );
    const gapsSection =
      peerGaps.length > 0
        ? `\n【同僚标记的重点待查情报缺口】\n${peerGaps.join('\n')}\n`
        : '';

    if (prevRound.compressedSummary) {
      return {
        peerOutputs: `（本轮参与人数较多，以下为上一轮全体核心要点摘要）\n\n${prevRound.compressedSummary}`,
        gapsSection
      };
    }

    const peerOutputs =
      peerTurns.length > 0
        ? peerTurns
            .map((t) => `### ${t.agentName}（${t.roleTitle || t.model}）\n"""\n${t.content}\n"""`)
            .join('\n\n')
        : '（其他参与者本轮未成功返回内容，请基于你的首轮分析做深度自我复核与完善。）';

    return { peerOutputs, gapsSection };
  }

  async runJudgeOnly(params: {
    question: string;
    attachments?: AttachmentItem[];
    playbook: Playbook;
    participants: AgentMember[];
    judge: AgentMember;
    providersById: Record<string, ProviderAccount>;
    rounds: RoundRecord[];
    previousContextSummary?: string;
    injectedContext?: string | null;
    signal?: AbortSignal;
    events?: OrchestratorEvents;
  }): Promise<VerdictRecord> {
    const {
      question,
      attachments,
      playbook,
      participants,
      judge,
      providersById,
      rounds,
      previousContextSummary,
      injectedContext,
      signal,
      events
    } = params;

    const provider = providersById[judge.providerId];
    const orderedIds = playbook.anonymizeJudge
      ? shuffle(participants.map((p) => p.id))
      : participants.map((p) => p.id);

    const assignment: Record<string, string> = {};
    const labelById: Record<string, string> = {};
    orderedIds.forEach((id, idx) => {
      const letter = letterForIndex(idx);
      assignment[letter] = id;
      const agent = participants.find((p) => p.id === id);
      labelById[id] = playbook.anonymizeJudge
        ? `${playbook.participantPrefix} ${letter}`
        : agent?.name || `${playbook.participantPrefix} ${letter}`;
    });

    const verdict: VerdictRecord = {
      judgeAgentId: judge.id,
      judgeName: judge.name,
      model: judge.model,
      providerName: provider?.name || 'Unknown',
      anonymize: playbook.anonymizeJudge,
      assignment,
      status: 'streaming',
      reasoning: '',
      content: '',
      citations: [],
      usage: emptyUsage(),
      latencyMs: 0
    };

    events?.onStage?.({ stage: 'judge', message: `${judge.name} 正在整合终局结论...` });
    events?.onVerdictUpdate?.({ ...verdict });

    if (!provider) {
      verdict.status = 'error';
      verdict.error = '找不到总判对应的 API 供应商配置';
      events?.onVerdictUpdate?.({ ...verdict });
      return verdict;
    }

    // Build full multi-round transcript + collected real citations
    const allCitations: Citation[] = [];
    let transcript = '';
    for (const r of rounds) {
      transcript += `\n================ 第 ${r.round} 轮 ================\n`;
      for (const id of orderedIds) {
        const turn = r.turns[id];
        const label = labelById[id];
        const body = turn?.content
          ? turn.content
          : `（未成功输出${turn?.error ? `：${turn.error}` : ''}）`;
        transcript += `\n### ${label}（第 ${r.round} 轮）\n${body}\n`;
        if (turn?.citations?.length) {
          allCitations.push(...turn.citations);
        }
      }
    }

    if (allCitations.length > 0) {
      const uniqueCits = allCitations.filter(
        (c, idx, arr) => arr.findIndex((x) => x.url === c.url) === idx
      );
      transcript += `\n\n【本场参谋检索到的真实外部来源清单】\n`;
      uniqueCits.forEach((c, idx) => {
        transcript += `${idx + 1}. ${c.title} — ${c.url}\n`;
      });
    }

    const participantLabels = orderedIds.map((id) => `「${labelById[id]}」`).join('、');
    let judgeUserPrompt = renderTemplate(playbook.prompts.judgeUser, {
      question,
      transcript,
      participantLabels
    });

    if (previousContextSummary) {
      judgeUserPrompt = `【上一阶段已得出的结论（供本次追问衔接）】\n${previousContextSummary}\n\n${judgeUserPrompt}`;
    }

    // Pass text attachments to Judge (omit raw binary images if judge model might be text-only)
    const judgeUserContent = buildUserContentWithAttachments(judgeUserPrompt, attachments, false);

    const judgeSystemPrompt = injectedContext?.trim()
      ? `${playbook.prompts.judgeSystem}\n\n${injectedContext.trim()}`
      : playbook.prompts.judgeSystem;

    try {
      const res = await this.invoker({
        provider,
        model: judge.model,
        messages: [
          { role: 'system', content: judgeSystemPrompt },
          { role: 'user', content: judgeUserContent }
        ],
        temperature: judge.temperature,
        maxOutputTokens: Math.min(judge.maxOutputTokens || 4096, 6144),
        enableWebSearch: false,
        signal,
        onDelta: ({ reasoning, content, citations }) => {
          verdict.reasoning = reasoning;
          verdict.content = content;
          verdict.citations = citations;
          events?.onVerdictUpdate?.({ ...verdict });
        }
      });

      verdict.status = 'done';
      verdict.reasoning = res.reasoning;
      verdict.content = res.content;
      verdict.citations = res.citations;
      verdict.usage = res.usage;
      verdict.latencyMs = res.latencyMs;
      events?.onVerdictUpdate?.({ ...verdict });
      return verdict;
    } catch (err) {
      const isAbort = signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      verdict.status = isAbort ? 'aborted' : 'error';
      verdict.error = isAbort ? '已中止' : err instanceof Error ? err.message : String(err);
      events?.onVerdictUpdate?.({ ...verdict });
      return verdict;
    }
  }

  async runSession(input: RunMultiAgentInput): Promise<RunMultiAgentOutput> {
    const {
      question,
      attachments,
      playbook,
      totalRounds,
      participants,
      judge,
      providersById,
      searchConfig,
      webSearchEnabled,
      isFollowUp,
      previousContextSummary,
      contextProvider,
      signal,
      events
    } = input;

    if (!participants || participants.length === 0) {
      throw new Error('请至少勾选 1 位 AI 参谋上桌');
    }

    const startTime = Date.now();
    const rounds: RoundRecord[] = [];
    let totalUsage = emptyUsage();

    // Optional V2 Local Timeline Memory Hook
    const injectedContext = contextProvider
      ? await contextProvider.getContextForSession({ question, playbook })
      : null;

    // Maintain per-agent multi-turn conversation history across rounds so each model remembers its own earlier reasoning
    const agentHistories: Record<string, ChatMessage[]> = {};
    participants.forEach((agent) => {
      const sys = buildSystemPrompt(agent, playbook, injectedContext);
      const history: ChatMessage[] = [{ role: 'system', content: sys }];
      if (isFollowUp && previousContextSummary) {
        history.push({
          role: 'user',
          content: `【前期讨论背景摘要】\n${previousContextSummary}`
        });
        history.push({
          role: 'assistant',
          content: '明白，我已掌握此前讨论的背景和结论，请提出新的追问。'
        });
      }
      agentHistories[agent.id] = history;
    });

    const clampRounds = Math.max(1, Math.min(10, totalRounds || playbook.defaultRounds || 3));

    for (let r = 1; r <= clampRounds; r += 1) {
      if (signal?.aborted) break;

      const roundRecord: RoundRecord = {
        round: r,
        label: getRoundLabel(playbook, r, clampRounds),
        turns: {}
      };
      rounds.push(roundRecord);
      events?.onStage?.({ stage: 'round', round: r, totalRounds: clampRounds });

      const buildTurnPrompt = (agent: AgentMember, pIdx: number, sequentialPriorTurns?: TurnRecord[]) => {
        const stanceInstruction = getStanceInstruction(playbook.id, pIdx);
        if (r === 1 && (!sequentialPriorTurns || sequentialPriorTurns.length === 0)) {
          const tpl = isFollowUp ? playbook.prompts.round1FollowUp : playbook.prompts.round1;
          return renderTemplate(tpl, {
            question,
            round: r,
            totalRounds: clampRounds,
            maxChars: playbook.maxCharsPerTurn,
            stanceInstruction
          });
        }

        // Sequential roundtable in Round 1 after the 1st speaker, OR Round 2+
        let peerOutputs = '';
        let gapsSection = '';

        if (sequentialPriorTurns && sequentialPriorTurns.length > 0) {
          peerOutputs = sequentialPriorTurns
            .map((t) => `### ${t.agentName}（${t.roleTitle || t.model}）\n"""\n${t.content}\n"""`)
            .join('\n\n');
          const seqGaps = sequentialPriorTurns.flatMap((t) =>
            (t.gaps || []).map((g) => `- [${t.agentName} 提出] ${g}`)
          );
          if (seqGaps.length > 0) {
            gapsSection = `\n【前面参谋标记的待查缺口】\n${seqGaps.join('\n')}\n`;
          }
        } else {
          const prevRound = rounds[r - 2];
          const bundle = this.buildPeerBundleForAgent(agent, prevRound, participants);
          peerOutputs = bundle.peerOutputs;
          gapsSection = bundle.gapsSection;
        }

        const tpl =
          r === 1
            ? `${playbook.prompts.round1}\n\n（注：以下是本轮在你之前发言的参谋观点，可顺势补充不重复）\n{{peerOutputs}}`
            : r === clampRounds
              ? playbook.prompts.finalRound
              : playbook.prompts.middleRound;

        return renderTemplate(tpl, {
          question,
          peerOutputs,
          gapsSection,
          round: r,
          totalRounds: clampRounds,
          maxChars: playbook.maxCharsPerTurn,
          stanceInstruction
        });
      };

      const runOne = async (agent: AgentMember, pIdx: number, sequentialPrior?: TurnRecord[]) => {
        const provider = providersById[agent.providerId];
        if (!provider) {
          const errTurn: TurnRecord = {
            agentId: agent.id,
            agentName: agent.name,
            agentColor: agent.color,
            roleTitle: agent.roleTitle,
            model: agent.model,
            providerName: 'Missing Provider',
            status: 'error',
            reasoning: '',
            content: '',
            citations: [],
            gaps: [],
            usage: emptyUsage(),
            latencyMs: 0,
            error: `找不到 ${agent.name} 绑定的 API 供应商`
          };
          roundRecord.turns[agent.id] = errTurn;
          events?.onTurnUpdate?.({ round: r, turn: { ...errTurn } });
          return errTurn;
        }

        const promptText = buildTurnPrompt(agent, pIdx, sequentialPrior);
        const userContent =
          r === 1
            ? buildUserContentWithAttachments(promptText, attachments, true)
            : promptText;

        const history = agentHistories[agent.id];
        history.push({ role: 'user', content: userContent });

        // Construct smart search query: R1 uses original question; R2 uses peer gaps if available
        let searchQuery = question;
        if (r > 1 && rounds[r - 2]) {
          const peerGaps = Object.values(rounds[r - 2].turns)
            .filter((t) => t.agentId !== agent.id)
            .flatMap((t) => t.gaps || []);
          if (peerGaps.length > 0) {
            searchQuery = `${question.slice(0, 80)} ${peerGaps[0]}`;
          }
        }

        const turn = await this.executeSingleTurn({
          agent,
          provider,
          messages: history,
          round: r,
          playbook,
          webSearchEnabled,
          searchQuery,
          searchConfig,
          signal,
          events
        });

        if (turn.status === 'done' && turn.content) {
          history.push({ role: 'assistant', content: turn.content });
        } else {
          // Keep conversation turn alignment clean on error
          history.pop();
        }

        roundRecord.turns[agent.id] = turn;
        totalUsage = addUsage(totalUsage, turn.usage);
        return turn;
      };

      if (playbook.topology === 'sequential_roundtable') {
        const spokenSoFar: TurnRecord[] = [];
        for (let i = 0; i < participants.length; i += 1) {
          if (signal?.aborted) break;
          const t = await runOne(participants[i], i, spokenSoFar);
          if (t.status === 'done' && t.content) {
            spokenSoFar.push(t);
          }
        }
      } else {
        await Promise.all(participants.map((agent, idx) => runOne(agent, idx)));
      }

      // Compress long multi-agent round if another round follows
      if (r < clampRounds && !signal?.aborted) {
        const summary = await this.compressRoundIfNeeded({
          roundRecord,
          playbook,
          compressorAgent: judge || participants[0] || null,
          providersById,
          signal,
          events
        });
        if (summary) {
          roundRecord.compressedSummary = summary;
        }
      }

      events?.onRoundComplete?.({ round: r, record: roundRecord });
    }

    let verdict: VerdictRecord | undefined;
    if (judge && !signal?.aborted) {
      verdict = await this.runJudgeOnly({
        question,
        attachments,
        playbook,
        participants,
        judge,
        providersById,
        rounds,
        previousContextSummary,
        injectedContext,
        signal,
        events
      });
      totalUsage = addUsage(totalUsage, verdict.usage);
    }

    events?.onStage?.({ stage: 'done' });

    return {
      rounds,
      verdict,
      totalUsage,
      totalLatencyMs: Date.now() - startTime
    };
  }
}
