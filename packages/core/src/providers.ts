import { estimateCostUsd } from './presets.js';
import type {
  ChatMessage,
  ChatMessagePart,
  Citation,
  ProviderAccount,
  StreamCallParams,
  StreamCallResult,
  TokenUsage
} from './types.js';

export function normalizeChatCompletionsUrl(baseUrl: string): string {
  const trimmed = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://api.openai.com/v1/chat/completions';
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

export function normalizeOpenAIResponsesUrl(baseUrl: string): string {
  const trimmed = (baseUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed.replace(/\/chat\/completions$/, '/responses');
  }
  if (trimmed.endsWith('/responses')) return trimmed;
  return `${trimmed}/responses`;
}

function estimateTokensFallback(text: string): number {
  if (!text) return 0;
  // Rough blended estimate for CJK + English
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const nonCjk = text.length - cjk;
  return Math.ceil(cjk * 1.1 + nonCjk / 3.8);
}

function messageTextLength(messages: ChatMessage[]): string {
  return messages
    .map((m) =>
      typeof m.content === 'string'
        ? m.content
        : m.content.map((p) => (p.type === 'text' ? p.text || '' : '')).join('\n')
    )
    .join('\n');
}

function dedupeCitations(list: Citation[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const c of list) {
    if (!c.url || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}

function toOpenAIMessageContent(content: string | ChatMessagePart[]) {
  if (typeof content === 'string') return content;
  return content.map((part) => {
    if (part.type === 'image' && part.dataUrl) {
      return {
        type: 'image_url',
        image_url: { url: part.dataUrl }
      };
    }
    return { type: 'text', text: part.text || '' };
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

/**
 * OpenAI Responses API adapter (used when OpenAI native web_search is enabled).
 * Falls back cleanly to /chat/completions if the endpoint rejects /responses.
 */
async function tryStreamOpenAIResponses(params: StreamCallParams): Promise<StreamCallResult | null> {
  const { provider, model, messages, maxOutputTokens, signal, onDelta } = params;
  const endpoint = normalizeOpenAIResponsesUrl(provider.baseUrl);
  const start = Date.now();

  const systemParts = messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .filter(Boolean);

  const inputItems = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      if (typeof m.content === 'string') {
        return { role: m.role, content: m.content };
      }
      return {
        role: m.role,
        content: m.content.map((p) =>
          p.type === 'image' && p.dataUrl
            ? { type: 'input_image', image_url: p.dataUrl }
            : { type: 'input_text', text: p.text || '' }
        )
      };
    });

  const body: Record<string, unknown> = {
    model,
    input: inputItems,
    tools: [{ type: 'web_search_preview' }],
    stream: true
  };
  if (systemParts.length > 0) {
    body.instructions = systemParts.join('\n\n');
  }
  if (maxOutputTokens && maxOutputTokens > 0) {
    body.max_output_tokens = maxOutputTokens;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.apiKey.trim()}`
    },
    body: JSON.stringify(body),
    signal
  });

  // If proxy or endpoint doesn't support /responses or web_search_preview, signal fallback
  if (res.status === 404 || res.status === 400 || res.status === 422) {
    return null;
  }
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => res.statusText);
    throw new Error(`${provider.name} Responses API error (HTTP ${res.status}): ${txt}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  const citations: Citation[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  const handleLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const evt = JSON.parse(payload);
      let changed = false;
      if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
        content += evt.delta;
        changed = true;
      } else if (evt.type === 'response.reasoning_summary_text.delta' && typeof evt.delta === 'string') {
        reasoning += evt.delta;
        changed = true;
      } else if (evt.type === 'response.output_text.annotation.added' && evt.annotation?.url) {
        citations.push({
          title: evt.annotation.title || evt.annotation.url,
          url: evt.annotation.url,
          source: 'native'
        });
        changed = true;
      } else if (evt.type === 'response.completed' && evt.response?.usage) {
        inputTokens = evt.response.usage.input_tokens || 0;
        outputTokens = evt.response.usage.output_tokens || 0;
      }
      if (changed && onDelta) {
        onDelta({ reasoning, content, citations: dedupeCitations(citations) });
      }
    } catch {
      // ignore partial chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const l of lines) handleLine(l);
  }
  if (buffer.trim()) handleLine(buffer);

  if (!inputTokens) inputTokens = estimateTokensFallback(messageTextLength(messages));
  if (!outputTokens) outputTokens = estimateTokensFallback(content + reasoning);

  return {
    reasoning,
    content,
    citations: dedupeCitations(citations),
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens, provider.presetId)
    },
    latencyMs: Date.now() - start
  };
}

/**
 * OpenAI-Compatible SSE adapter (OpenAI, Zhipu GLM, DeepSeek, OpenRouter, Ollama, Custom).
 */
async function streamOpenAICompatible(params: StreamCallParams): Promise<StreamCallResult> {
  const { provider, model, messages, temperature, maxOutputTokens, enableWebSearch, signal, onDelta } = params;

  // Prefer OpenAI Responses API when native web_search is requested on official OpenAI
  if (provider.presetId === 'openai' && enableWebSearch && provider.supportsNativeSearch) {
    const responsesResult = await tryStreamOpenAIResponses(params);
    if (responsesResult) return responsesResult;
  }

  const start = Date.now();
  const endpoint = normalizeChatCompletionsUrl(provider.baseUrl);
  const isReasoningModel = /reasoner|^o[134]|deepseek-r1/i.test(model);

  const body: Record<string, unknown> = {
    model,
    messages: messages.map((m) => ({
      role: m.role,
      content: toOpenAIMessageContent(m.content)
    })),
    stream: true
  };

  if (!isReasoningModel && typeof temperature === 'number') {
    body.temperature = temperature;
  }
  if (maxOutputTokens && maxOutputTokens > 0) {
    body.max_tokens = maxOutputTokens;
  }
  if (provider.presetId !== 'zhipu' && provider.presetId !== 'ollama') {
    body.stream_options = { include_usage: true };
  }

  // Zhipu BigModel native web_search tool
  if (provider.presetId === 'zhipu' && enableWebSearch) {
    body.tools = [
      {
        type: 'web_search',
        web_search: {
          enable: true,
          search_result: true
        }
      }
    ];
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  const key = (provider.apiKey || '').trim();
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  } else if (provider.presetId === 'ollama') {
    headers.Authorization = 'Bearer ollama';
  }
  if (provider.presetId === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/Yeggy496/Sextant';
    headers['X-Title'] = 'Sextant';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal
  });

  if (!response.ok) {
    let errText = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      errText = errJson?.error?.message || JSON.stringify(errJson);
    } catch {
      errText = await response.text().catch(() => response.statusText);
    }
    throw new Error(`${provider.name} API 请求失败 (HTTP ${response.status})：${errText}`);
  }

  if (!response.body) {
    throw new Error(`${provider.name} 未返回流式响应`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let reasoning = '';
  let content = '';
  const citations: Citation[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload);
      if (parsed.usage) {
        inputTokens = parsed.usage.prompt_tokens || parsed.usage.input_tokens || inputTokens;
        outputTokens = parsed.usage.completion_tokens || parsed.usage.output_tokens || outputTokens;
      }
      // Zhipu web_search citation array
      if (Array.isArray(parsed.web_search)) {
        for (const item of parsed.web_search) {
          if (item.link) {
            citations.push({
              title: item.title || item.link,
              url: item.link,
              snippet: item.content?.slice(0, 240),
              source: 'native'
            });
          }
        }
      }
      const delta = parsed?.choices?.[0]?.delta;
      if (!delta) return;

      let changed = false;
      const reasoningChunk =
        typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string' && delta.reasoning.length > 0
            ? delta.reasoning
            : '';
      if (reasoningChunk) {
        reasoning += reasoningChunk;
        changed = true;
      }
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        content += delta.content;
        changed = true;
      }
      if (changed && onDelta) {
        onDelta({ reasoning, content, citations: dedupeCitations(citations) });
      }
    } catch {
      // ignore partial SSE chunks
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const l of lines) processLine(l);
  }
  if (buffer.trim()) processLine(buffer);

  if (!inputTokens) inputTokens = estimateTokensFallback(messageTextLength(messages));
  if (!outputTokens) outputTokens = estimateTokensFallback(content + reasoning);

  const usage: TokenUsage = {
    inputTokens,
    outputTokens,
    estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens, provider.presetId)
  };

  return {
    reasoning,
    content,
    citations: dedupeCitations(citations),
    usage,
    latencyMs: Date.now() - start
  };
}

/**
 * Native Google Gemini REST SSE adapter (supports Google Search Grounding & multimodal images).
 */
async function streamGeminiNative(params: StreamCallParams): Promise<StreamCallResult> {
  const { provider, model, messages, temperature, maxOutputTokens, enableWebSearch, signal, onDelta } = params;
  const start = Date.now();
  const base = (provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const cleanModel = model.replace(/^models\//, '');
  const endpoint = `${base}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`;

  const systemTexts = messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .filter(Boolean);

  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const role = m.role === 'assistant' ? 'model' : 'user';
      if (typeof m.content === 'string') {
        return { role, parts: [{ text: m.content }] };
      }
      const parts: Array<Record<string, unknown>> = [];
      for (const p of m.content) {
        if (p.type === 'image' && p.dataUrl) {
          const parsed = parseDataUrl(p.dataUrl);
          if (parsed) {
            parts.push({
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.base64
              }
            });
          }
        } else if (p.text) {
          parts.push({ text: p.text });
        }
      }
      return { role, parts };
    });

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      ...(typeof temperature === 'number' ? { temperature } : {}),
      ...(maxOutputTokens && maxOutputTokens > 0 ? { maxOutputTokens } : {})
    }
  };
  if (systemTexts.length > 0) {
    body.systemInstruction = { parts: [{ text: systemTexts.join('\n\n') }] };
  }
  if (enableWebSearch) {
    body.tools = [{ google_search: {} }];
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': provider.apiKey.trim()
    },
    body: JSON.stringify(body),
    signal
  });

  if (!response.ok) {
    let errText = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      errText = errJson?.error?.message || JSON.stringify(errJson);
    } catch {
      errText = await response.text().catch(() => response.statusText);
    }
    throw new Error(`${provider.name} API 请求失败 (HTTP ${response.status})：${errText}`);
  }

  if (!response.body) {
    throw new Error(`${provider.name} 未返回流式响应`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let reasoning = '';
  let content = '';
  const citations: Citation[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload);
      if (parsed.usageMetadata) {
        inputTokens = parsed.usageMetadata.promptTokenCount || inputTokens;
        outputTokens = parsed.usageMetadata.candidatesTokenCount || outputTokens;
      }
      const candidate = parsed?.candidates?.[0];
      if (!candidate) return;

      let changed = false;
      const parts = candidate?.content?.parts || [];
      for (const part of parts) {
        if (typeof part.text === 'string' && part.text.length > 0) {
          if (part.thought) {
            reasoning += part.text;
          } else {
            content += part.text;
          }
          changed = true;
        }
      }

      const chunks = candidate?.groundingMetadata?.groundingChunks || [];
      for (const ch of chunks) {
        if (ch?.web?.uri) {
          citations.push({
            title: ch.web.title || ch.web.uri,
            url: ch.web.uri,
            source: 'native'
          });
          changed = true;
        }
      }

      if (changed && onDelta) {
        onDelta({ reasoning, content, citations: dedupeCitations(citations) });
      }
    } catch {
      // ignore partial SSE chunks
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const l of lines) processLine(l);
  }
  if (buffer.trim()) processLine(buffer);

  if (!inputTokens) inputTokens = estimateTokensFallback(messageTextLength(messages));
  if (!outputTokens) outputTokens = estimateTokensFallback(content + reasoning);

  return {
    reasoning,
    content,
    citations: dedupeCitations(citations),
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens, provider.presetId)
    },
    latencyMs: Date.now() - start
  };
}

/**
 * Native Anthropic Claude SSE adapter.
 */
async function streamAnthropicNative(params: StreamCallParams): Promise<StreamCallResult> {
  const { provider, model, messages, temperature, maxOutputTokens, signal, onDelta } = params;
  const start = Date.now();
  const base = (provider.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
  const endpoint = base.endsWith('/v1/messages') ? base : `${base}/v1/messages`;

  const systemText = messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .filter(Boolean)
    .join('\n\n');

  const anthropicMessages = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      if (typeof m.content === 'string') {
        return { role: m.role, content: m.content };
      }
      return {
        role: m.role,
        content: m.content.map((p) => {
          if (p.type === 'image' && p.dataUrl) {
            const parsed = parseDataUrl(p.dataUrl);
            if (parsed) {
              return {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: parsed.mimeType,
                  data: parsed.base64
                }
              };
            }
          }
          return { type: 'text', text: p.text || '' };
        })
      };
    });

  const body: Record<string, unknown> = {
    model,
    max_tokens: maxOutputTokens && maxOutputTokens > 0 ? maxOutputTokens : 4096,
    messages: anthropicMessages,
    stream: true
  };
  if (systemText) body.system = systemText;
  if (typeof temperature === 'number') body.temperature = temperature;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': provider.apiKey.trim(),
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body),
    signal
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`${provider.name} API 请求失败 (HTTP ${response.status})：${errText}`);
  }
  if (!response.body) throw new Error(`${provider.name} 未返回流式响应`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let reasoning = '';
  let content = '';
  let inputTokens = 0;
  let outputTokens = 0;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    try {
      const evt = JSON.parse(payload);
      if (evt.type === 'message_start' && evt.message?.usage) {
        inputTokens = evt.message.usage.input_tokens || inputTokens;
      } else if (evt.type === 'message_delta' && evt.usage) {
        outputTokens = evt.usage.output_tokens || outputTokens;
      } else if (evt.type === 'content_block_delta' && evt.delta) {
        let changed = false;
        if (evt.delta.type === 'thinking_delta' && evt.delta.thinking) {
          reasoning += evt.delta.thinking;
          changed = true;
        } else if (evt.delta.type === 'text_delta' && evt.delta.text) {
          content += evt.delta.text;
          changed = true;
        }
        if (changed && onDelta) {
          onDelta({ reasoning, content, citations: [] });
        }
      }
    } catch {
      // ignore partial chunks
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const l of lines) processLine(l);
  }
  if (buffer.trim()) processLine(buffer);

  if (!inputTokens) inputTokens = estimateTokensFallback(messageTextLength(messages));
  if (!outputTokens) outputTokens = estimateTokensFallback(content + reasoning);

  return {
    reasoning,
    content,
    citations: [],
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens, provider.presetId)
    },
    latencyMs: Date.now() - start
  };
}

export async function streamModelCall(params: StreamCallParams): Promise<StreamCallResult> {
  const { provider } = params;
  if (!provider) {
    throw new Error('未找到对应的 API 供应商配置');
  }
  if (provider.presetId !== 'ollama' && !provider.apiKey?.trim()) {
    throw new Error(`请先在「API 设置」中填写 ${provider.name} 的 API Key`);
  }

  if (provider.protocol === 'gemini-native') {
    return streamGeminiNative(params);
  }
  if (provider.protocol === 'anthropic-native') {
    return streamAnthropicNative(params);
  }
  return streamOpenAICompatible(params);
}

export async function testProviderConnection(
  provider: ProviderAccount,
  modelOverride?: string
): Promise<{ ok: boolean; reply: string; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const res = await streamModelCall({
      provider,
      model: modelOverride || provider.defaultModel,
      messages: [{ role: 'user', content: 'Please reply with exactly two characters: OK' }],
      maxOutputTokens: 256,
      temperature: 0,
      enableWebSearch: false
    });
    return {
      ok: true,
      reply: (res.content || res.reasoning || 'OK').trim().slice(0, 40),
      latencyMs: Date.now() - start
    };
  } catch (err) {
    return {
      ok: false,
      reply: '',
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
