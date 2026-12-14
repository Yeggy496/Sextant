import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  SextantOrchestrator,
  buildSessionMarkdown,
  formatMemoryForInjection,
  mergeMemoryWithAI,
  parsePlaybookYaml,
  serializePlaybookYaml,
  testProviderConnection,
  type AgentMember,
  type AppSettings,
  type AttachmentItem,
  type MemoryProfile,
  type MemoryTimelineEntry,
  type Playbook,
  type ProviderAccount,
  type SessionRecord
} from '@sextant/core';
import { parseBufferToAttachment, parseFilePathToAttachment } from './parsers.js';
import {
  applyOpenLuxTierTemplate,
  deleteSessionById,
  listSessionSummaries,
  loadAgents,
  loadMemoryProfile,
  loadPlaybooks,
  loadProviders,
  loadSessionById,
  loadSettings,
  saveAgents,
  saveMemoryProfile,
  savePlaybooks,
  saveProviders,
  saveSession,
  saveSettings,
  syncAutoAgentsWithProviders
} from './store.js';

let mainWindow: BrowserWindow | null = null;
let activeAbortController: AbortController | null = null;

function resolveIconPath(): string | undefined {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath || '', 'assets', iconFile),
        path.join(process.resourcesPath || '', 'assets', 'icon.png'),
        path.join(app.getAppPath(), 'assets', iconFile),
        path.join(__dirname, '../assets', iconFile)
      ]
    : [
        path.join(app.getAppPath(), 'assets', iconFile),
        path.join(__dirname, '../assets', iconFile),
        path.join(process.resourcesPath || '', 'assets', iconFile),
        path.join(app.getAppPath(), 'assets/icon.png'),
        path.join(__dirname, '../assets/icon.png')
      ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 780,
    minHeight: 600,
    title: 'Sextant',
    icon: resolveIconPath(),
    backgroundColor: '#0a0a0b',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  // Open external links (citations, GitHub) in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || '';
  if (devUrl && !app.isPackaged) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  if (process.env.SEXTANT_SMOKE_TEST === '1') {
    const errors: string[] = [];
    mainWindow.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) errors.push(message);
    });
    mainWindow.webContents.on('did-finish-load', async () => {
      try {
        const check = await mainWindow!.webContents.executeJavaScript(
          `({ hasBridge: Boolean(window.sextant && typeof window.sextant.bootstrap === 'function'), rootHtmlLen: document.getElementById('root')?.innerHTML?.length || 0, title: document.title })`
        );
        console.log('[SMOKE_TEST]', JSON.stringify({ ...check, consoleErrors: errors }));
        app.exit(check.hasBridge && check.rootHtmlLen > 50 && errors.length === 0 ? 0 : 1);
      } catch (err) {
        console.error('[SMOKE_TEST_FAIL]', err);
        app.exit(1);
      }
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function emitRunEvent(payload: Record<string, unknown>) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('sextant:runEvent', payload);
  }
}

function registerIpcHandlers() {
  ipcMain.handle('sextant:bootstrap', () => {
    const providers = loadProviders();
    const agents = syncAutoAgentsWithProviders(providers, loadAgents(providers));
    const playbooks = loadPlaybooks();
    const settings = loadSettings(agents);
    const sessions = listSessionSummaries();
    const memory = loadMemoryProfile();
    return { providers, agents, playbooks, settings, sessions, memory };
  });

  ipcMain.handle('sextant:saveProviders', (_evt, providers: ProviderAccount[]) => {
    const savedProviders = saveProviders(providers);
    const agents = syncAutoAgentsWithProviders(savedProviders, loadAgents(savedProviders));
    return { providers: savedProviders, agents };
  });

  ipcMain.handle('sextant:applyOpenLuxTemplate', () => {
    return applyOpenLuxTierTemplate();
  });

  ipcMain.handle('sextant:testProvider', async (_evt, provider: ProviderAccount, modelOverride?: string) => {
    return testProviderConnection(provider, modelOverride);
  });

  ipcMain.handle('sextant:saveAgents', (_evt, agents: AgentMember[]) => {
    return saveAgents(agents);
  });

  ipcMain.handle('sextant:savePlaybooks', (_evt, playbooks: Playbook[]) => {
    return savePlaybooks(playbooks);
  });

  ipcMain.handle('sextant:exportPlaybookYaml', async (_evt, playbook: Playbook) => {
    const yamlStr = serializePlaybookYaml(playbook);
    if (!mainWindow) return { ok: true, yaml: yamlStr };
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: '导出剧本 YAML',
      defaultPath: `${playbook.id}.yaml`,
      filters: [{ name: 'YAML Playbook', extensions: ['yaml', 'yml'] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    fs.writeFileSync(filePath, yamlStr, 'utf8');
    return { ok: true, filePath };
  });

  ipcMain.handle('sextant:importPlaybookYaml', async () => {
    if (!mainWindow) return { ok: false };
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: '导入剧本 YAML / JSON',
      properties: ['openFile'],
      filters: [{ name: 'Playbook (YAML/JSON)', extensions: ['yaml', 'yml', 'json'] }]
    });
    if (canceled || !filePaths[0]) return { ok: false, canceled: true };
    const raw = fs.readFileSync(filePaths[0], 'utf8');
    const playbook = parsePlaybookYaml(raw);
    const all = loadPlaybooks();
    const next = [...all.filter((p) => p.id !== playbook.id), playbook];
    savePlaybooks(next);
    return { ok: true, playbook, playbooks: next };
  });

  ipcMain.handle('sextant:saveSettings', (_evt, settings: AppSettings) => {
    return saveSettings(settings);
  });

  ipcMain.handle('sextant:saveMemory', (_evt, profile: MemoryProfile) => {
    return saveMemoryProfile(profile);
  });

  ipcMain.handle('sextant:pickMemoryFile', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: '选择记忆报告文件（Markdown / TXT / Word / PDF）',
      properties: ['openFile'],
      filters: [
        { name: 'Memory Reports', extensions: ['md', 'txt', 'docx', 'pdf', 'json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (canceled || !filePaths[0]) return { ok: false, canceled: true };
    const parsed = await parseFilePathToAttachment(filePaths[0]);
    return {
      ok: true,
      name: parsed.name,
      content: parsed.textContent || ''
    };
  });

  ipcMain.handle(
    'sextant:importMemoryReport',
    async (
      _evt,
      payload: {
        title: string;
        source: string;
        date: string;
        content: string;
        mode: 'append' | 'ai_merge';
      }
    ) => {
      const content = (payload.content || '').trim();
      if (!content) return { ok: false, error: '记忆报告内容不能为空' };

      const profile = loadMemoryProfile();
      const dateStr = (payload.date || new Date().toISOString().slice(0, 10)).trim();
      const source = (payload.source || '外部 AI 记忆报告').trim();
      const title = (payload.title || `${source} (${dateStr})`).trim();

      const entry: MemoryTimelineEntry = {
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: dateStr,
        source,
        title,
        content,
        createdAt: new Date().toISOString()
      };

      let nextSummary = profile.coreSummary || '';
      let mergedBy: string | undefined;

      if (payload.mode === 'ai_merge') {
        const providers = loadProviders();
        const readyProviders = providers.filter(
          (p) => p.enabled !== false && (p.presetId === 'ollama' || p.apiKey.trim().length > 0)
        );
        const preferred =
          readyProviders.find((p) => p.id === 'provider_openlux_gpt') ||
          readyProviders.find((p) => p.presetId === 'openai') ||
          readyProviders[0];
        if (!preferred) {
          return {
            ok: false,
            error: '尚未配置可用 API Key，无法执行 AI 智能融合。你可以先点「直接存入记忆」（免费离线），等配好 Key 后随时再一键融合。'
          };
        }
        try {
          const model = preferred.defaultModel || preferred.availableModels[0] || 'gpt-6.2-sol';
          const merged = await mergeMemoryWithAI({
            existingSummary: profile.coreSummary,
            newReport: content,
            reportDate: dateStr,
            reportSource: source,
            provider: preferred,
            model
          });
          nextSummary = merged.mergedSummary;
          mergedBy = `${preferred.name} · ${model}`;
        } catch (err) {
          return {
            ok: false,
            error: `AI 智能融合失败：${err instanceof Error ? err.message : String(err)}`
          };
        }
      } else {
        const block = `### [${dateStr}] ${title}（${source}）\n${content}`;
        nextSummary = nextSummary.trim() ? `${nextSummary.trim()}\n\n---\n\n${block}` : block;
      }

      const nextTimeline = [entry, ...profile.timeline].sort((a, b) =>
        (b.date || b.createdAt).localeCompare(a.date || a.createdAt)
      );
      const saved = saveMemoryProfile({
        ...profile,
        enabled: true,
        coreSummary: nextSummary,
        timeline: nextTimeline
      });

      return { ok: true, memory: saved, entry, mergedBy };
    }
  );

  ipcMain.handle('sextant:compactMemoryWithAI', async () => {
    const profile = loadMemoryProfile();
    if (!profile.coreSummary.trim()) {
      return { ok: false, error: '核心记忆为空，无需整理精简' };
    }
    const providers = loadProviders();
    const readyProviders = providers.filter(
      (p) => p.enabled !== false && (p.presetId === 'ollama' || p.apiKey.trim().length > 0)
    );
    const preferred =
      readyProviders.find((p) => p.id === 'provider_openlux_gpt') ||
      readyProviders.find((p) => p.presetId === 'openai') ||
      readyProviders[0];
    if (!preferred) {
      return { ok: false, error: '请先在「API 与联网设置」中配置至少一个 API Key 才能使用 AI 精简整理' };
    }
    try {
      const model = preferred.defaultModel || preferred.availableModels[0] || 'gpt-6.2-sol';
      const today = new Date().toISOString().slice(0, 10);
      const res = await mergeMemoryWithAI({
        existingSummary: '',
        newReport: profile.coreSummary,
        reportDate: today,
        reportSource: '已有核心记忆去重精简',
        provider: preferred,
        model
      });
      const saved = saveMemoryProfile({
        ...profile,
        coreSummary: res.mergedSummary
      });
      return { ok: true, memory: saved, mergedBy: `${preferred.name} · ${model}` };
    } catch (err) {
      return {
        ok: false,
        error: `AI 整理精简失败：${err instanceof Error ? err.message : String(err)}`
      };
    }
  });

  ipcMain.handle('sextant:saveVerdictToMemory', (_evt, sessionId: string) => {
    const session = loadSessionById(sessionId);
    if (!session) return { ok: false, error: '找不到该会议记录' };
    const verdictText = session.verdict?.content?.trim();
    if (!verdictText) return { ok: false, error: '该会议还没有可保存的总判结论' };

    const profile = loadMemoryProfile();
    const dateStr = (session.createdAt || new Date().toISOString()).slice(0, 10);
    const snippet = verdictText.length > 900 ? `${verdictText.slice(0, 900)}…` : verdictText;
    const content = `议题：${session.question}\n\n关键裁决要点：\n${snippet}`;

    const entry: MemoryTimelineEntry = {
      id: `mem_sess_${Date.now()}`,
      date: dateStr,
      source: 'Sextant 会议结论',
      title: session.title || session.question.slice(0, 32),
      content,
      createdAt: new Date().toISOString()
    };

    const block = `### [${dateStr}] 决策记录：${entry.title}\n${content}`;
    const nextSummary = profile.coreSummary.trim()
      ? `${profile.coreSummary.trim()}\n\n---\n\n${block}`
      : block;

    const saved = saveMemoryProfile({
      ...profile,
      enabled: true,
      coreSummary: nextSummary,
      timeline: [entry, ...profile.timeline]
    });
    return { ok: true, memory: saved, entry };
  });

  ipcMain.handle('sextant:pickFiles', async () => {
    if (!mainWindow) return [];
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: '选择附件（图片 / PDF / Word / Excel / 代码 / 文本）',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Supported Files',
          extensions: [
            'png', 'jpg', 'jpeg', 'webp', 'gif',
            'pdf', 'docx', 'xlsx', 'xls', 'csv',
            'txt', 'md', 'json', 'yaml', 'yml', 'xml', 'log',
            'js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'h', 'html', 'css', 'sql'
          ]
        },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (canceled || filePaths.length === 0) return [];
    const results: AttachmentItem[] = [];
    for (const fp of filePaths) {
      results.push(await parseFilePathToAttachment(fp));
    }
    return results;
  });

  ipcMain.handle(
    'sextant:parseDroppedFiles',
    async (_evt, files: Array<{ name: string; mimeType?: string; base64: string }>) => {
      const out: AttachmentItem[] = [];
      for (const f of files) {
        const buffer = Buffer.from(f.base64, 'base64');
        out.push(await parseBufferToAttachment({ name: f.name, mimeType: f.mimeType, buffer }));
      }
      return out;
    }
  );

  ipcMain.handle('sextant:loadSession', (_evt, id: string) => {
    return loadSessionById(id);
  });

  ipcMain.handle('sextant:deleteSession', (_evt, id: string) => {
    return deleteSessionById(id);
  });

  ipcMain.handle('sextant:exportMarkdown', async (_evt, session: SessionRecord, lang: 'zh-CN' | 'en-US') => {
    const providers = loadProviders();
    const agents = loadAgents(providers);
    const agentsById = Object.fromEntries(agents.map((a) => [a.id, a]));
    const md = buildSessionMarkdown(session, agentsById, lang);

    if (!mainWindow) return { ok: true, markdown: md };
    const stamp = new Date(session.createdAt || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: lang === 'en-US' ? 'Export Markdown Report' : '导出 Markdown 报告',
      defaultPath: `sextant-${stamp}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true, markdown: md };
    fs.writeFileSync(filePath, md, 'utf8');
    return { ok: true, filePath, markdown: md };
  });

  ipcMain.handle('sextant:getMarkdownString', (_evt, session: SessionRecord, lang: 'zh-CN' | 'en-US') => {
    const providers = loadProviders();
    const agents = loadAgents(providers);
    const agentsById = Object.fromEntries(agents.map((a) => [a.id, a]));
    return buildSessionMarkdown(session, agentsById, lang);
  });

  ipcMain.handle('sextant:abortRun', () => {
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
    return { ok: true };
  });

  ipcMain.handle(
    'sextant:runSession',
    async (
      _evt,
      payload: {
        sessionId?: string;
        question: string;
        attachments: AttachmentItem[];
        playbookId: string;
        totalRounds: number;
        participantIds: string[];
        judgeAgentId: string | null;
        webSearchEnabled: boolean;
        useMemory?: boolean;
        isFollowUp?: boolean;
      }
    ) => {
      if (activeAbortController) {
        activeAbortController.abort();
      }
      activeAbortController = new AbortController();
      const signal = activeAbortController.signal;

      const providers = loadProviders();
      const providersById = Object.fromEntries(providers.map((p) => [p.id, p]));
      const agents = loadAgents(providers);
      const agentsById = Object.fromEntries(agents.map((a) => [a.id, a]));
      const playbooks = loadPlaybooks();
      const settings = loadSettings(agents);

      const playbook = playbooks.find((p) => p.id === payload.playbookId) || playbooks[0];
      const participants = payload.participantIds
        .map((id) => agentsById[id])
        .filter((a): a is AgentMember => Boolean(a));
      const judge = payload.judgeAgentId ? agentsById[payload.judgeAgentId] || null : null;

      let existingSession: SessionRecord | null = null;
      let previousContextSummary = '';
      if (payload.isFollowUp && payload.sessionId) {
        existingSession = loadSessionById(payload.sessionId);
        if (existingSession) {
          const lastFu = existingSession.followUps[existingSession.followUps.length - 1];
          const prevVerdictText = lastFu?.verdict?.content || existingSession.verdict?.content || '';
          previousContextSummary = `原始议题：${existingSession.question}\n前期最终结论：\n${prevVerdictText.slice(0, 2000)}`;
        }
      }

      const orchestrator = new SextantOrchestrator();
      const runId = `run_${Date.now()}`;
      const shouldInjectMemory = payload.useMemory !== false;

      try {
        const out = await orchestrator.runSession({
          question: payload.question,
          attachments: payload.attachments,
          playbook,
          totalRounds: payload.totalRounds,
          participants,
          judge,
          providersById,
          searchConfig: settings.searchConfig,
          webSearchEnabled: payload.webSearchEnabled,
          isFollowUp: Boolean(payload.isFollowUp && existingSession),
          previousContextSummary,
          contextProvider: shouldInjectMemory
            ? {
                getContextForSession: async () => formatMemoryForInjection(loadMemoryProfile())
              }
            : undefined,
          signal,
          events: {
            onStage: (info) => emitRunEvent({ runId, type: 'stage', ...info }),
            onTurnUpdate: (info) => emitRunEvent({ runId, type: 'turn', ...info }),
            onRoundComplete: (info) => emitRunEvent({ runId, type: 'roundComplete', ...info }),
            onVerdictUpdate: (verdict) => emitRunEvent({ runId, type: 'verdict', verdict })
          }
        });

        const nowIso = new Date().toISOString();
        let savedSession: SessionRecord;

        if (payload.isFollowUp && existingSession) {
          savedSession = {
            ...existingSession,
            updatedAt: nowIso,
            followUps: [
              ...existingSession.followUps,
              {
                id: `fu_${Date.now()}`,
                question: payload.question,
                attachments: payload.attachments,
                createdAt: nowIso,
                rounds: out.rounds,
                verdict: out.verdict
              }
            ],
            totalUsage: {
              inputTokens: existingSession.totalUsage.inputTokens + out.totalUsage.inputTokens,
              outputTokens: existingSession.totalUsage.outputTokens + out.totalUsage.outputTokens,
              estimatedCostUsd: existingSession.totalUsage.estimatedCostUsd + out.totalUsage.estimatedCostUsd
            },
            totalLatencyMs: existingSession.totalLatencyMs + out.totalLatencyMs
          };
        } else {
          savedSession = {
            id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: payload.question.replace(/\s+/g, ' ').trim().slice(0, 48),
            createdAt: nowIso,
            updatedAt: nowIso,
            playbookId: playbook.id,
            playbookName: playbook.name,
            topology: playbook.topology,
            totalRounds: payload.totalRounds,
            participantIds: participants.map((a) => a.id),
            judgeAgentId: judge?.id || null,
            webSearchEnabled: payload.webSearchEnabled,
            question: payload.question,
            attachments: payload.attachments,
            rounds: out.rounds,
            verdict: out.verdict,
            followUps: [],
            totalUsage: out.totalUsage,
            totalLatencyMs: out.totalLatencyMs
          };
        }

        const summaries = saveSession(savedSession);

        if (settings.enableDesktopNotification && Notification.isSupported() && !signal.aborted) {
          new Notification({
            title: 'Sextant · 协同结论已就绪',
            body: `「${savedSession.title}」已完成 ${payload.totalRounds} 轮协同与总判。`
          }).show();
        }

        return { ok: true, session: savedSession, summaries };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        activeAbortController = null;
      }
    }
  );

  ipcMain.handle(
    'sextant:rejudgeSession',
    async (_evt, payload: { sessionId: string; judgeAgentId: string }) => {
      const session = loadSessionById(payload.sessionId);
      if (!session) return { ok: false, error: '找不到该会话记录' };

      if (activeAbortController) activeAbortController.abort();
      activeAbortController = new AbortController();
      const signal = activeAbortController.signal;

      const providers = loadProviders();
      const providersById = Object.fromEntries(providers.map((p) => [p.id, p]));
      const agents = loadAgents(providers);
      const agentsById = Object.fromEntries(agents.map((a) => [a.id, a]));
      const playbooks = loadPlaybooks();
      const playbook = playbooks.find((p) => p.id === session.playbookId) || playbooks[0];

      const participants = session.participantIds
        .map((id) => agentsById[id])
        .filter((a): a is AgentMember => Boolean(a));
      const judge = agentsById[payload.judgeAgentId];
      if (!judge) return { ok: false, error: '找不到指定的总判参谋' };

      const orchestrator = new SextantOrchestrator();
      const runId = `rejudge_${Date.now()}`;

      try {
        const verdict = await orchestrator.runJudgeOnly({
          question: session.question,
          attachments: session.attachments,
          playbook,
          participants,
          judge,
          providersById,
          rounds: session.rounds,
          injectedContext: formatMemoryForInjection(loadMemoryProfile()),
          signal,
          events: {
            onStage: (info) => emitRunEvent({ runId, type: 'stage', ...info }),
            onVerdictUpdate: (v) => emitRunEvent({ runId, type: 'verdict', verdict: v })
          }
        });

        const updated: SessionRecord = {
          ...session,
          judgeAgentId: judge.id,
          updatedAt: new Date().toISOString(),
          verdict,
          totalUsage: {
            inputTokens: session.totalUsage.inputTokens + verdict.usage.inputTokens,
            outputTokens: session.totalUsage.outputTokens + verdict.usage.outputTokens,
            estimatedCostUsd: session.totalUsage.estimatedCostUsd + verdict.usage.estimatedCostUsd
          }
        };
        const summaries = saveSession(updated);
        return { ok: true, session: updated, summaries };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        activeAbortController = null;
      }
    }
  );
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
