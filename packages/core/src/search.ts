import type { Citation, SearchConfig } from './types.js';

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  try {
    if (rawHref.includes('uddg=')) {
      const full = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
      const u = new URL(full, 'https://duckduckgo.com');
      const target = u.searchParams.get('uddg');
      if (target) return decodeURIComponent(target);
    }
    if (rawHref.startsWith('//')) return `https:${rawHref}`;
    return rawHref;
  } catch {
    return rawHref;
  }
}

async function searchTavily(query: string, apiKey: string, maxResults: number, signal?: AbortSignal): Promise<Citation[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey.trim(),
      query,
      search_depth: 'basic',
      max_results: Math.max(1, Math.min(8, maxResults || 5))
    }),
    signal
  });
  if (!res.ok) {
    throw new Error(`Tavily search failed (HTTP ${res.status})`);
  }
  const json = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };
  return (json.results || [])
    .filter((r) => r.url)
    .map((r) => ({
      title: r.title || r.url || 'Search Result',
      url: r.url!,
      snippet: (r.content || '').slice(0, 320),
      source: 'tavily' as const
    }));
}

async function searchDuckDuckGoHtml(query: string, maxResults: number, signal?: AbortSignal): Promise<Citation[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    },
    signal
  });
  if (!res.ok) {
    throw new Error(`DuckDuckGo search failed (HTTP ${res.status})`);
  }
  const html = await res.text();
  const citations: Citation[] = [];

  // Parse result links and snippets from DDG lightweight HTML
  const linkRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  const links: Array<{ url: string; title: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(html)) !== null) {
    const cleanUrl = unwrapDuckDuckGoUrl(decodeHtmlEntities(m[1]));
    const cleanTitle = decodeHtmlEntities(m[2]);
    if (cleanUrl.startsWith('http') && cleanTitle) {
      links.push({ url: cleanUrl, title: cleanTitle });
    }
  }

  const snippets: string[] = [];
  while ((m = snippetRegex.exec(html)) !== null) {
    snippets.push(decodeHtmlEntities(m[1]));
  }

  const limit = Math.max(1, Math.min(8, maxResults || 5));
  for (let i = 0; i < Math.min(links.length, limit); i += 1) {
    citations.push({
      title: links[i].title,
      url: links[i].url,
      snippet: (snippets[i] || '').slice(0, 320),
      source: 'duckduckgo'
    });
  }

  return citations;
}

/**
 * Dual-track fallback web search for providers without built-in web search (e.g. DeepSeek, Claude, Ollama).
 */
export async function runUniversalWebSearch(
  query: string,
  config: SearchConfig,
  signal?: AbortSignal
): Promise<Citation[]> {
  if (!config || config.mode !== 'dual_track' || config.fallbackEngine === 'none') {
    return [];
  }
  const cleanQuery = query.replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!cleanQuery) return [];

  try {
    if (config.fallbackEngine === 'tavily' && config.tavilyApiKey?.trim()) {
      return await searchTavily(cleanQuery, config.tavilyApiKey, config.maxResults || 5, signal);
    }
    if (config.fallbackEngine === 'duckduckgo') {
      return await searchDuckDuckGoHtml(cleanQuery, config.maxResults || 5, signal);
    }
  } catch {
    // Search fallback should never abort the entire session; degrade gracefully
  }
  return [];
}

export function formatSearchContextForPrompt(citations: Citation[]): string {
  if (!citations || citations.length === 0) return '';
  const lines = [
    '【外部实时检索参考资料（真实网页结果，请据此核实并保留来源，严禁编造额外数据）】'
  ];
  citations.forEach((c, idx) => {
    lines.push(`[${idx + 1}] ${c.title}\nURL: ${c.url}${c.snippet ? `\n摘要: ${c.snippet}` : ''}`);
  });
  return lines.join('\n\n');
}
