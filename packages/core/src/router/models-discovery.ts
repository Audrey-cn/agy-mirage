import { endpoint, readJson, requireOk, UpstreamError } from "../adapters/shared.js";
import { mirageFetch, probeNetworkAdvice, type NetworkAdvice } from "../adapters/transport.js";
import { object } from "../config/atomic.js";
import type { UpstreamProfile } from "../types.js";

type NoiseCategory = "embedding" | "audio" | "image-gen" | "moderation" | "legacy";
const noisePatterns: ReadonlyArray<[NoiseCategory, RegExp]> = [
  ["embedding", /(?:^|[^a-z0-9])(?:embeddings?|bge|rerank(?:er)?)(?=$|[^a-z])/],
  ["audio", /(?:^|[^a-z0-9])(?:whisper|tts|audio|transcri(?:be|ption)|realtime)(?=$|[^a-z])/],
  ["image-gen", /(?:^|[^a-z0-9])(?:dall[-_]?e|imagen|flux|midjourney|sora|veo|cogview|video)(?=$|[^a-z])/],
  ["moderation", /(?:^|[^a-z0-9])moderation(?=$|[^a-z])/],
  ["legacy", /(?:^|[^a-z0-9])(?:davinci|babbage|curie|ada)(?=$|[^a-z])/],
];

export function classifyModelNoise(modelId: string): { isNoise: boolean; category: "chat" | NoiseCategory } {
  const name = modelId.slice(modelId.lastIndexOf("/") + 1).toLowerCase();
  const match = noisePatterns.find(([, pattern]) => pattern.test(name));
  return match ? { isNoise: true, category: match[0] } : { isNoise: false, category: "chat" };
}

type DiscoveryInput = Pick<UpstreamProfile, "protocol" | "baseUrl" | "apiKey" | "customHeaders" | "anthropicVersion" | "networkMode">;
interface DiscoveryResult {
  ok: boolean;
  latencyMs: number;
  models: Array<{ id: string; displayName: string; category: string; isNoise: boolean }>;
  totalCount: number;
  filteredNoiseCount: number;
  unsupportedListing?: boolean;
  networkAdvice?: NetworkAdvice;
  error?: string;
}

export async function fetchUpstreamModels(input: DiscoveryInput, signal?: AbortSignal): Promise<DiscoveryResult> {
  const started = performance.now();
  const elapsed = () => performance.now() - started;
  const timeout = AbortSignal.timeout(30_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const advicePromise = probeNetworkAdvice(input.baseUrl, requestSignal).catch(() => undefined);

  try {
    const google = input.protocol === "google-native";
    const anthropic = input.protocol === "anthropic";
    const baseUrl = new URL(input.baseUrl);
    baseUrl.pathname = baseUrl.pathname.replace(/\/(?:chat\/completions|responses|messages)\/*$/, "");
    const url = endpoint(baseUrl.href, "/models", google ? "v1beta" : "v1", true);
    const headers = new Headers(input.customHeaders);
    if (google) headers.set("x-goog-api-key", input.apiKey);
    else if (anthropic) {
      headers.set("x-api-key", input.apiKey);
      headers.set("anthropic-version", input.anthropicVersion ?? "2023-06-01");
    } else headers.set("authorization", "Bearer " + input.apiKey);

    const models: DiscoveryResult["models"] = [];
    const cursors = new Set<string>();
    for (;;) {
      const response = await mirageFetch(url, { method: "GET", headers, signal: requestSignal, redirect: "manual" }, input.networkMode);
      await requireOk(response);
      const page = await readJson<Record<string, unknown>>(response);
      const entries = google ? page.models : page.data;
      if (!Array.isArray(entries)) throw new UpstreamError(502, "Upstream returned an invalid model list");
      for (const entry of entries) {
        const model = object(entry);
        const rawId = google ? model.name : model.id;
        const id = typeof rawId === "string" ? (google ? rawId.replace(/^models\//, "") : rawId) : "";
        if (!id.trim()) throw new UpstreamError(502, "Upstream returned an invalid model ID");
        const name = model.displayName ?? model.display_name;
        models.push({ id, displayName: typeof name === "string" && name.trim() ? name : id, ...classifyModelNoise(id) });
      }

      const nextCursor = google ? page.nextPageToken : anthropic && page.has_more ? page.last_id : undefined;
      if (!nextCursor && !(anthropic && page.has_more)) break;
      if (typeof nextCursor !== "string" || !nextCursor || cursors.has(nextCursor)) {
        throw new UpstreamError(502, "Upstream returned an invalid model list cursor");
      }
      cursors.add(nextCursor);
      url.searchParams.set(google ? "pageToken" : "after_id", nextCursor);
    }

    const networkAdvice = await advicePromise;
    return {
      ok: true, latencyMs: elapsed(), models, totalCount: models.length,
      filteredNoiseCount: models.filter(model => model.isNoise).length,
      ...(networkAdvice ? { networkAdvice } : {}),
    };
  } catch (error) {
    let message = "Upstream model discovery failed";
    let unsupportedListing = false;
    if (requestSignal.aborted) message = timeout.aborted ? "Upstream model discovery timed out" : "Upstream model discovery cancelled";
    else if (error instanceof UpstreamError) {
      message = error.message;
      if (error.statusCode === 404 || error.statusCode === 405 || error.statusCode === 501) unsupportedListing = true;
    }
    const networkAdvice = await advicePromise;
    return {
      ok: false, latencyMs: elapsed(), models: [], totalCount: 0, filteredNoiseCount: 0,
      ...(unsupportedListing ? { unsupportedListing: true } : {}),
      ...(networkAdvice ? { networkAdvice } : {}),
      error: message,
    };
  }
}
