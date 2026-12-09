import { mirageFetch } from "../adapters/transport.js";
import type {
  GenAIGroundingMetadata, GenAIRequestBody, UpstreamProfile,
} from "../types.js";
import type { CapabilitySidecarsConfig, WebSearchMode } from "./sidecars-store.js";

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchExecutionResult {
  provider: "tavily" | "bocha" | "brave" | "searxng" | "google-news-rss" | "bing-rss" | "wikipedia";
  query: string;
  results: WebSearchResultItem[];
  elapsedMs: number;
  fallbackNotes: string[];
}

export function hasWebSearchTool(body: GenAIRequestBody): boolean {
  return (body.tools ?? []).some(
    tool => tool.googleSearch !== undefined || tool.googleSearchRetrieval !== undefined,
  );
}

export function stripWebSearchTools(body: GenAIRequestBody): GenAIRequestBody {
  if (!body.tools?.length) return body;
  const cleaned = body.tools
    .map(tool => {
      const { googleSearch: _gs, googleSearchRetrieval: _gsr, ...rest } = tool;
      return rest;
    })
    .filter(tool => Object.keys(tool).length > 0);
  return {
    ...body,
    tools: cleaned.length ? cleaned : undefined,
  };
}

export function extractSearchQuery(body: GenAIRequestBody): string {
  const turns = body.contents ?? [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    if (!turn || turn.role === "model" || turn.role === "system") continue;
    const text = turn.parts
      .filter(p => !p.thought && typeof p.text === "string" && p.text.trim())
      .map(p => p.text!.trim())
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (text) return text.slice(0, 260);
  }
  return "";
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseBingRssXml(xml: string, maxResults = 5): WebSearchResultItem[] {
  const items: WebSearchResultItem[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) !== null && items.length < maxResults) {
    const block = match[1] ?? "";
    const title = decodeXmlEntities(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "");
    const url = decodeXmlEntities(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? "");
    const snippet = decodeXmlEntities(/<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? "");
    if (title && url && /^https?:\/\//i.test(url)) {
      items.push({ title, url, snippet: snippet.slice(0, 320) });
    }
  }
  return items;
}

async function searchTavily(query: string, apiKey: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const res = await mirageFetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: "basic",
      include_answer: false,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = await res.json() as { results?: Array<{ title?: string; url?: string; content?: string }> };
  return (data.results ?? [])
    .filter(r => r.title && r.url)
    .slice(0, maxResults)
    .map(r => ({ title: r.title!, url: r.url!, snippet: (r.content ?? "").slice(0, 320) }));
}

async function searchBocha(query: string, apiKey: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const res = await mirageFetch("https://api.bochaai.com/v1/web-search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ query, count: maxResults, summary: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!res.ok) throw new Error(`Bocha HTTP ${res.status}`);
  const data = await res.json() as {
    data?: { webPages?: { value?: Array<{ name?: string; url?: string; snippet?: string; summary?: string }> } };
  };
  return (data.data?.webPages?.value ?? [])
    .filter(r => r.name && r.url)
    .slice(0, maxResults)
    .map(r => ({ title: r.name!, url: r.url!, snippet: (r.summary || r.snippet || "").slice(0, 320) }));
}

async function searchBrave(query: string, apiKey: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
  const res = await mirageFetch(url, {
    method: "GET",
    headers: { Accept: "application/json", "X-Subscription-Token": apiKey },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  const data = await res.json() as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } };
  return (data.web?.results ?? [])
    .filter(r => r.title && r.url)
    .slice(0, maxResults)
    .map(r => ({ title: r.title!, url: r.url!, snippet: (r.description ?? "").slice(0, 320) }));
}

async function searchSearxng(query: string, baseUrl: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const target = new URL(baseUrl);
  target.pathname = target.pathname.replace(/\/+$/, "") + (target.pathname.endsWith("/search") ? "" : "/search");
  target.searchParams.set("q", query);
  target.searchParams.set("format", "json");
  const res = await mirageFetch(target.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json() as { results?: Array<{ title?: string; url?: string; content?: string }> };
  return (data.results ?? [])
    .filter(r => r.title && r.url)
    .slice(0, maxResults)
    .map(r => ({ title: r.title!, url: r.url!, snippet: (r.content ?? "").slice(0, 320) }));
}

async function fetchBingRssEndpoint(host: string, query: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const url = `https://${host}/search?q=${encodeURIComponent(query)}&format=rss`;
  const res = await mirageFetch(
    url,
    {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    },
    "auto",
  );
  if (!res.ok) throw new Error(`Bing RSS (${host}) HTTP ${res.status}`);
  const xml = await res.text();
  return parseBingRssXml(xml, maxResults);
}

const DEGRADED_HOST_RE = /(?:^|\.)(?:dictionary\.cambridge\.org|iciba\.com|youdao\.com|rili\.com\.cn|tthuangli\.com|zzhuangli\.com)$/i;
const NEWS_OR_TEMPORAL_RE = /新闻|最新|今天|今日|本周|近期|发布|动态|202[5-9]|latest|news|today|this week|release|announced|pricing/i;

export function isDegradedBingBatch(query: string, items: WebSearchResultItem[]): boolean {
  if (!items.length) return true;
  // Bing CN RSS strips `site:` operators and substitutes dictionary/unrelated pages
  if (/\bsite:\S+/i.test(query)) return true;
  const multiTerm = query.trim().split(/\s+/).length >= 2 || query.trim().length >= 8;
  let junkCount = 0;
  for (const item of items) {
    try {
      const parsed = new URL(item.url);
      const isDict = DEGRADED_HOST_RE.test(parsed.hostname) || parsed.pathname.startsWith("/dict/");
      const isBareRoot = multiTerm && (parsed.pathname === "/" || parsed.pathname === "");
      if (isDict || isBareRoot) junkCount++;
    } catch {
      junkCount++;
    }
  }
  return junkCount / items.length >= 0.6;
}

async function searchGoogleNewsRss(query: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const hl = hasCjk ? "zh-CN" : "en-US";
  const gl = hasCjk ? "CN" : "US";
  const ceid = hasCjk ? "CN:zh-Hans" : "US:en";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${encodeURIComponent(ceid)}`;
  const res = await mirageFetch(
    url,
    {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "MirageGateway/0.3 (+https://github.com/Audrey-cn/agy-mirage)",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    },
    "auto",
  );
  if (!res.ok) throw new Error(`Google News RSS HTTP ${res.status}`);
  const xml = await res.text();
  const items: WebSearchResultItem[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) !== null && items.length < maxResults) {
    const block = match[1] ?? "";
    const title = decodeXmlEntities(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "");
    const link = decodeXmlEntities(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? "");
    const pubDate = decodeXmlEntities(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? "");
    const source = decodeXmlEntities(/<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] ?? "");
    const rawDesc = decodeXmlEntities(/<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const snippet = [source && `Source: ${source}`, pubDate && `Date: ${pubDate}`, rawDesc]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 500);
    if (title && link) items.push({ title, url: link, snippet });
  }
  return items;
}

async function searchWikipedia(query: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  if (/\bsite:\S+/i.test(query)) return [];
  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const host = hasCjk ? "zh.wikipedia.org" : "en.wikipedia.org";
  const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=${Math.min(maxResults, 5)}`;
  const res = await mirageFetch(
    url,
    {
      method: "GET",
      headers: {
        "User-Agent": "MirageGateway/0.3 (+https://github.com/Audrey-cn/agy-mirage)",
        Accept: "application/json",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
    },
    "auto",
  );
  if (!res.ok) throw new Error(`Wikipedia API HTTP ${res.status}`);
  const data = await res.json() as { query?: { search?: Array<{ title?: string; snippet?: string }> } };
  return (data.query?.search ?? [])
    .slice(0, maxResults)
    .map(r => {
      const title = String(r.title ?? "").trim();
      const snippet = String(r.snippet ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 500);
      return {
        title,
        url: `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
        snippet,
      };
    })
    .filter(r => r.title);
}

async function searchBingRss(query: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  for (const host of ["cn.bing.com", "www.bing.com"]) {
    try {
      const items = await fetchBingRssEndpoint(host, query, maxResults, signal);
      if (items.length > 0 && !isDegradedBingBatch(query, items)) return items;
    } catch (err) {
      if (signal.aborted) throw err;
    }
  }
  return [];
}

export function resolveGeminiSearchUpstream(
  config: CapabilitySidecarsConfig,
  upstreams: UpstreamProfile[],
): UpstreamProfile | undefined {
  const mode = config.search.mode;
  if (mode !== "auto" && mode !== "gemini") return undefined;
  const enabled = upstreams.filter(u => u.enabled && u.protocol === "google-native" && Boolean(u.apiKey));
  if (config.search.geminiUpstreamId) {
    return enabled.find(u => u.id === config.search.geminiUpstreamId);
  }
  return enabled[0];
}

export async function runExternalSearchCascade(
  query: string,
  config: CapabilitySidecarsConfig,
  resolvedKeys: { tavily?: string; bocha?: string; brave?: string },
  signal: AbortSignal,
): Promise<WebSearchExecutionResult> {
  const started = performance.now();
  const maxResults = config.search.maxResults ?? 5;
  const mode: WebSearchMode = config.search.mode;
  const fallbackNotes: string[] = [];

  type Candidate = {
    name: WebSearchExecutionResult["provider"];
    run: () => Promise<WebSearchResultItem[]>;
  };

  const candidates: Candidate[] = [];
  const pushIf = (name: WebSearchExecutionResult["provider"], allowed: boolean, run: () => Promise<WebSearchResultItem[]>) => {
    if (allowed) candidates.push({ name, run });
  };

  const isAuto = mode === "auto" || mode === "gemini";
  pushIf("tavily", (isAuto || mode === "tavily") && Boolean(resolvedKeys.tavily), () =>
    searchTavily(query, resolvedKeys.tavily!, maxResults, signal));
  pushIf("bocha", (isAuto || mode === "bocha") && Boolean(resolvedKeys.bocha), () =>
    searchBocha(query, resolvedKeys.bocha!, maxResults, signal));
  pushIf("brave", (isAuto || mode === "brave") && Boolean(resolvedKeys.brave), () =>
    searchBrave(query, resolvedKeys.brave!, maxResults, signal));
  pushIf("searxng", (isAuto || mode === "searxng") && Boolean(config.search.searxngUrl), () =>
    searchSearxng(query, config.search.searxngUrl!, maxResults, signal));

  if (isAuto || mode === "bing-rss") {
    const preferNewsFirst = /\bsite:\S+/i.test(query) || NEWS_OR_TEMPORAL_RE.test(query);
    if (preferNewsFirst) {
      pushIf("google-news-rss", true, () => searchGoogleNewsRss(query, maxResults, signal));
      pushIf("bing-rss", true, () => searchBingRss(query, maxResults, signal));
      pushIf("wikipedia", true, () => searchWikipedia(query, maxResults, signal));
    } else {
      pushIf("bing-rss", true, () => searchBingRss(query, maxResults, signal));
      pushIf("google-news-rss", true, () => searchGoogleNewsRss(query, maxResults, signal));
      pushIf("wikipedia", true, () => searchWikipedia(query, maxResults, signal));
    }
  }

  for (const candidate of candidates) {
    try {
      const results = await candidate.run();
      if (results.length > 0) {
        return {
          provider: candidate.name,
          query,
          results,
          elapsedMs: Math.round(performance.now() - started),
          fallbackNotes,
        };
      }
      fallbackNotes.push(`${candidate.name}: empty results`);
    } catch (err) {
      if (signal.aborted) throw err;
      fallbackNotes.push(`${candidate.name}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  return {
    provider: "bing-rss",
    query,
    results: [],
    elapsedMs: Math.round(performance.now() - started),
    fallbackNotes,
  };
}

export function buildGroundingMetadata(
  query: string,
  results: WebSearchResultItem[],
): GenAIGroundingMetadata {
  return {
    webSearchQueries: [query],
    groundingChunks: results.map(item => ({
      web: { uri: item.url, title: item.title },
    })),
    groundingSupports: results.length
      ? [{
          segment: { startIndex: 0, endIndex: 0, text: "" },
          groundingChunkIndices: results.map((_, idx) => idx),
        }]
      : [],
  };
}

export function buildGroundedRequestBody(
  originalBody: GenAIRequestBody,
  searchResult: WebSearchExecutionResult,
): GenAIRequestBody {
  const cleaned = stripWebSearchTools(originalBody);
  const formatted = searchResult.results.length
    ? searchResult.results
        .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`)
        .join("\n\n")
    : "(No live web results were returned for this query.)";

  const isFreeFallback = searchResult.provider === "bing-rss" || searchResult.provider === "google-news-rss" || searchResult.provider === "wikipedia";
  const groundingPolicy =
    `Strict grounding rules: (1) Base your answer ONLY on the retrieved snippets below and cite sources with [1], [2], etc. ` +
    `(2) NEVER fill in missing facts from pretraining memory while attributing them to the cited URLs. ` +
    `(3) If the retrieved snippets do not contain the requested details, explicitly state that the search results did not cover it` +
    (isFreeFallback
      ? ` (note: Mirage is currently using the no-key free fallback engine; for deep technical docs or full-page recall, configure a free Tavily/Bocha/Brave API key in Mirage -> Capabilities -> Web Search).`
      : `.`);

  const injectedBlock =
    `[Mirage Live Web Search · provider=${searchResult.provider} · query="${searchResult.query}"]\n` +
    `${groundingPolicy}\n\n${formatted}`;

  // Inject ephemeral search results into the latest user turn instead of mutating systemInstruction,
  // preserving prefix prompt-cache hits across multi-turn conversations.
  const contents = [...(cleaned.contents ?? [])];
  for (let i = contents.length - 1; i >= 0; i--) {
    const turn = contents[i];
    if (turn && (!turn.role || turn.role === "user")) {
      contents[i] = {
        ...turn,
        parts: [{ text: injectedBlock }, ...(turn.parts ?? [])],
      };
      return { ...cleaned, contents };
    }
  }

  const existingSys = cleaned.systemInstruction?.parts ?? cleaned.system_instruction?.parts ?? [];
  return {
    ...cleaned,
    systemInstruction: {
      parts: [...existingSys, { text: injectedBlock }],
    },
  };
}
