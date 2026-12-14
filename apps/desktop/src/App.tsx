import React, { useEffect, useState } from 'react';
import {
  createEmptyMemoryProfile,
  type AgentMember,
  type AppSettings,
  type AttachmentItem,
  type MemoryProfile,
  type Playbook,
  type ProviderAccount,
  type RoundRecord,
  type SessionRecord,
  type TurnRecord,
  type VerdictRecord
} from '@sextant/core';
import {
  BookOpen,
  Brain,
  KeyRound,
  Languages,
  MessageSquare,
  Plus,
  Trash2,
  Users
} from 'lucide-react';
import type { SessionSummary } from '../electron/store.js';
import { AdvisorsView } from './components/AdvisorsView.js';
import { MemoryView } from './components/MemoryView.js';
import { PlaybooksView } from './components/PlaybooksView.js';
import { ProvidersView } from './components/ProvidersView.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { t, type Lang } from './i18n.js';

type NavTab = 'workspace' | 'memory' | 'advisors' | 'playbooks' | 'providers';

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [nav, setNav] = useState<NavTab>('workspace');
  const [providers, setProviders] = useState<ProviderAccount[]>([]);
  const [agents, setAgents] = useState<AgentMember[]>([]);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [memory, setMemory] = useState<MemoryProfile>(() => createEmptyMemoryProfile());
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<SessionRecord | null>(null);

  // Live streaming run state
  const [running, setRunning] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [liveQuestion, setLiveQuestion] = useState('');
  const [liveRounds, setLiveRounds] = useState<RoundRecord[]>([]);
  const [liveVerdict, setLiveVerdict] = useState<VerdictRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  useEffect(() => {
    window.sextant.bootstrap().then((data) => {
      setProviders(data.providers || []);
      setAgents(data.agents || []);
      setPlaybooks(data.playbooks || []);
      setSettings(data.settings);
      setMemory(data.memory || createEmptyMemoryProfile());
      setSessions(data.sessions || []);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    const unsubscribe = window.sextant.onRunEvent((evt) => {
      if (evt.type === 'stage') {
        if (evt.stage === 'round') {
          setStageMessage(`正在运行第 ${evt.round}/${evt.totalRounds} 轮协同...`);
          setLiveRounds((prev) => {
            if (prev.some((r) => r.round === evt.round)) return prev;
            return [...prev, { round: evt.round, label: `第 ${evt.round} 轮`, turns: {} }];
          });
        } else if (evt.stage === 'compress' || evt.stage === 'judge') {
          setStageMessage(evt.message || '正在整合终局结论...');
        } else if (evt.stage === 'done') {
          setStageMessage('');
        }
      } else if (evt.type === 'turn') {
        const turn = evt.turn as TurnRecord;
        const roundNum = evt.round as number;
        setLiveRounds((prev) => {
          const exists = prev.some((r) => r.round === roundNum);
          if (!exists) {
            return [...prev, { round: roundNum, label: `第 ${roundNum} 轮`, turns: { [turn.agentId]: turn } }];
          }
          return prev.map((r) =>
            r.round === roundNum ? { ...r, turns: { ...r.turns, [turn.agentId]: turn } } : r
          );
        });
      } else if (evt.type === 'roundComplete') {
        const record = evt.record as RoundRecord;
        setLiveRounds((prev) => prev.map((r) => (r.round === record.round ? record : r)));
      } else if (evt.type === 'verdict') {
        setLiveVerdict(evt.verdict as VerdictRecord);
      }
    });
    return unsubscribe;
  }, []);

  if (!ready || !settings) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        Loading Sextant...
      </div>
    );
  }

  const lang: Lang = settings.language || 'zh-CN';

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await window.sextant.saveSettings(next);
  };

  const handleSaveProviders = async (nextProviders: ProviderAccount[]) => {
    const res = await window.sextant.saveProviders(nextProviders);
    setProviders(res.providers);
    setAgents(res.agents);
  };

  const handleApplyOpenLuxTemplate = async () => {
    const res = await window.sextant.applyOpenLuxTemplate();
    if (res?.providers) setProviders(res.providers);
    if (res?.agents) setAgents(res.agents);
    if (res?.settings) setSettings(res.settings);
    showToast(
      lang === 'en-US'
        ? 'Loaded OpenLux ¥0.2 / ¥0.5 dual-tier preset (existing keys preserved)'
        : '已载入 OpenLux ¥0.2 / ¥0.5 三巨头双档框架（已填 Key 已自动保留）'
    );
  };

  const handleSaveAgents = async (nextAgents: AgentMember[]) => {
    const saved = await window.sextant.saveAgents(nextAgents);
    setAgents(saved);
  };

  const handleSavePlaybooks = async (nextPlaybooks: Playbook[]) => {
    const saved = await window.sextant.savePlaybooks(nextPlaybooks);
    setPlaybooks(saved);
  };

  const handleSelectSession = async (id: string) => {
    if (running) return;
    const loaded = await window.sextant.loadSession(id);
    if (loaded) {
      setActiveSession(loaded);
      setNav('workspace');
    }
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await window.sextant.deleteSession(id);
    setSessions(next);
    if (activeSession?.id === id) {
      setActiveSession(null);
    }
  };

  const handleStartRun = async (input: {
    question: string;
    attachments: AttachmentItem[];
    playbookId: string;
    totalRounds: number;
    participantIds: string[];
    judgeAgentId: string | null;
    webSearchEnabled: boolean;
    useMemory: boolean;
    isFollowUp: boolean;
  }) => {
    setRunning(true);
    setLiveQuestion(input.question);
    setLiveRounds([]);
    setLiveVerdict(null);
    setStageMessage(lang === 'en-US' ? 'Launching multi-AI council...' : '正在启动多 AI 协同...');

    const res = await window.sextant.runSession({
      sessionId: activeSession?.id,
      ...input
    });

    setRunning(false);
    setStageMessage('');
    if (res?.ok && res.session) {
      setActiveSession(res.session);
      setSessions(res.summaries || []);
      showToast(lang === 'en-US' ? 'Council completed!' : '本场多 AI 协同已完成！');
    } else if (res?.error) {
      showToast(res.error);
    }
  };

  const handleRejudge = async (judgeAgentId: string) => {
    if (!activeSession || running) return;
    setRunning(true);
    setLiveQuestion(activeSession.question);
    setLiveRounds(activeSession.rounds);
    setLiveVerdict(null);
    setStageMessage(lang === 'en-US' ? 'Re-running final synthesis...' : '正在重新运行终局总判...');

    const res = await window.sextant.rejudgeSession({
      sessionId: activeSession.id,
      judgeAgentId
    });
    setRunning(false);
    setStageMessage('');
    if (res?.ok && res.session) {
      setActiveSession(res.session);
      setSessions(res.summaries || []);
      showToast(lang === 'en-US' ? 'Verdict updated!' : '终局总判已更新！');
    } else if (res?.error) {
      showToast(res.error);
    }
  };

  const handleSaveVerdictToMemory = async (sessionId: string) => {
    const res = await window.sextant.saveVerdictToMemory(sessionId);
    if (res?.ok && res.memory) {
      setMemory(res.memory);
      showToast(
        lang === 'en-US'
          ? 'Saved decision verdict to personal memory timeline!'
          : '已将本次裁决结论带日期记入个人记忆时间线！'
      );
    } else if (res?.error) {
      showToast(res.error);
    }
  };

  const handleAbort = async () => {
    await window.sextant.abortRun();
    showToast(lang === 'en-US' ? 'Aborted' : '已中止运行');
  };

  return (
    <div className="app-shell">
      {/* Left Navigation Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand-wrap">
            <img src="./icon.png" alt="Sextant" className="brand-logo-img" />
            <div style={{ minWidth: 0 }}>
              <div className="brand-name">Sextant</div>
              <div className="brand-sub">{t(lang, 'appTagline')}</div>
            </div>
          </div>
          <button
            className="btn-icon"
            title="Switch Language (中 / EN)"
            onClick={() =>
              handleUpdateSettings({ language: lang === 'zh-CN' ? 'en-US' : 'zh-CN' })
            }
          >
            <Languages size={15} />
          </button>
        </div>

        <div className="sidebar-new-wrap">
          <button
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={running}
            onClick={() => {
              setActiveSession(null);
              setNav('workspace');
            }}
          >
            <Plus size={15} /> {t(lang, 'newSession')}
          </button>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`nav-item ${nav === 'workspace' ? 'active' : ''}`}
            onClick={() => setNav('workspace')}
          >
            <MessageSquare size={15} />
            <span>{t(lang, 'navWorkspace')}</span>
          </button>
          <button
            className={`nav-item ${nav === 'memory' ? 'active' : ''}`}
            onClick={() => setNav('memory')}
          >
            <Brain size={15} />
            <span>{t(lang, 'navMemory')}</span>
            {memory.coreSummary.trim().length > 0 && (
              <span className="nav-badge">
                {memory.timeline.length > 0 ? memory.timeline.length : '✓'}
              </span>
            )}
          </button>
          <button
            className={`nav-item ${nav === 'advisors' ? 'active' : ''}`}
            onClick={() => setNav('advisors')}
          >
            <Users size={15} />
            <span>{t(lang, 'navAdvisors')}</span>
            <span className="nav-badge">{agents.length}</span>
          </button>
          <button
            className={`nav-item ${nav === 'playbooks' ? 'active' : ''}`}
            onClick={() => setNav('playbooks')}
          >
            <BookOpen size={15} />
            <span>{t(lang, 'navPlaybooks')}</span>
            <span className="nav-badge">{playbooks.length}</span>
          </button>
          <button
            className={`nav-item ${nav === 'providers' ? 'active' : ''}`}
            onClick={() => setNav('providers')}
          >
            <KeyRound size={15} />
            <span>{t(lang, 'navProviders')}</span>
          </button>
        </nav>

        {/* Session History List */}
        <div className="sessions-section">
          <div className="sessions-title">{t(lang, 'recentSessions')}</div>
          {sessions.length === 0 ? (
            <div className="field-hint" style={{ padding: '6px 8px' }}>
              {t(lang, 'noSessions')}
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className={`session-item ${activeSession?.id === s.id && nav === 'workspace' ? 'active' : ''}`}
                onClick={() => handleSelectSession(s.id)}
              >
                <div className="session-item-main">
                  <div className="session-item-title">{s.title}</div>
                  <div className="session-item-meta">
                    {s.playbookName} · {s.participantCount} AI · {s.totalRounds}R
                  </div>
                </div>
                <button
                  className="btn-icon"
                  onClick={(e) => handleDeleteSession(s.id, e)}
                  title="Delete"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <span className="field-hint" style={{ fontSize: 11 }}>
            v1.0.0 · Local-First MIT
          </span>
        </div>
      </aside>

      {/* Main View Area */}
      <main className="main-area">
        {nav === 'workspace' && (
          <WorkspaceView
            lang={lang}
            providers={providers}
            agents={agents}
            playbooks={playbooks}
            settings={settings}
            memory={memory}
            activeSession={activeSession}
            running={running}
            stageMessage={stageMessage}
            liveRounds={liveRounds}
            liveVerdict={liveVerdict}
            liveQuestion={liveQuestion}
            onUpdateSettings={handleUpdateSettings}
            onStartRun={handleStartRun}
            onRejudge={handleRejudge}
            onSaveVerdictToMemory={handleSaveVerdictToMemory}
            onAbort={handleAbort}
            onNewTopic={() => setActiveSession(null)}
            onOpenProviders={() => setNav('providers')}
            onOpenMemory={() => setNav('memory')}
            onOpenAdvisors={() => setNav('advisors')}
            onToast={showToast}
          />
        )}

        {nav === 'memory' && (
          <MemoryView
            lang={lang}
            memory={memory}
            onMemoryChange={setMemory}
            onToast={showToast}
          />
        )}

        {nav === 'advisors' && (
          <AdvisorsView
            lang={lang}
            providers={providers}
            agents={agents}
            onSaveAgents={handleSaveAgents}
            onToast={showToast}
          />
        )}

        {nav === 'playbooks' && (
          <PlaybooksView
            lang={lang}
            playbooks={playbooks}
            onSavePlaybooks={handleSavePlaybooks}
            onReloadPlaybooks={(next) => setPlaybooks(next)}
            onToast={showToast}
          />
        )}

        {nav === 'providers' && (
          <ProvidersView
            lang={lang}
            providers={providers}
            settings={settings}
            onSaveProviders={handleSaveProviders}
            onSaveSettings={(next) => handleUpdateSettings(next)}
            onApplyOpenLuxTemplate={handleApplyOpenLuxTemplate}
            onToast={showToast}
          />
        )}
      </main>

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};
