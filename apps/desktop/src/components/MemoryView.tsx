import React, { useEffect, useState } from 'react';
import {
  MEMORY_EXTRACTION_PROMPT_EN,
  MEMORY_EXTRACTION_PROMPT_ZH,
  type MemoryProfile
} from '@sextant/core';
import {
  Brain,
  CheckCircle2,
  Copy,
  FileUp,
  PlusCircle,
  Sparkles,
  Trash2
} from 'lucide-react';
import { t, type Lang } from '../i18n.js';

interface MemoryViewProps {
  lang: Lang;
  memory: MemoryProfile;
  onMemoryChange: (next: MemoryProfile) => void;
  onToast: (msg: string) => void;
}

const SOURCE_OPTIONS_ZH = [
  'ChatGPT 记忆报告',
  'Gemini 记忆报告',
  'Claude 记忆报告',
  'DeepSeek 记忆报告',
  '手动补充更新'
];

const SOURCE_OPTIONS_EN = [
  'ChatGPT Memory Report',
  'Gemini Memory Report',
  'Claude Memory Report',
  'DeepSeek Memory Report',
  'Manual Update'
];

export const MemoryView: React.FC<MemoryViewProps> = ({
  lang,
  memory,
  onMemoryChange,
  onToast
}) => {
  const [summaryDraft, setSummaryDraft] = useState(memory.coreSummary || '');
  const [reportText, setReportText] = useState('');
  const [reportSource, setReportSource] = useState(
    lang === 'en-US' ? SOURCE_OPTIONS_EN[0] : SOURCE_OPTIONS_ZH[0]
  );
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportTitle, setReportTitle] = useState('');
  const [busyMode, setBusyMode] = useState<'import' | 'compact' | null>(null);

  useEffect(() => {
    setSummaryDraft(memory.coreSummary || '');
  }, [memory.coreSummary]);

  const extractionPrompt = lang === 'en-US' ? MEMORY_EXTRACTION_PROMPT_EN : MEMORY_EXTRACTION_PROMPT_ZH;
  const sourceOptions = lang === 'en-US' ? SOURCE_OPTIONS_EN : SOURCE_OPTIONS_ZH;

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(extractionPrompt);
    onToast(
      lang === 'en-US'
        ? 'Copied extraction prompt! Send it to ChatGPT / Gemini to generate your report.'
        : '已复制记忆提取提示词！直接发给 ChatGPT / Gemini，再把结果粘贴到下方即可。'
    );
  };

  const handleToggleEnabled = async () => {
    const saved = await window.sextant.saveMemory({
      ...memory,
      coreSummary: summaryDraft,
      enabled: !memory.enabled
    });
    onMemoryChange(saved);
    onToast(
      saved.enabled
        ? lang === 'en-US'
          ? 'Personal memory injection enabled'
          : '已开启个人记忆注入'
        : lang === 'en-US'
          ? 'Personal memory injection paused'
          : '已暂停个人记忆注入'
    );
  };

  const handlePickFile = async () => {
    const res = await window.sextant.pickMemoryFile();
    if (res?.ok && res.content) {
      setReportText((prev) => (prev.trim() ? `${prev.trim()}\n\n${res.content}` : res.content));
      if (!reportTitle.trim() && res.name) {
        setReportTitle(res.name.replace(/\.[^.]+$/, ''));
      }
      onToast(
        lang === 'en-US' ? `Loaded file: ${res.name}` : `已读取文件：${res.name}`
      );
    }
  };

  const handleImport = async (mode: 'append' | 'ai_merge') => {
    if (!reportText.trim()) {
      onToast(
        lang === 'en-US'
          ? 'Please paste or upload a memory report first'
          : '请先粘贴或导入外部 AI 生成的记忆报告'
      );
      return;
    }
    setBusyMode('import');
    try {
      const res = await window.sextant.importMemoryReport({
        title: reportTitle.trim() || `${reportSource} (${reportDate})`,
        source: reportSource,
        date: reportDate || new Date().toISOString().slice(0, 10),
        content: reportText.trim(),
        mode
      });
      if (res?.ok && res.memory) {
        onMemoryChange(res.memory);
        setReportText('');
        setReportTitle('');
        onToast(
          mode === 'ai_merge'
            ? lang === 'en-US'
              ? `Merged into memory profile via ${res.mergedBy || 'AI'}`
              : `已通过 ${res.mergedBy || 'AI'} 智能去重融合并更新记忆！`
            : lang === 'en-US'
              ? 'Appended report to memory timeline & profile'
              : '已带时间戳存入个人记忆并立即生效！'
        );
      } else if (res?.error) {
        onToast(res.error);
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleSaveManualSummary = async () => {
    const saved = await window.sextant.saveMemory({
      ...memory,
      coreSummary: summaryDraft
    });
    onMemoryChange(saved);
    onToast(lang === 'en-US' ? 'Saved core memory profile' : '已保存核心长期记忆');
  };

  const handleCompact = async () => {
    if (!summaryDraft.trim()) return;
    // Save any unsaved edits first
    if (summaryDraft !== memory.coreSummary) {
      const preSaved = await window.sextant.saveMemory({ ...memory, coreSummary: summaryDraft });
      onMemoryChange(preSaved);
    }
    setBusyMode('compact');
    try {
      const res = await window.sextant.compactMemoryWithAI();
      if (res?.ok && res.memory) {
        onMemoryChange(res.memory);
        onToast(
          lang === 'en-US'
            ? `Compacted memory via ${res.mergedBy || 'AI'}`
            : `已用 ${res.mergedBy || 'AI'} 完成去重精简！`
        );
      } else if (res?.error) {
        onToast(res.error);
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleDeleteTimeline = async (id: string) => {
    const saved = await window.sextant.saveMemory({
      ...memory,
      coreSummary: summaryDraft,
      timeline: memory.timeline.filter((e) => e.id !== id)
    });
    onMemoryChange(saved);
    onToast(lang === 'en-US' ? 'Removed timeline record' : '已删除该条时间线归档');
  };

  const charCount = summaryDraft.trim().length;
  const estTokens = Math.ceil(charCount * 1.05);
  const summaryDirty = summaryDraft !== (memory.coreSummary || '');

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1>{t(lang, 'memoryTitle')}</h1>
            <p>{t(lang, 'memorySub')}</p>
          </div>
          <div className="row-gap">
            <button
              type="button"
              className={`search-toggle ${memory.enabled ? 'on' : ''}`}
              onClick={handleToggleEnabled}
            >
              <Brain size={13} />
              {memory.enabled
                ? lang === 'en-US'
                  ? 'Memory Injection: ON'
                  : '记忆注入：已开启'
                : lang === 'en-US'
                  ? 'Memory Injection: OFF'
                  : '记忆注入：已暂停'}
            </button>
          </div>
        </div>

        {/* Step 1: One-Click Extraction Prompt for ChatGPT / Gemini */}
        <div className="card setup-guide-card">
          <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>
                {lang === 'en-US'
                  ? 'Step 1 · Export Memory Report from ChatGPT / Gemini'
                  : '第 1 步 · 让以前的 ChatGPT / Gemini 吐出一份记忆报告'}
              </strong>
              <div className="field-hint" style={{ marginTop: 4 }}>
                {lang === 'en-US'
                  ? 'Copy this tailored prompt, send it to your previous AI chat, then paste the generated report into Step 2 below.'
                  : '点右侧按钮复制专属提取提示词，分别发给以前常聊的 ChatGPT / Gemini，再把对方生成的报告直接粘贴到下方即可。'}
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={handleCopyPrompt}>
              <Copy size={13} /> {t(lang, 'copyMemoryPrompt')}
            </button>
          </div>
          <details className="reasoning-box">
            <summary>
              {lang === 'en-US' ? 'Preview extraction prompt' : '展开查看记忆提取提示词正文'}
            </summary>
            <div className="reasoning-pre">{extractionPrompt}</div>
          </details>
        </div>

        {/* Step 2: Import / Feed Memory Report */}
        <div className="card form-stack">
          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div>
              <strong>
                {lang === 'en-US'
                  ? 'Step 2 · Feed / Update Memory Report'
                  : '第 2 步 · 喂入 / 更新记忆报告'}
              </strong>
              <div className="field-hint" style={{ marginTop: 3 }}>
                {lang === 'en-US'
                  ? 'Paste a report directly or import a .md / .txt / .docx / .pdf file. Every import is archived on your local timeline.'
                  : '直接粘贴文本，或导入 .md / .txt / .docx / .pdf 文件；每次更新都会自动带日期归档进本地时间线。'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              disabled={busyMode !== null}
              onClick={handlePickFile}
            >
              <FileUp size={13} /> {lang === 'en-US' ? 'Import File' : '从文件导入'}
            </button>
          </div>

          <div className="memory-meta-row">
            <div className="field">
              <label>{lang === 'en-US' ? 'Source' : '报告来源'}</label>
              <select
                value={reportSource}
                onChange={(e) => setReportSource(e.target.value)}
              >
                {sourceOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{lang === 'en-US' ? 'Date' : '时间节点'}</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{lang === 'en-US' ? 'Note / Title (Optional)' : '本次更新备注（可选）'}</label>
              <input
                value={reportTitle}
                placeholder={lang === 'en-US' ? 'e.g. Dec 2026 ChatGPT Sync' : '例如：2026年底 ChatGPT 记忆同步'}
                onChange={(e) => setReportTitle(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <textarea
              rows={7}
              value={reportText}
              disabled={busyMode !== null}
              onChange={(e) => setReportText(e.target.value)}
              placeholder={
                lang === 'en-US'
                  ? 'Paste the memory report generated by ChatGPT / Gemini / Claude here…'
                  : '把 ChatGPT / Gemini / Claude 生成的个人记忆报告完整粘贴到这里…'
              }
            />
          </div>

          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className="field-hint">
              {lang === 'en-US'
                ? 'AI Smart Merge deduplicates overlapping ChatGPT & Gemini facts and keeps newer dates (~¥0.01).'
                : '推荐：同时喂 ChatGPT 和 Gemini 两份报告时，用「AI 智能融合更新」会自动去重、以新日期为准并精简字数（约 ¥0.01）。'}
            </span>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyMode !== null || !reportText.trim()}
                onClick={() => handleImport('append')}
              >
                <PlusCircle size={14} />
                {lang === 'en-US' ? 'Append Directly (Free)' : '直接存入记忆（离线 ¥0）'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busyMode !== null || !reportText.trim()}
                onClick={() => handleImport('ai_merge')}
              >
                <Sparkles size={14} />
                {busyMode === 'import'
                  ? lang === 'en-US'
                    ? 'Merging...'
                    : 'AI 正在融合去重...'
                  : lang === 'en-US'
                    ? 'AI Smart Merge & Update'
                    : 'AI 智能融合更新'}
              </button>
            </div>
          </div>
        </div>

        {/* Step 3: Current Living Core Summary (Editable) */}
        <div className="card form-stack">
          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div>
              <strong>
                {lang === 'en-US'
                  ? 'Active Core Memory Profile (Injected into Councils)'
                  : '当前生效的核心个人画像（开会时按需注入给参谋与总判）'}
              </strong>
              <div className="field-hint" style={{ marginTop: 3 }}>
                {lang === 'en-US'
                  ? `${charCount.toLocaleString()} chars (~${estTokens.toLocaleString()} tokens). Only applied when your question relates to personal decisions — objective topics are never forced.`
                  : `当前 ${charCount.toLocaleString()} 字（约 ${estTokens.toLocaleString()} tokens，每局多花不到 ¥0.01）。系统已加安全护栏：纯客观/宏观问题不会强行扯到你身上。`}
              </div>
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={busyMode !== null || !summaryDraft.trim()}
                onClick={handleCompact}
              >
                <Sparkles size={12} />
                {busyMode === 'compact'
                  ? lang === 'en-US'
                    ? 'Compacting...'
                    : '精简整理中...'
                  : lang === 'en-US'
                    ? 'AI Compact'
                    : 'AI 去重精简'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!summaryDirty}
                onClick={handleSaveManualSummary}
              >
                <CheckCircle2 size={12} /> {lang === 'en-US' ? 'Save Edits' : '保存手动修改'}
              </button>
            </div>
          </div>

          <div className="field">
            <textarea
              rows={10}
              value={summaryDraft}
              onChange={(e) => setSummaryDraft(e.target.value)}
              placeholder={
                lang === 'en-US'
                  ? 'No personal memory yet. Import your first report above or type your background directly here…'
                  : '还没有个人记忆画像。在上方粘贴旧 AI 的记忆报告点击更新，或者直接在这里手写你的背景与偏好…'
              }
            />
          </div>
        </div>

        {/* Step 4: Timeline Archive */}
        <div className="card form-stack">
          <div className="row-between">
            <strong>
              {lang === 'en-US'
                ? `Memory Update Timeline (${memory.timeline.length})`
                : `时间线记忆归档（共 ${memory.timeline.length} 条）`}
            </strong>
            <span className="field-hint">
              {lang === 'en-US' ? '100% stored locally on your device' : '100% 仅保存在你本机硬盘'}
            </span>
          </div>

          {memory.timeline.length === 0 ? (
            <div className="field-hint">
              {lang === 'en-US'
                ? 'No timeline entries yet. Imported reports and saved Sextant verdicts will appear here chronologically.'
                : '暂无时间线记录。以后每次导入旧 AI 报告，或在会议结果页点「记入记忆」，都会按日期沉淀在这里。'}
            </div>
          ) : (
            <div className="memory-timeline-list">
              {memory.timeline.map((entry) => (
                <div key={entry.id} className="memory-timeline-item">
                  <div className="row-between" style={{ gap: 8 }}>
                    <div className="row-gap" style={{ flexWrap: 'wrap' }}>
                      <span className="status-chip status-done">{entry.date}</span>
                      <span className="status-chip">{entry.source}</span>
                      <strong style={{ fontSize: 13 }}>{entry.title}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      title={lang === 'en-US' ? 'Delete record' : '删除该记录'}
                      onClick={() => handleDeleteTimeline(entry.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <details className="reasoning-box" style={{ marginTop: 8 }}>
                    <summary>
                      {lang === 'en-US'
                        ? `View full content (${entry.content.length} chars)`
                        : `展开查看原文（${entry.content.length} 字）`}
                    </summary>
                    <div className="reasoning-pre">{entry.content}</div>
                  </details>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
