import React, { useState } from 'react';
import {
  AGENT_COLORS,
  PROVIDER_PRESETS,
  type AgentMember,
  type ProviderAccount
} from '@sextant/core';
import { Edit3, Globe, Plus, Trash2, X } from 'lucide-react';
import { t, type Lang } from '../i18n.js';

interface AdvisorsViewProps {
  lang: Lang;
  providers: ProviderAccount[];
  agents: AgentMember[];
  onSaveAgents: (next: AgentMember[]) => Promise<void>;
  onToast: (msg: string) => void;
}

export const AdvisorsView: React.FC<AdvisorsViewProps> = ({
  lang,
  providers,
  agents,
  onSaveAgents,
  onToast
}) => {
  const [editing, setEditing] = useState<AgentMember | null>(null);

  const providersById = Object.fromEntries(providers.map((p) => [p.id, p]));

  const openCreateModal = () => {
    const firstReady =
      providers.find((p) => p.presetId === 'ollama' || p.apiKey.trim()) || providers[0];
    if (!firstReady) return;
    setEditing({
      id: `agent_${Date.now()}`,
      name: lang === 'en-US' ? `Advisor #${agents.length + 1}` : `自定义参谋 #${agents.length + 1}`,
      providerId: firstReady.id,
      model: firstReady.defaultModel,
      color: AGENT_COLORS[agents.length % AGENT_COLORS.length],
      roleTitle: lang === 'en-US' ? 'Domain Specialist' : '专项顾问',
      systemPersona: '',
      temperature: 0.4,
      maxOutputTokens: 4096,
      enableWebSearch: firstReady.supportsNativeSearch,
      isAutoDefault: false
    });
  };

  const handleSaveModal = async () => {
    if (!editing || !editing.name.trim()) return;
    const exists = agents.some((a) => a.id === editing.id);
    const next = exists
      ? agents.map((a) => (a.id === editing.id ? editing : a))
      : [...agents, editing];
    await onSaveAgents(next);
    setEditing(null);
    onToast(lang === 'en-US' ? 'AI Advisor saved' : 'AI 参谋已保存');
  };

  const handleDelete = async (id: string) => {
    const next = agents.filter((a) => a.id !== id);
    await onSaveAgents(next);
    onToast(lang === 'en-US' ? 'AI Advisor removed' : '已移除该参谋');
  };

  const editingProvider = editing ? providersById[editing.providerId] : null;
  const editingPreset = editingProvider
    ? PROVIDER_PRESETS[editingProvider.presetId] || PROVIDER_PRESETS.custom
    : null;

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1>{t(lang, 'advisorsTitle')}</h1>
            <p>{t(lang, 'advisorsSub')}</p>
          </div>
          <button className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={14} /> {t(lang, 'addAdvisor')}
          </button>
        </div>

        <div className="cards-grid-3">
          {agents.map((a) => {
            const prov = providersById[a.providerId];
            const ready = prov && (prov.presetId === 'ollama' || Boolean(prov.apiKey.trim()));
            return (
              <div key={a.id} className="card form-stack" style={{ gap: 9 }}>
                <div className="row-between">
                  <div className="row-gap">
                    <span className="agent-dot" style={{ background: a.color, width: 12, height: 12 }} />
                    <strong>{a.name}</strong>
                  </div>
                  <div className="row-gap">
                    <button className="btn-icon" onClick={() => setEditing({ ...a })} title="Edit">
                      <Edit3 size={14} />
                    </button>
                    {agents.length > 1 && (
                      <button className="btn-icon" onClick={() => handleDelete(a.id)} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="row-gap">
                  <span className="turn-model-tag">{a.model}</span>
                  <span className={`status-chip ${ready ? 'status-done' : 'status-error'}`}>
                    {ready
                      ? prov?.name
                      : lang === 'en-US'
                        ? 'Key Missing'
                        : '待填 API Key'}
                  </span>
                  {a.enableWebSearch && (
                    <span className="status-chip status-searching">
                      <Globe size={10} /> {lang === 'en-US' ? 'Search' : '联网'}
                    </span>
                  )}
                </div>

                <div className="field-hint">
                  <strong>{a.roleTitle || (lang === 'en-US' ? 'General Advisor' : '通用参谋')}</strong>
                  {a.systemPersona ? ` · ${a.systemPersona.slice(0, 72)}...` : ''}
                </div>
              </div>
            );
          })}
        </div>

        {/* Create / Edit Modal */}
        {editing && (
          <div className="modal-overlay" onClick={() => setEditing(null)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <strong>
                  {agents.some((a) => a.id === editing.id)
                    ? lang === 'en-US'
                      ? 'Edit AI Advisor'
                      : '编辑 AI 参谋'
                    : lang === 'en-US'
                      ? 'Create New AI Advisor'
                      : '新增 AI 参谋'}
                </strong>
                <button className="btn-icon" onClick={() => setEditing(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body form-stack">
                <div className="form-grid-2">
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Advisor Name' : '参谋名称'}</label>
                    <input
                      value={editing.name}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      placeholder="例如：风控红队 / GPT 战略军师"
                    />
                  </div>
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Role Title' : '头衔 / 专长标签'}</label>
                    <input
                      value={editing.roleTitle}
                      onChange={(e) => setEditing({ ...editing, roleTitle: e.target.value })}
                      placeholder="例如：行业情报调研 / 保守风控官"
                    />
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label>{lang === 'en-US' ? 'API Provider' : '绑定 API 供应商'}</label>
                    <select
                      value={editing.providerId}
                      onChange={(e) => {
                        const nextProv = providersById[e.target.value];
                        setEditing({
                          ...editing,
                          providerId: e.target.value,
                          model: nextProv ? nextProv.defaultModel : editing.model
                        });
                      }}
                    >
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {p.apiKey.trim() || p.presetId === 'ollama' ? '✓' : '(未填 Key)'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Model ID' : '模型 ID'}</label>
                    <input
                      value={editing.model}
                      list="edit_agent_models"
                      onChange={(e) => setEditing({ ...editing, model: e.target.value })}
                    />
                    <datalist id="edit_agent_models">
                      {(editingPreset?.suggestedModels || []).map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="field">
                  <label>{lang === 'en-US' ? 'Badge Color' : '标识颜色'}</label>
                  <div className="color-swatches">
                    {AGENT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-swatch ${editing.color === c ? 'active' : ''}`}
                        style={{ background: c }}
                        onClick={() => setEditing({ ...editing, color: c })}
                      />
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label>
                    {lang === 'en-US'
                      ? 'Custom Persona / Specialization Prompt (Optional)'
                      : '专属人设 / 专长提示词（可选，叠加在剧本 System Prompt 之上）'}
                  </label>
                  <textarea
                    rows={4}
                    value={editing.systemPersona}
                    onChange={(e) => setEditing({ ...editing, systemPersona: e.target.value })}
                    placeholder="例如：你擅长从财务回报、机会成本和最坏情况出发做冷静推演，特别警惕沉没成本和盲目乐观。"
                  />
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label>Temperature ({editing.temperature})</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="1.5"
                      value={editing.temperature}
                      onChange={(e) => setEditing({ ...editing, temperature: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label>Max Output Tokens</label>
                    <input
                      type="number"
                      step="256"
                      min="512"
                      max="16384"
                      value={editing.maxOutputTokens}
                      onChange={(e) =>
                        setEditing({ ...editing, maxOutputTokens: Number(e.target.value) || 4096 })
                      }
                    />
                  </div>
                </div>

                <label className="row-gap" style={{ cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editing.enableWebSearch}
                    onChange={(e) => setEditing({ ...editing, enableWebSearch: e.target.checked })}
                  />
                  <span>
                    {lang === 'en-US'
                      ? 'Allow this advisor to run web search when enabled in workspace'
                      : '允许该参谋在开启「联网实证」时自动联网查证资料'}
                  </span>
                </label>

                <div className="row-between" style={{ paddingTop: 8 }}>
                  <span />
                  <div className="row-gap">
                    <button className="btn btn-secondary" onClick={() => setEditing(null)}>
                      {lang === 'en-US' ? 'Cancel' : '取消'}
                    </button>
                    <button className="btn btn-primary" onClick={handleSaveModal}>
                      {t(lang, 'saveAll')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
