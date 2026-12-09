import { isIP } from "node:net";
import { mirageFetch } from "../adapters/transport.js";
import type { GenAIRequestBody } from "../types.js";

export interface FetchedUrlPage {
  url: string;
  title: string;
  content: string;
  status: number;
}

export function hasUrlContextTool(body: GenAIRequestBody): boolean {
  return (body.tools ?? []).some(tool => tool.urlContext !== undefined);
}

export function stripUrlContextTool(body: GenAIRequestBody): GenAIRequestBody {
  if (!body.tools?.length) return body;
  const cleaned = body.tools
    .map(tool => {
      const { urlContext: _u, ...rest } = tool;
      return rest;
    })
    .filter(tool => Object.keys(tool).length > 0);
  return {
    ...body,
    tools: cleaned.length ? cleaned : undefined,
  };
}

/**
 * Strict SSRF guard: rejects loopback, RFC1918 private, link-local, and non-HTTP(S) URLs.
 */
export function isPublicHttpUrl(rawUrl: string): boolean {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;

  const ipVer = isIP(host);
  if (ipVer === 4) {
    const parts = host.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b !== undefined && b >= 64 && b <= 127) return false;
  } else if (ipVer === 6) {
    if (host === "::1" || host === "::" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) {
      return false;
    }
  }
  return true;
}

export function extractUrlsFromLatestUserTurn(body: GenAIRequestBody, maxUrls = 3): string[] {
  const turns = body.contents ?? [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    if (!turn || turn.role === "model" || turn.role === "system") continue;
    const text = turn.parts
      .filter(p => !p.thought && typeof p.text === "string")
      .map(p => p.text!)
      .join("\n");
    if (!text) continue;
    const matches = text.match(/https?:\/\/[^\s<>"'`\u3000-\u303F\uFF00-\uFFEF]+/gi) ?? [];
    const seen = new Set<string>();
    const urls: string[] = [];
    for (const m of matches) {
      const cleaned = m.replace(/[),.;:!?]+$/, "");
      if (!seen.has(cleaned) && isPublicHttpUrl(cleaned)) {
        seen.add(cleaned);
        urls.push(cleaned);
        if (urls.length >= maxUrls) break;
      }
    }
    return urls;
  }
  return [];
}

export function htmlToCleanText(html: string, maxChars = 4000): { title: string; text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const decode = (s: string) => s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");

  const title = titleMatch?.[1] ? decode(titleMatch[1]).replace(/\s+/g, " ").trim().slice(0, 160) : "";
  const stripped = html
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const text = decode(stripped).replace(/\s+/g, " ").trim().slice(0, maxChars);
  return { title, text };
}

export async function fetchUrlContexts(
  urls: string[],
  signal: AbortSignal,
  allowPrivateForTests = false,
): Promise<FetchedUrlPage[]> {
  const safeUrls = allowPrivateForTests ? urls : urls.filter(isPublicHttpUrl);
  const settled = await Promise.all(safeUrls.map(async (url): Promise<FetchedUrlPage | undefined> => {
    try {
      const res = await mirageFetch(url, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; MirageUrlContext/1.0)",
          Accept: "text/html, text/plain, application/json;q=0.9, */*;q=0.1",
        },
        signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      });
      if (!res.ok) return undefined;
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!ct.includes("text/") && !ct.includes("json") && !ct.includes("xml") && ct !== "") {
        return undefined;
      }
      const raw = (await res.text()).slice(0, 131_072);
      const { title, text } = ct.includes("html") || raw.trimStart().startsWith("<")
        ? htmlToCleanText(raw)
        : { title: "", text: raw.trim().slice(0, 4000) };
      if (!text) return undefined;
      return { url, title: title || url, content: text, status: res.status };
    } catch {
      return undefined;
    }
  }));
  return settled.filter((x): x is FetchedUrlPage => Boolean(x));
}

export function buildUrlContextBody(originalBody: GenAIRequestBody, pages: FetchedUrlPage[]): GenAIRequestBody {
  const cleaned = stripUrlContextTool(originalBody);
  if (!pages.length) return cleaned;
  const block = pages
    .map((p, i) => `[URL #${i + 1}] ${p.title}\nSource: ${p.url}\nContent:\n${p.content}`)
    .join("\n\n---\n\n");
  const injectedText = `[Mirage URL Context · fetched ${pages.length} page(s)]\nUse the fetched webpage content below to answer accurately:\n\n${block}`;
  // Inject ephemeral fetched webpage text into the latest user turn so static systemInstruction stays cache-hot.
  const contents = [...(cleaned.contents ?? [])];
  for (let i = contents.length - 1; i >= 0; i--) {
    const turn = contents[i];
    if (turn && (!turn.role || turn.role === "user")) {
      contents[i] = {
        ...turn,
        parts: [{ text: injectedText }, ...(turn.parts ?? [])],
      };
      return { ...cleaned, contents };
    }
  }

  const existingSys = cleaned.systemInstruction?.parts ?? cleaned.system_instruction?.parts ?? [];
  return {
    ...cleaned,
    systemInstruction: {
      parts: [
        ...existingSys,
        { text: injectedText },
      ],
    },
  };
}
