import React, { useEffect, useState } from 'react';
import {
  PROVIDER_PRESETS,
  type AppSettings,
  type ProviderAccount,
  type ProviderPresetId
} from '@sextant/core';
import { CheckCircle2, Eye, EyeOff, Globe, Layers, Plus, Trash2, Wifi } from 'lucide-react';
import { t, type Lang } from '../i18n.js';

interface ProvidersViewProps {
  lang: Lang;
  providers: ProviderAccount[];
  settings: AppSettings;
  onSaveProviders: (next: ProviderAccount[]) => Promise<void>;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onApplyOpenLuxTemplate: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  lang,
  providers,
  settings,
  onSaveProviders,
  onSaveSettings,
  onApplyOpenLuxTemplate,
  onToast
}) => {
  const [drafts, setDrafts] = useState<ProviderAccount[]>(providers);
  const [searchDraft, setSearchDraft] = useState(settings.searchConfig);
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [addPreset, setAddPreset] = useState<ProviderPresetId>('claude');

  useEffect(() => {
    setDrafts(providers);
  }, [providers]);

  useEffect(() => {
    setSearchDraft(settings.searchConfig);
  }, [settings.searchConfig]);

  const updateProvider = (id: string, patch: Partial<ProviderAccount>) => {
    setDrafts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleAddProvider = () => {
    const preset = PROVIDER_PRESETS[addPreset];
    const newProvider: ProviderAccount = {
      id: `provider_${addPreset}_${Date.now()}`,
      name: lang === 'en-US' ? preset.name : preset.nameZh,
      presetId: addPreset,
      protocol: preset.protocol,
      baseUrl: preset.defaultBaseUrl,
      apiKey: '',
      defaultModel: preset.defaultModel,
      availableModels: [...preset.suggestedModels],
      supportsNativeSearch: preset.supportsNativeSearch,
      enabled: true
    };
    setDrafts((prev) => [...prev, newProvider]);
  };

  const handleDeleteProvider = (id: string) => {
    setDrafts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleTest = async (p: ProviderAccount) => {
    setTestingId(p.id);
    try {
      const res = await window.sextant.testProvider(p);
      setTestResults((prev) => ({
        ...prev,
        [p.id]: res.ok
          ? { ok: true, msg: `OK (${res.latencyMs}ms): ${res.reply}` }
          : { ok: false, msg: res.error || 'Connection failed' }
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [p.id]: { ok: false, msg: err instanceof Error ? err.message : String(err) }
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveAll = async () => {
    await onSaveProviders(drafts);
    await onSaveSettings({ ...settings, searchConfig: searchDraft });
    onToast(lang === 'en-US' ? 'Providers & search settings saved' : 'API 供应商与联网设置已加密保存');
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1>{t(lang, 'providersTitle')}</h1>
            <p>{t(lang, 'providersSub')}</p>
          </div>
          <div className="row-gap">
            <select
              className="compact-select"
              value={addPreset}
              onChange={(e) => setAddPreset(e.target.value as ProviderPresetId)}
            >
              {(Object.keys(PROVIDER_PRESETS) as ProviderPresetId[]).map((pid) => (
                <option key={pid} value={pid}>
                  {lang === 'en-US' ? PROVIDER_PRESETS[pid].name : PROVIDER_PRESETS[pid].nameZh}
                </option>
              ))}
            </select>
            <button className="btn btn-secondary" onClick={handleAddProvider}>
              <Plus size={14} /> {t(lang, 'addProvider')}
            </button>
            <button className="btn btn-primary" onClick={handleSaveAll}>
              <CheckCircle2 size={14} /> {t(lang, 'saveAll')}
            </button>
          </div>
        </div>

        <div className="card setup-guide-card">
          <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="row-gap">
                <Layers size={15} />
                <strong>
                  {lang === 'en-US'
                    ? '¥0.2 / ¥0.5 Dual-Tier Quick Setup (OpenLux · openlux.ai)'
                    : '¥0.2 标准档 / ¥0.5 重大决策档 · OpenLux 三巨头 API 接入清单'}
                </strong>
              </div>
              <div className="field-hint" style={{ marginTop: 4 }}>
                {lang === 'en-US'
                  ? 'Base URL (api.openlux.ai/v1) and all 6 GPT+Gemini+Claude advisors are pre-wired. Create 3 locked low-cost group keys on openlux.ai ($1 min top-up) and paste them below.'
                  : '接口地址（api.openlux.ai/v1）与 GPT + Gemini + Claude 双档 6 位参谋已全部预配好！在 openlux.ai 充 $1（约 ¥6.7）起即可试水，建议按下方 3 个低价分组各建 1 个 Key 防止跳贵线路（若建了默认 price 路由单 Key 也可 3 张卡片贴同一个 Key）。'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={onApplyOpenLuxTemplate}
            >
              <Layers size={12} /> {t(lang, 'applyPresetBtn')}
            </button>
          </div>
          <div className="setup-slot-pills">
            {[
              {
                id: 'provider_openlux_gpt',
                label: '1. Codex-Gpt-1 分组 Key',
                models: 'GPT-6.2 Sol (¥0.2) + GPT-6.3 Astra (¥0.5)'
              },
              {
                id: 'provider_openlux_gemini',
                label: '2. Discounted-Gemini-2 分组 Key',
                models: 'Gemini 4 Hydrogen (¥0.2) + Gemini 4 Carbon (¥0.5)'
              },
              {
                id: 'provider_openlux_claude',
                label: '3. Kiro-Claude-1 分组 Key',
                models: 'Claude Sonnet 5.5 (¥0.2总判) + Opus 5.5 (¥0.5总判)'
              }
            ].map((slot) => {
              const found = drafts.find((d) => d.id === slot.id);
              const done = Boolean(found && found.apiKey.trim());
              return (
                <div key={slot.id} className={`setup-slot-pill ${done ? 'done' : ''}`}>
                  <span className="setup-slot-status">{done ? '✓' : '○'}</span>
                  <div>
                    <div className="setup-slot-title">{slot.label}</div>
                    <div className="setup-slot-sub">{slot.models}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="cards-grid-2">
          {drafts.map((p) => {
            const preset = PROVIDER_PRESETS[p.presetId] || PROVIDER_PRESETS.custom;
            const tr = testResults[p.id];
            const isKeyVisible = Boolean(visibleKeys[p.id]);
            const configured = p.presetId === 'ollama' || Boolean(p.apiKey.trim());

            return (
              <div key={p.id} className="card form-stack">
                <div className="row-between">
                  <div className="row-gap">
                    <span className="agent-dot" style={{ background: preset.defaultColor }} />
                    <strong>{p.name}</strong>
                    {configured && (
                      <span className="status-chip status-done">
                        {lang === 'en-US' ? 'Ready' : '已配置'}
                      </span>
                    )}
                    {p.supportsNativeSearch && (
                      <span className="status-chip status-searching">
                        <Globe size={10} /> {lang === 'en-US' ? 'Native Search' : '原生联网'}
                      </span>
                    )}
                  </div>
                  <div className="row-gap">
                    <button
                      className="btn btn-sm btn-secondary"
                      disabled={testingId === p.id}
                      onClick={() => handleTest(p)}
                    >
                      <Wifi size={12} /> {testingId === p.id ? t(lang, 'testing') : t(lang, 'testConn')}
                    </button>
                    {drafts.length > 1 && (
                      <button
                        className="btn-icon"
                        title="Delete"
                        onClick={() => handleDeleteProvider(p.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Display Name' : '显示名称'}</label>
                    <input
                      value={p.name}
                      onChange={(e) => updateProvider(p.id, { name: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Protocol' : '接口协议'}</label>
                    <select
                      value={p.protocol}
                      onChange={(e) =>
                        updateProvider(p.id, { protocol: e.target.value as ProviderAccount['protocol'] })
                      }
                    >
                      <option value="openai-compatible">OpenAI Compatible</option>
                      <option value="gemini-native">Google Gemini Native</option>
                      <option value="anthropic-native">Anthropic Claude Native</option>
                    </select>
                  </div>
                </div>

                {p.groupHint && (
                  <div className="provider-group-hint">
                    {p.groupHint}
                  </div>
                )}

                <div className="field">
                  <label>API Key</label>
                  <div className="row-gap">
                    <input
                      type={isKeyVisible ? 'text' : 'password'}
                      value={p.apiKey}
                      placeholder={lang === 'en-US' ? preset.keyHint : preset.keyHintZh}
                      onChange={(e) => updateProvider(p.id, { apiKey: e.target.value })}
                    />
                    <button
                      className="btn btn-sm btn-ghost"
                      type="button"
                      onClick={() =>
                        setVisibleKeys((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                      }
                    >
                      {isKeyVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label>Base URL</label>
                    <input
                      value={p.baseUrl}
                      onChange={(e) => updateProvider(p.id, { baseUrl: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>{lang === 'en-US' ? 'Default Model' : '默认模型'}</label>
                    <input
                      value={p.defaultModel}
                      list={`models_${p.id}`}
                      onChange={(e) => updateProvider(p.id, { defaultModel: e.target.value })}
                    />
                    <datalist id={`models_${p.id}`}>
                      {(p.availableModels?.length ? p.availableModels : preset.suggestedModels).map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {tr && (
                  <div className={`field-hint ${tr.ok ? 'test-result-ok' : 'test-result-err'}`}>
                    {tr.ok ? '✅ ' : '❌ '}
                    {tr.msg}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Dual-Track Web Search Settings */}
        <div className="card form-stack">
          <div>
            <strong>{t(lang, 'searchSectionTitle')}</strong>
            <div className="field-hint" style={{ marginTop: 3 }}>
              {t(lang, 'searchSectionDesc')}
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label>{lang === 'en-US' ? 'Search Mode' : '联网模式'}</label>
              <select
                value={searchDraft.mode}
                onChange={(e) =>
                  setSearchDraft({ ...searchDraft, mode: e.target.value as AppSettings['searchConfig']['mode'] })
                }
              >
                <option value="dual_track">
                  {lang === 'en-US' ? 'Dual-Track (Native + Fallback Search)' : '双轨模式（原生联网 + 非原生模型兜底搜索）'}
                </option>
                <option value="native_only">
                  {lang === 'en-US' ? 'Native Provider Search Only' : '仅用厂商原生联网'}
                </option>
              </select>
            </div>
            <div className="field">
              <label>{lang === 'en-US' ? 'Fallback Engine (for DeepSeek / Claude / Ollama)' : '兜底搜索引擎（供 DeepSeek / Claude / Ollama 使用）'}</label>
              <select
                value={searchDraft.fallbackEngine}
                onChange={(e) =>
                  setSearchDraft({
                    ...searchDraft,
                    fallbackEngine: e.target.value as AppSettings['searchConfig']['fallbackEngine']
                  })
                }
              >
                <option value="duckduckgo">DuckDuckGo（免 Key 免费网页检索）</option>
                <option value="tavily">Tavily Search API（每月 1000 次免费，精度更高）</option>
                <option value="none">{lang === 'en-US' ? 'Disabled' : '关闭兜底搜索'}</option>
              </select>
            </div>
          </div>

          {searchDraft.fallbackEngine === 'tavily' && (
            <div className="field">
              <label>Tavily API Key (app.tavily.com)</label>
              <input
                type="password"
                value={searchDraft.tavilyApiKey}
                placeholder="tvly-..."
                onChange={(e) => setSearchDraft({ ...searchDraft, tavilyApiKey: e.target.value })}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
