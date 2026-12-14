import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  USD_TO_CNY_RATE,
  createOpenLuxStarterBundle,
  type AgentMember,
  type AppSettings,
  type AttachmentItem,
  type CouncilModeId,
  type CouncilTierPreset,
  type Playbook,
  type ProviderAccount,
  type RoundRecord,
  type SessionRecord,
  type TurnRecord,
  type VerdictRecord
} from '@sextant/core';
import {
  Copy,
  Crown,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Maximize2,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  Scale,
  Square,
  X,
  Zap
} from 'lucide-react';
import { t, type Lang } from '../i18n.js';
import { MarkdownView } from './MarkdownView.js';

interface WorkspaceViewProps {
  lang: Lang;
  providers: ProviderAccount[];
  agents: AgentMember[];
  playbooks: Playbook[];
  settings: AppSettings;
  activeSession: SessionRecord | null;
  running: boolean;
  stageMessage: string;
  liveRounds: RoundRecord[];
  liveVerdict: VerdictRecord | null;
  liveQuestion: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onStartRun: (input: {
    question: string;
    attachments: AttachmentItem[];
    playbookId: string;
    totalRounds: number;
    participantIds: string[];
    judgeAgentId: string | null;
    webSearchEnabled: boolean;
    isFollowUp: boolean;
  }) => Promise<void>;
  onRejudge: (judgeAgentId: string) => Promise<void>;
  onAbort: () => Promise<void>;
  onNewTopic: () => void;
  onOpenProviders: () => void;
  onOpenAdvisors: () => void;
  onToast: (msg: string) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  lang,
  providers,
  agents,
  playbooks,
  settings,
  activeSession,
  running,
  stageMessage,
  liveRounds,
  liveVerdict,
  liveQuestion,
  onUpdateSettings,
  onStartRun,
  onRejudge,
  onAbort,
  onNewTopic,
  onOpenProviders,
  onOpenAdvisors,
  onToast
}) => {
  const [question, setQuestion] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [playbookId, setPlaybookId] = useState(settings.defaultPlaybookId || 'collaborate');
  const [totalRounds, setTotalRounds] = useState(settings.defaultRounds || 3);
  const [webSearch, setWebSearch] = useState(settings.defaultWebSearch !== false);
  const [dragOver, setDragOver] = useState(false);
  const [zoomTurn, setZoomTurn] = useState<TurnRecord | null>(null);
  const [rejudgeModelId, setRejudgeModelId] = useState<string>(settings.selectedJudgeAgentId || '');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setTotalRounds(settings.defaultRounds || 3);
  }, [settings.defaultRounds]);

  useEffect(() => {
    setRejudgeModelId(settings.selectedJudgeAgentId || '');
  }, [settings.selectedJudgeAgentId]);

  const providersById = useMemo(
    () => Object.fromEntries(providers.map((p) => [p.id, p])),
    [providers]
  );
  const agentsById = useMemo(
    () => Object.fromEntries(agents.map((a) => [a.id, a])),
    [agents]
  );

  const tierPresets = useMemo<CouncilTierPreset[]>(() => {
    if (settings.tierPresets && settings.tierPresets.length > 0) {
      return settings.tierPresets;
    }
    return createOpenLuxStarterBundle().tierPresets;
  }, [settings.tierPresets]);

  const isAgentReady = (a: AgentMember) => {
    const p = providersById[a.providerId];
    return Boolean(p && (p.presetId === 'ollama' || p.apiKey.trim().length > 0));
  };

  const selectedParticipants = settings.selectedParticipantIds.filter((id) => agentsById[id]);
  const selectedJudgeId =
    settings.selectedJudgeAgentId && agentsById[settings.selectedJudgeAgentId]
      ? settings.selectedJudgeAgentId
      : null;

  const activeTierId = useMemo<CouncilModeId>(() => {
    const sameSet = (a: string[], b: string[]) =>
      a.length === b.length && a.every((id) => b.includes(id));
    for (const tier of tierPresets) {
      if (
        sameSet(selectedParticipants, tier.participantIds) &&
        selectedJudgeId === tier.judgeAgentId &&
        totalRounds === tier.rounds
      ) {
        return tier.id;
      }
    }
    return 'custom';
  }, [tierPresets, selectedParticipants, selectedJudgeId, totalRounds]);

  const missingProviderNames = useMemo(() => {
    const ids = [...selectedParticipants, ...(selectedJudgeId ? [selectedJudgeId] : [])];
    const missing = new Set<string>();
    for (const id of ids) {
      const a = agentsById[id];
      if (!a) continue;
      const p = providersById[a.providerId];
      if (!p || (p.presetId !== 'ollama' && !p.apiKey.trim())) {
        missing.add(p?.name || a.name);
      }
    }
    return Array.from(missing);
  }, [selectedParticipants, selectedJudgeId, agentsById, providersById]);

  const formatCost = (usd: number) => {
    if (lang === 'en-US') return `$${usd.toFixed(4)}`;
    const cny = usd * USD_TO_CNY_RATE;
    return `≈ ¥${cny.toFixed(3)} ($${usd.toFixed(4)})`;
  };

  const handleSelectTier = async (tier: CouncilTierPreset) => {
    const validParticipants = tier.participantIds.filter((id) => Boolean(agentsById[id]));
    const validJudge = tier.judgeAgentId && agentsById[tier.judgeAgentId] ? tier.judgeAgentId : null;
    if (validParticipants.length === 0) {
      onToast(
        lang === 'en-US'
          ? 'Preset advisors not found. Load the dual-tier preset in Providers & Search.'
          : '未找到该档位对应的参谋，请在「API 与联网设置」中点击「一键载入 0.2 / 0.5 双档框架」'
      );
      onOpenProviders();
      return;
    }
    setTotalRounds(tier.rounds);
    setRejudgeModelId(validJudge || '');
    await onUpdateSettings({
      selectedParticipantIds: validParticipants,
      selectedJudgeAgentId: validJudge,
      defaultRounds: tier.rounds,
      activeModeId: tier.id
    });
    onToast(
      lang === 'en-US'
        ? `Switched to ${tier.nameEn} (${tier.priceBadgeEn})`
        : `已切换至「${tier.name} · ${tier.priceBadge}」`
    );
  };

  const toggleParticipant = async (agentId: string) => {
    const exists = selectedParticipants.includes(agentId);
    const next = exists
      ? selectedParticipants.filter((id) => id !== agentId)
      : [...selectedParticipants, agentId];
    await onUpdateSettings({ selectedParticipantIds: next, activeModeId: 'custom' });
  };

  const handleJudgeChange = async (nextId: string) => {
    await onUpdateSettings({ selectedJudgeAgentId: nextId || null, activeModeId: 'custom' });
    setRejudgeModelId(nextId);
  };

  const handlePlaybookChange = (id: string) => {
    setPlaybookId(id);
    const pb = playbooks.find((p) => p.id === id);
    if (pb) setTotalRounds(pb.defaultRounds);
  };

  const handlePickFiles = async () => {
    const items = await window.sextant.pickFiles();
    if (items?.length) {
      setAttachments((prev) => [...prev, ...items]);
    }
  };

  const parseRawFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    const payloads: Array<{ name: string; mimeType: string; base64: string }> = [];
    for (const f of arr) {
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      payloads.push({
        name: f.name || `paste-${Date.now()}.png`,
        mimeType: f.type || 'application/octet-stream',
        base64: btoa(bin)
      });
    }
    const parsed = await window.sextant.parseDroppedFiles(payloads);
    if (parsed?.length) {
      setAttachments((prev) => [...prev, ...parsed]);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await parseRawFiles(files);
      onToast(lang === 'en-US' ? `Attached ${files.length} file(s)` : `已粘贴 ${files.length} 个附件`);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer?.files?.length) {
      await parseRawFiles(e.dataTransfer.files);
    }
  };

  const handleSubmit = async () => {
    const q = question.trim();
    if (!q || running) return;
    if (selectedParticipants.length === 0) {
      onToast(lang === 'en-US' ? 'Please select at least 1 AI advisor' : '请至少勾选 1 位 AI 参谋上桌');
      return;
    }
    const missingAgent = [
      ...selectedParticipants.map((id) => agentsById[id]),
      ...(selectedJudgeId ? [agentsById[selectedJudgeId]] : [])
    ].find((a) => a && !isAgentReady(a));
    if (missingAgent) {
      const providerName = providersById[missingAgent.providerId]?.name || missingAgent.name;
      onToast(
        lang === 'en-US'
          ? `Please configure API key for ${providerName} first`
          : `请先在「API 与联网设置」中填入「${providerName}」的 API Key`
      );
      onOpenProviders();
      return;
    }

    const qToSend = q;
    const filesToSend = [...attachments];
    setQuestion('');
    setAttachments([]);

    await onStartRun({
      question: qToSend,
      attachments: filesToSend,
      playbookId,
      totalRounds,
      participantIds: selectedParticipants,
      judgeAgentId: selectedJudgeId,
      webSearchEnabled: webSearch,
      isFollowUp: Boolean(activeSession)
    });
  };

  const handleCopyMarkdown = async () => {
    if (!activeSession) return;
    const md = await window.sextant.getMarkdownString(activeSession, lang);
    await navigator.clipboard.writeText(md);
    onToast(lang === 'en-US' ? 'Copied full Markdown report' : '已复制完整 Markdown 报告');
  };

  const handleExportMarkdown = async () => {
    if (!activeSession) return;
    const res = await window.sextant.exportMarkdown(activeSession, lang);
    if (res?.ok) {
      onToast(lang === 'en-US' ? 'Exported Markdown file' : '已导出 Markdown 文件');
    }
  };

  // Display data: either live run in progress or loaded session
  const displayRounds = running ? liveRounds : activeSession?.rounds || [];
  const displayVerdict = running ? liveVerdict : activeSession?.verdict || null;
  const displayQuestion = running ? liveQuestion : activeSession?.question || '';
  const hasContent = running || Boolean(activeSession);

  const gridClassForCount = (count: number) => {
    if (count <= 1) return 'agents-grid cols-1';
    if (count === 2) return 'agents-grid cols-2';
    return 'agents-grid cols-3';
  };

  const renderVerdictCard = (verdict: VerdictRecord, canRejudge: boolean) => {
    const revealEntries = Object.entries(verdict.assignment || {}).map(
      ([letter, id]) => `${letter} = ${agentsById[id]?.name || id}`
    );

    return (
      <div className="verdict-hero">
        <div className="verdict-header">
          <div>
            <div className="verdict-title">
              <Scale size={18} />
              <span>
                {verdict.judgeName} · {verdict.model}
              </span>
              {verdict.status === 'streaming' && (
                <span className="status-chip status-streaming">
                  {lang === 'en-US' ? 'Synthesizing...' : '总判推演中...'}
                </span>
              )}
              {verdict.status === 'done' && (
                <span className="status-chip status-done">
                  {(verdict.latencyMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            <div className="verdict-meta">
              {verdict.anonymize && revealEntries.length > 0
                ? `${t(lang, 'blindReveal')}：${revealEntries.join(' · ')}`
                : t(lang, 'nonAnonymous')}
              {verdict.usage?.outputTokens > 0 &&
                ` ｜ ${verdict.usage.inputTokens.toLocaleString()} in / ${verdict.usage.outputTokens.toLocaleString()} out · ${formatCost(verdict.usage.estimatedCostUsd)}`}
            </div>
          </div>

          {canRejudge && !running && (
            <div className="verdict-actions">
              <select
                className="compact-select"
                value={rejudgeModelId || verdict.judgeAgentId}
                onChange={(e) => setRejudgeModelId(e.target.value)}
                title="Switch Judge"
              >
                {agents.filter(isAgentReady).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.model})
                  </option>
                ))}
              </select>
              <button
                className="btn btn-sm btn-secondary"
                onClick={() => onRejudge(rejudgeModelId || verdict.judgeAgentId)}
              >
                <RefreshCw size={12} /> {t(lang, 'rejudge')}
              </button>
              <button className="btn btn-sm btn-secondary" onClick={handleCopyMarkdown}>
                <Copy size={12} /> {t(lang, 'copyMd')}
              </button>
              <button className="btn btn-sm btn-secondary" onClick={handleExportMarkdown}>
                <Download size={12} /> {t(lang, 'exportMd')}
              </button>
            </div>
          )}
        </div>

        {verdict.reasoning && (
          <details className="reasoning-box" open={verdict.status === 'streaming' && !verdict.content}>
            <summary>
              {t(lang, 'thinkingProcess')}（{verdict.reasoning.length} {lang === 'en-US' ? 'chars' : '字'}）
            </summary>
            <div className="reasoning-pre">{verdict.reasoning}</div>
          </details>
        )}

        {verdict.status === 'error' && (
          <div className="error-box">
            {verdict.error}
          </div>
        )}

        {verdict.content && <MarkdownView content={verdict.content} />}
      </div>
    );
  };

  const renderRounds = (rounds: RoundRecord[]) =>
    rounds.map((r) => {
      const turnList = Object.values(r.turns);
      return (
        <div key={r.round} className="round-block">
          <div className="round-header">
            <div className="round-title">
              <span>{r.label}</span>
              {r.compressedSummary && (
                <span className="round-compressed-badge">
                  {lang === 'en-US' ? 'Auto-Compressed for Next Round' : '已自动提炼摘要防 Token 爆炸'}
                </span>
              )}
            </div>
          </div>

          <div className={gridClassForCount(turnList.length)}>
            {turnList.map((turn) => (
              <div key={turn.agentId} className="turn-card">
                <div className="turn-card-head">
                  <div className="turn-agent-info">
                    <span className="agent-dot" style={{ background: turn.agentColor }} />
                    <span className="turn-agent-name">{turn.agentName}</span>
                    <span className="turn-model-tag">{turn.model}</span>
                  </div>
                  <div className="turn-head-right">
                    {turn.status === 'searching' && (
                      <span className="status-chip status-searching">
                        {lang === 'en-US' ? 'Searching...' : '联网查证中...'}
                      </span>
                    )}
                    {turn.status === 'streaming' && (
                      <span className="status-chip status-streaming">
                        {turn.content.length} {lang === 'en-US' ? 'ch' : '字'}
                      </span>
                    )}
                    {turn.status === 'done' && (
                      <span className="status-chip status-done">
                        {(turn.latencyMs / 1000).toFixed(1)}s · {turn.content.length}
                      </span>
                    )}
                    {turn.status === 'error' && (
                      <span className="status-chip status-error">Error</span>
                    )}
                    <button
                      className="btn-icon"
                      title={lang === 'en-US' ? 'Expand full view' : '放大细读'}
                      onClick={() => setZoomTurn(turn)}
                    >
                      <Maximize2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="turn-card-body">
                  {turn.reasoning && (
                    <details className="reasoning-box">
                      <summary>
                        {t(lang, 'thinkingProcess')} ({turn.reasoning.length})
                      </summary>
                      <div className="reasoning-pre">{turn.reasoning}</div>
                    </details>
                  )}

                  {turn.status === 'error' && <div className="error-box">{turn.error}</div>}
                  {turn.content ? (
                    <MarkdownView content={turn.content} />
                  ) : turn.status === 'streaming' || turn.status === 'pending' ? (
                    <div className="field-hint">
                      {lang === 'en-US' ? 'Waiting for stream...' : '正在思考与生成...'}
                    </div>
                  ) : null}
                </div>

                {(turn.citations.length > 0 || turn.gaps.length > 0) && (
                  <div className="turn-card-foot">
                    {turn.citations.length > 0 && (
                      <div className="citations-row">
                        {turn.citations.slice(0, 6).map((c, idx) => (
                          <a
                            key={`${c.url}_${idx}`}
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="citation-pill"
                            title={c.url}
                          >
                            <ExternalLink size={10} />
                            <span>{c.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                    {turn.gaps.length > 0 && (
                      <div className="gaps-box">
                        <strong>{t(lang, 'gapsHandedOff')}：</strong>
                        <ul>
                          {turn.gaps.map((g, idx) => (
                            <li key={idx}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    });

  return (
    <div className="workspace-wrap">
      {/* Top Bar when viewing/running a session */}
      {hasContent && (
        <div className="workspace-topbar">
          <div className="workspace-topbar-left">
            <span className="workspace-topic" title={displayQuestion}>
              {displayQuestion}
            </span>
          </div>
          <div className="workspace-topbar-right">
            {activeSession && !running && (
              <>
                <span className="metric-pill">
                  {activeSession.playbookName} · {activeSession.totalRounds}R ·{' '}
                  {activeSession.participantIds.length} AI
                </span>
                <span className="metric-pill">
                  {(activeSession.totalUsage.inputTokens + activeSession.totalUsage.outputTokens).toLocaleString()} tok ·{' '}
                  {formatCost(activeSession.totalUsage.estimatedCostUsd)} ·{' '}
                  {(activeSession.totalLatencyMs / 1000).toFixed(1)}s
                </span>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setQuestion(activeSession.question);
                    onNewTopic();
                    textareaRef.current?.focus();
                  }}
                >
                  <RotateCcw size={12} /> {t(lang, 'rerunSameQuestion')}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Scrollable Feed */}
      <div className="workspace-scroll">
        {!hasContent ? (
          <div className="welcome-hero">
            <h1>{t(lang, 'welcomeTitle')}</h1>
            <p>{t(lang, 'welcomeSub')}</p>

            {/* Quick 0.2 / 0.5 Decision Tier Cards */}
            <div className="mode-cards-grid">
              {tierPresets.map((tier) => {
                const isActive = activeTierId === tier.id;
                const isMajor = tier.id === 'major_05';
                return (
                  <button
                    key={tier.id}
                    type="button"
                    className={`mode-card ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectTier(tier)}
                  >
                    <div className="mode-card-top">
                      <div className="mode-card-title">
                        {isMajor ? <Crown size={15} /> : <Zap size={15} />}
                        <span>{lang === 'en-US' ? tier.nameEn : tier.name}</span>
                      </div>
                      <span className="mode-price-badge">
                        {lang === 'en-US' ? tier.priceBadgeEn : tier.priceBadge}
                      </span>
                    </div>
                    <div className="mode-card-desc">
                      {lang === 'en-US' ? tier.taglineEn : tier.tagline}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="welcome-grid">
              <div className="welcome-step">
                <div className="welcome-step-title">{t(lang, 'step1Title')}</div>
                <div className="welcome-step-desc">{t(lang, 'step1Desc')}</div>
              </div>
              <div className="welcome-step">
                <div className="welcome-step-title">{t(lang, 'step2Title')}</div>
                <div className="welcome-step-desc">{t(lang, 'step2Desc')}</div>
              </div>
              <div className="welcome-step">
                <div className="welcome-step-title">{t(lang, 'step3Title')}</div>
                <div className="welcome-step-desc">{t(lang, 'step3Desc')}</div>
              </div>
            </div>
            {missingProviderNames.length > 0 && (
              <div className="welcome-alert">
                <span>
                  {lang === 'en-US'
                    ? `Current tier needs API key(s) for: ${missingProviderNames.join(', ')}. Paste your OpenLux keys once to unlock both ¥0.2 & ¥0.5 modes.`
                    : `当前档位尚需填入 API Key：${missingProviderNames.join('、')}。在设置页粘贴 OpenLux 的 3 个低价分组 Key 后即可直接开跑。`}
                </span>
                <button className="btn btn-sm btn-primary" onClick={onOpenProviders}>
                  <KeyRound size={12} /> {t(lang, 'goConfigureApi')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="workspace-feed">
            {running && stageMessage && (
              <div className="stage-bar">
                <span className="pulse-dot" />
                <span>{stageMessage}</span>
              </div>
            )}

            {/* Pinned Hero Verdict Card at Top */}
            {displayVerdict && renderVerdictCard(displayVerdict, Boolean(activeSession))}

            {/* Round-by-Round Adaptive Grid */}
            {renderRounds(displayRounds)}

            {/* Follow-up Blocks */}
            {activeSession?.followUps?.map((fu, idx) => (
              <div key={fu.id} className="form-stack" style={{ marginTop: 12 }}>
                <div className="stage-bar stage-bar-followup">
                  <span>
                    💬 {lang === 'en-US' ? `Follow-up #${idx + 1}` : `追问 #${idx + 1}`}：{fu.question}
                  </span>
                </div>
                {fu.verdict && renderVerdictCard(fu.verdict, false)}
                {renderRounds(fu.rounds)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Fixed Composer Dock */}
      <div className="composer-dock">
        <div className="composer-inner">
          {/* One-Click 0.2 / 0.5 Decision Tier Switcher */}
          <div className="mode-switcher-bar">
            <div className="mode-pill-group">
              <span className="roster-label">{t(lang, 'modeLabel')}:</span>
              {tierPresets.map((tier) => {
                const active = activeTierId === tier.id;
                const isMajor = tier.id === 'major_05';
                return (
                  <button
                    key={tier.id}
                    type="button"
                    disabled={running}
                    className={`mode-pill ${active ? 'active' : ''}`}
                    title={lang === 'en-US' ? tier.taglineEn : tier.tagline}
                    onClick={() => handleSelectTier(tier)}
                  >
                    {isMajor ? <Crown size={12} /> : <Zap size={12} />}
                    <span>{lang === 'en-US' ? tier.nameEn : tier.name}</span>
                    <span className="mode-pill-price">
                      {lang === 'en-US' ? tier.priceBadgeEn : tier.priceBadge}
                    </span>
                  </button>
                );
              })}
              {activeTierId === 'custom' && (
                <span className="mode-custom-chip">{t(lang, 'modeCustom')}</span>
              )}
            </div>

            <div className="mode-summary-right">
              <span className="mode-summary-text">
                {selectedParticipants.map((id) => agentsById[id]?.name).filter(Boolean).join(' + ')}
                {selectedJudgeId && agentsById[selectedJudgeId]
                  ? ` → ${t(lang, 'judgeLabel')}: ${agentsById[selectedJudgeId].name}`
                  : ''}
              </span>
              {missingProviderNames.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary mode-key-btn"
                  onClick={onOpenProviders}
                >
                  <KeyRound size={11} />
                  {lang === 'en-US'
                    ? `${missingProviderNames.length} key(s) needed`
                    : `待填 ${missingProviderNames.length} 个 Key`}
                </button>
              )}
            </div>
          </div>

          <div className="composer-controls">
            {/* Dynamic N-AI Roster Selector */}
            <div className="roster-bar">
              <span className="roster-label">
                {t(lang, 'advisorsLabel')} ({selectedParticipants.length}):
              </span>
              {agents.map((a) => {
                const selected = selectedParticipants.includes(a.id);
                const ready = isAgentReady(a);
                return (
                  <button
                    key={a.id}
                    type="button"
                    disabled={running}
                    className={`advisor-toggle ${selected ? 'selected' : ''} ${!ready ? 'disabled-key' : ''}`}
                    title={ready ? `${a.name} (${a.model})` : `${a.name} — 尚未填写 API Key`}
                    onClick={() => toggleParticipant(a.id)}
                  >
                    <span className="agent-dot" style={{ background: a.color, width: 8, height: 8 }} />
                    <span>{a.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={running}
                onClick={onOpenAdvisors}
              >
                {t(lang, 'addAdvisorQuick')}
              </button>
            </div>

            {/* Playbook, Rounds, Judge, Web Search */}
            <div className="composer-selects">
              <select
                className="compact-select"
                disabled={running}
                value={playbookId}
                onChange={(e) => handlePlaybookChange(e.target.value)}
                title="Playbook"
              >
                {playbooks.map((pb) => (
                  <option key={pb.id} value={pb.id}>
                    {lang === 'en-US' ? pb.nameEn : pb.name}
                  </option>
                ))}
              </select>

              <select
                className="compact-select"
                disabled={running}
                value={totalRounds}
                onChange={(e) => setTotalRounds(Number(e.target.value))}
                title="Rounds"
              >
                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} {t(lang, 'roundsUnit')}
                  </option>
                ))}
              </select>

              <select
                className="compact-select"
                disabled={running}
                value={selectedJudgeId || ''}
                onChange={(e) => handleJudgeChange(e.target.value)}
                title={t(lang, 'judgeLabel')}
              >
                <option value="">{t(lang, 'noJudge')}</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {t(lang, 'judgeLabel')}: {a.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={running}
                className={`search-toggle ${webSearch ? 'on' : ''}`}
                onClick={() => setWebSearch((v) => !v)}
              >
                <Globe size={13} /> {t(lang, 'webSearch')}
              </button>

              {activeSession && !running && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={onNewTopic}>
                  + {t(lang, 'newTopic')}
                </button>
              )}
            </div>
          </div>

          {activeSession && !running && (
            <div className="followup-banner-text">
              💬 {t(lang, 'followUpHint')}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="attach-strip">
              {attachments.map((att) => (
                <div key={att.id} className="attach-chip">
                  {att.kind === 'image' && att.dataUrl ? <img src={att.dataUrl} alt={att.name} /> : '📄'}
                  <span>{att.name}</span>
                  <button
                    className="btn-icon"
                    style={{ padding: 1 }}
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div
            className={`composer-box ${dragOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            <textarea
              ref={textareaRef}
              rows={3}
              disabled={running}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !running) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                activeSession ? t(lang, 'followUpPlaceholder') : t(lang, 'inputPlaceholder')
              }
            />
            <div className="composer-box-foot">
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={running}
                onClick={handlePickFiles}
              >
                <Paperclip size={14} /> {t(lang, 'attachFiles')}
              </button>

              {running ? (
                <button type="button" className="btn btn-danger" onClick={onAbort}>
                  <Square size={13} /> {t(lang, 'abortRun')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!question.trim()}
                  onClick={handleSubmit}
                >
                  <Play size={13} />{' '}
                  {activeSession ? t(lang, 'startFollowUp') : t(lang, 'startRun')}（{totalRounds}
                  {lang === 'en-US' ? 'R' : '轮'}）
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Zoom Modal for Full-Screen Reading of Any Advisor Card */}
      {zoomTurn && (
        <div className="modal-overlay" onClick={() => setZoomTurn(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="row-gap">
                <span className="agent-dot" style={{ background: zoomTurn.agentColor }} />
                <strong>{zoomTurn.agentName}</strong>
                <span className="turn-model-tag">{zoomTurn.model}</span>
              </div>
              <button className="btn-icon" onClick={() => setZoomTurn(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body form-stack">
              {zoomTurn.reasoning && (
                <details className="reasoning-box">
                  <summary>{t(lang, 'thinkingProcess')}</summary>
                  <div className="reasoning-pre">{zoomTurn.reasoning}</div>
                </details>
              )}
              <MarkdownView content={zoomTurn.content || zoomTurn.error || ''} />
              {zoomTurn.citations.length > 0 && (
                <div className="citations-row">
                  {zoomTurn.citations.map((c, idx) => (
                    <a
                      key={`${c.url}_${idx}`}
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="citation-pill"
                    >
                      <ExternalLink size={10} /> {c.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
