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
  provider: "tavily" | "bocha" | "brave" | "searxng" | "bing-rss";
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

async function searchBingRss(query: string, maxResults: number, signal: AbortSignal): Promise<WebSearchResultItem[]> {
  for (const host of ["cn.bing.com", "www.bing.com"]) {
    try {
      const items = await fetchBingRssEndpoint(host, query, maxResults, signal);
      if (items.length > 0) return items;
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
  pushIf("bing-rss", isAuto || mode === "bing-rss", () =>
    searchBingRss(query, maxResults, signal));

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

  const injectedBlock =
    `[Mirage Live Web Search · provider=${searchResult.provider} · query="${searchResult.query}"]\n` +
    `Use these live web results to answer accurately and cite sources with [1], [2], etc.:\n\n${formatted}`;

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
