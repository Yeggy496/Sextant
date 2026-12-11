import React, { useEffect, useState } from 'react';
import type { Playbook, PlaybookTopology } from '@sextant/core';
import { Copy, Download, Save, Trash2, Upload } from 'lucide-react';
import { t, type Lang } from '../i18n.js';

interface PlaybooksViewProps {
  lang: Lang;
  playbooks: Playbook[];
  onSavePlaybooks: (next: Playbook[]) => Promise<void>;
  onReloadPlaybooks: (next: Playbook[]) => void;
  onToast: (msg: string) => void;
}

export const PlaybooksView: React.FC<PlaybooksViewProps> = ({
  lang,
  playbooks,
  onSavePlaybooks,
  onReloadPlaybooks,
  onToast
}) => {
  const [selectedId, setSelectedId] = useState<string>(playbooks[0]?.id || 'collaborate');
  const [draft, setDraft] = useState<Playbook | null>(playbooks[0] || null);

  useEffect(() => {
    const found = playbooks.find((p) => p.id === selectedId) || playbooks[0] || null;
    setDraft(found ? structuredClone(found) : null);
  }, [selectedId, playbooks]);

  const handleSave = async () => {
    if (!draft) return;
    const next = playbooks.map((p) => (p.id === draft.id ? draft : p));
    await onSavePlaybooks(next);
    onToast(lang === 'en-US' ? 'Playbook saved' : '剧本已保存');
  };

  const handleClone = async () => {
    if (!draft) return;
    const copy: Playbook = {
      ...structuredClone(draft),
      id: `${draft.id}_custom_${Date.now()}`,
      name: `${draft.name} (自定义)`,
      nameEn: `${draft.nameEn} (Custom)`,
      builtIn: false
    };
    const next = [...playbooks, copy];
    await onSavePlaybooks(next);
    setSelectedId(copy.id);
    onToast(lang === 'en-US' ? 'Duplicated playbook' : '已复制派生新剧本');
  };

  const handleDelete = async () => {
    if (!draft || draft.builtIn) return;
    const next = playbooks.filter((p) => p.id !== draft.id);
    await onSavePlaybooks(next);
    setSelectedId(next[0]?.id || '');
    onToast(lang === 'en-US' ? 'Playbook deleted' : '已删除自定义剧本');
  };

  const handleExport = async () => {
    if (!draft) return;
    const res = await window.sextant.exportPlaybookYaml(draft);
    if (res?.ok) {
      onToast(lang === 'en-US' ? 'Exported YAML playbook' : '已导出 YAML 剧本文件');
    }
  };

  const handleImport = async () => {
    try {
      const res = await window.sextant.importPlaybookYaml();
      if (res?.ok && res.playbooks) {
        onReloadPlaybooks(res.playbooks);
        setSelectedId(res.playbook.id);
        onToast(lang === 'en-US' ? `Imported playbook: ${res.playbook.name}` : `已导入剧本：${res.playbook.name}`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导入失败');
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1>{t(lang, 'playbooksTitle')}</h1>
            <p>{t(lang, 'playbooksSub')}</p>
          </div>
          <div className="row-gap">
            <button className="btn btn-secondary" onClick={handleImport}>
              <Upload size={14} /> {t(lang, 'importYaml')}
            </button>
            <button className="btn btn-secondary" onClick={handleExport} disabled={!draft}>
              <Download size={14} /> {t(lang, 'exportYaml')}
            </button>
            <button className="btn btn-secondary" onClick={handleClone} disabled={!draft}>
              <Copy size={14} /> {t(lang, 'clonePlaybook')}
            </button>
            <button className="btn btn-primary" onClick={handleSave} disabled={!draft}>
              <Save size={14} /> {t(lang, 'savePlaybook')}
            </button>
          </div>
        </div>

        <div className="playbook-layout">
          <div className="playbook-list">
            {playbooks.map((pb) => (
              <button
                key={pb.id}
                className={`playbook-list-item ${pb.id === selectedId ? 'active' : ''}`}
                onClick={() => setSelectedId(pb.id)}
              >
                <div className="row-between">
                  <strong>{lang === 'en-US' ? pb.nameEn : pb.name}</strong>
                  <span className="turn-model-tag">{pb.defaultRounds}R</span>
                </div>
                <div className="field-hint" style={{ marginTop: 4 }}>
                  {lang === 'en-US' ? pb.descriptionEn : pb.description}
                </div>
              </button>
            ))}
          </div>

          {draft && (
            <div className="card form-stack">
              <div className="row-between">
                <strong>{lang === 'en-US' ? draft.nameEn : draft.name}</strong>
                {!draft.builtIn && (
                  <button className="btn btn-sm btn-danger-ghost" onClick={handleDelete}>
                    <Trash2 size={13} /> {t(lang, 'deletePlaybook')}
                  </button>
                )}
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label>{lang === 'en-US' ? 'Name (ZH)' : '剧本名称'}</label>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>{lang === 'en-US' ? 'Topology' : '多 AI 通信拓扑'}</label>
                  <select
                    value={draft.topology}
                    onChange={(e) => setDraft({ ...draft, topology: e.target.value as PlaybookTopology })}
                  >
                    <option value="parallel_broadcast">{t(lang, 'parallelTopology')}</option>
                    <option value="sequential_roundtable">{t(lang, 'sequentialTopology')}</option>
                  </select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label>{lang === 'en-US' ? 'Default Rounds (1-10)' : '默认轮数（1-10）'}</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={draft.defaultRounds}
                    onChange={(e) => setDraft({ ...draft, defaultRounds: Number(e.target.value) || 3 })}
                  />
                </div>
                <div className="field">
                  <label>{lang === 'en-US' ? 'Recommended Max Chars / Turn' : '单轮建议字数上限（硬上限 3000）'}</label>
                  <input
                    type="number"
                    min={500}
                    max={3000}
                    step={100}
                    value={draft.maxCharsPerTurn}
                    onChange={(e) => setDraft({ ...draft, maxCharsPerTurn: Number(e.target.value) || 2000 })}
                  />
                </div>
              </div>

              <label className="row-gap" style={{ cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={draft.anonymizeJudge}
                  onChange={(e) => setDraft({ ...draft, anonymizeJudge: e.target.checked })}
                />
                <span>
                  {lang === 'en-US'
                    ? 'Randomly anonymize participants (A/B/C...) before sending to Judge'
                    : '终判匿名双盲：随机将参谋隐名为 A/B/C… 消除品牌与位置偏见'}
                </span>
              </label>

              <div className="field">
                <label>System Prompt（系统底层铁律，支持 {'{{maxChars}}'}）</label>
                <textarea
                  rows={5}
                  value={draft.prompts.systemBase}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, systemBase: e.target.value } })
                  }
                />
              </div>

              <div className="field">
                <label>第 1 轮模板（支持 {'{{question}}'}, {'{{totalRounds}}'}, {'{{stanceInstruction}}'}）</label>
                <textarea
                  rows={5}
                  value={draft.prompts.round1}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, round1: e.target.value } })
                  }
                />
              </div>

              <div className="field">
                <label>中间轮模板（支持 {'{{peerOutputs}}'}, {'{{gapsSection}}'}, {'{{round}}'}, {'{{totalRounds}}'}）</label>
                <textarea
                  rows={5}
                  value={draft.prompts.middleRound}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, middleRound: e.target.value } })
                  }
                />
              </div>

              <div className="field">
                <label>最终收口轮模板（支持 {'{{peerOutputs}}'}, {'{{round}}'}, {'{{totalRounds}}'}）</label>
                <textarea
                  rows={4}
                  value={draft.prompts.finalRound}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, finalRound: e.target.value } })
                  }
                />
              </div>

              <div className="field">
                <label>总判 System Prompt</label>
                <textarea
                  rows={4}
                  value={draft.prompts.judgeSystem}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, judgeSystem: e.target.value } })
                  }
                />
              </div>

              <div className="field">
                <label>总判 User Prompt（支持 {'{{question}}'}, {'{{transcript}}'}, {'{{participantLabels}}'}）</label>
                <textarea
                  rows={5}
                  value={draft.prompts.judgeUser}
                  onChange={(e) =>
                    setDraft({ ...draft, prompts: { ...draft.prompts, judgeUser: e.target.value } })
                  }
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
