import { automaticContext } from "./group-context.js";
import { parseModelEffort } from "../sanitizer/effort.js";
import { rmSync, mkdirSync, readFileSync, watch, type FSWatcher } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWrite, isMissing, jsonText, object } from "../config/atomic.js";
import {
  DEFAULT_SANITIZER_FLAGS, type ModelSlot, type MaskedUpstreamProfile, type RoutesConfig, type UpstreamProtocol, type UpstreamsConfig,
} from "../types.js";

export interface BridgeStoreOptions { dataDir?: string; watch?: boolean; syncRoutes?: (routes: RoutesConfig) => void }
export const DEFAULT_DATA_DIR = join(homedir(), ".agy-mirage");
const MASK = "********";

export function maskApiKey(apiKey: string): string {
  return apiKey ? MASK : "";
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function positiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function isUpstreamProtocol(value: unknown): value is UpstreamProtocol {
  return value === "openai" || value === "openai-responses" || value === "anthropic" || value === "google-native";
}

function validateRouteTarget(value: unknown): void {
  const target = object(value);
  if (!nonempty(target.upstreamId) || typeof target.model !== "string" ||
      (target.maxOutputTokensCap !== undefined && !positiveNumber(target.maxOutputTokensCap))) {
    throw new Error("Invalid route target");
  }
}

export function validateRoutes(value: unknown, legacyIds = new Set<string>()): RoutesConfig {
  const config = object(value);
  if (config.version !== 1 || !Array.isArray(config.slots) || typeof config.defaultSlotId !== "string") {
    throw new Error("Invalid routes configuration");
  }
  const ids = new Set<string>();
  for (const entry of config.slots) {
    const slot = object(entry);
    if (!nonempty(slot.slotId) || ids.has(slot.slotId) || !nonempty(slot.displayName) ||
        !positiveNumber(slot.maxTokens) || !positiveNumber(slot.maxOutputTokens) ||
        !Number.isSafeInteger(2 * slot.maxOutputTokens) || typeof slot.supportsImages !== "boolean" ||
        !Array.isArray(slot.targets)) throw new Error("Invalid model slot");
    // Both @high and @effort-high are parsed before the router selects a slot.
    if (parseModelEffort(slot.slotId).effort && !legacyIds.has(slot.slotId)) {
      throw new Error("Reserved thinking effort suffix in slot ID");
    }
    ids.add(slot.slotId);
    if (slot.effortVariants !== undefined) {
      if (!Array.isArray(slot.effortVariants)) throw new Error("Invalid effort variants");
      const efforts = new Set<unknown>();
      for (const variant of slot.effortVariants) {
        const { effort } = object(variant);
        if (typeof effort !== "string" || !["low", "medium", "high", "xhigh", "max"].includes(effort) ||
            efforts.has(effort)) throw new Error("Invalid effort variant");
        efforts.add(effort);
      }
    }
    for (const target of slot.targets) validateRouteTarget(target);
    if (slot.autoContext !== undefined && typeof slot.autoContext !== "boolean") throw new Error("Invalid context mode");
    if (slot.kind !== undefined && slot.kind !== "slot" && slot.kind !== "orchestrator") {
      throw new Error("Invalid slot kind");
    }
    if (slot.synergy !== undefined) {
      const synergy = object(slot.synergy);
      if (typeof synergy.enabled !== "boolean") throw new Error("Invalid slot synergy");
      if (synergy.executorTarget !== undefined) validateRouteTarget(synergy.executorTarget);
      if (synergy.visionTarget !== undefined) validateRouteTarget(synergy.visionTarget);
      if (synergy.visionScope !== undefined && synergy.visionScope !== "latest" && synergy.visionScope !== "any") {
        throw new Error("Invalid synergy visionScope");
      }
      if (synergy.auxiliaryRoles !== undefined) {
        if (!Array.isArray(synergy.auxiliaryRoles)) throw new Error("Invalid auxiliary roles");
        const roleIds = new Set<string>();
        for (const entry of synergy.auxiliaryRoles) {
          const role = object(entry);
          if (!nonempty(role.id) || roleIds.has(role.id) ||
              (role.kind !== "executor" && role.kind !== "vision" && role.kind !== "frontend" && role.kind !== "custom") ||
              (role.label !== undefined && typeof role.label !== "string") ||
              (role.matchKeywords !== undefined && (!Array.isArray(role.matchKeywords) || !role.matchKeywords.every(nonempty))) ||
              (role.visionScope !== undefined && role.visionScope !== "latest" && role.visionScope !== "any") ||
              (role.visionMode !== undefined && role.visionMode !== "route" && role.visionMode !== "relay")) {
            throw new Error("Invalid auxiliary role");
          }
          validateRouteTarget(role.target);
          roleIds.add(role.id);
        }
      }
    }
  }
  if (ids.size ? !ids.has(config.defaultSlotId) : config.defaultSlotId !== "") throw new Error("Unknown default slot");
  return config as unknown as RoutesConfig;
}

export function validateUpstreamUrl(value: unknown): URL {
  if (!nonempty(value)) throw new Error("Invalid upstream URL");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid upstream URL");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error("Invalid upstream URL");
  }
  return url;
}

function maskedUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  return url.search ? baseUrl.split("?")[0] + "?" + MASK : baseUrl;
}

function validateUpstreams(value: unknown, previous?: UpstreamsConfig): UpstreamsConfig {
  const config = object(value);
  if (config.version !== 1 || !Array.isArray(config.upstreams)) throw new Error("Invalid upstreams configuration");
  const ids = new Set<string>();
  const upstreams = config.upstreams.map(entry => {
    const profile = object(entry);
    if (!nonempty(profile.id) || ids.has(profile.id) || !nonempty(profile.name) ||
        !isUpstreamProtocol(profile.protocol) ||
        typeof profile.enabled !== "boolean") throw new Error("Invalid upstream profile");
    ids.add(profile.id);
    const old = previous?.upstreams.find(upstream => upstream.id === profile.id);
    const baseUrl = old && profile.baseUrl === maskedUrl(old.baseUrl) ? old.baseUrl : profile.baseUrl;
    const parsedNewUrl = validateUpstreamUrl(baseUrl);
    let sameOrigin = false;
    if (old) {
      try { sameOrigin = new URL(old.baseUrl).origin === parsedNewUrl.origin; } catch { sameOrigin = false; }
    }
    let apiKeys: string[] | undefined;
    if (profile.apiKeys !== undefined) {
      if (!Array.isArray(profile.apiKeys) || !profile.apiKeys.every(k => typeof k === "string")) {
        throw new Error("Invalid upstream API keys");
      }
      const cleaned = [...new Set(profile.apiKeys.map(k => k.trim()).filter(Boolean))];
      apiKeys = cleaned.length ? cleaned : undefined;
    } else if (profile.apiKey === undefined && sameOrigin && old?.apiKeys?.length) {
      apiKeys = old.apiKeys;
    }
    const apiKey = profile.apiKey === undefined
      ? (apiKeys?.[0] ?? (sameOrigin ? old?.apiKey : ""))
      : (typeof profile.apiKey === "string" ? profile.apiKey : undefined);
    if (typeof apiKey !== "string") throw new Error("Invalid upstream API key");
    const customHeaders = validateCustomHeaders(profile.customHeaders, sameOrigin ? old?.customHeaders : undefined);
    if (profile.ttfbTimeoutMs !== undefined && (!positiveNumber(profile.ttfbTimeoutMs) || profile.ttfbTimeoutMs > 2_147_483_647)) {
      throw new Error("Invalid upstream timeout");
    }
    if (profile.streamIdleTimeoutMs !== undefined &&
        (typeof profile.streamIdleTimeoutMs !== "number" || !Number.isSafeInteger(profile.streamIdleTimeoutMs) ||
          profile.streamIdleTimeoutMs < 0 || profile.streamIdleTimeoutMs > 2_147_483_647)) {
      throw new Error("Invalid upstream streamIdleTimeoutMs");
    }
    if (profile.continuationMode !== undefined && profile.continuationMode !== "conservative" && profile.continuationMode !== "quick" &&
        profile.continuationMode !== "adaptive" && profile.continuationMode !== "off") {
      throw new Error("Invalid upstream continuationMode");
    }
    if (profile.thoughtPolicy !== undefined && profile.thoughtPolicy !== "responsive") {
      throw new Error("Invalid upstream thoughtPolicy");
    }
    if (profile.maxThoughtChars !== undefined &&
        (typeof profile.maxThoughtChars !== "number" || !Number.isSafeInteger(profile.maxThoughtChars) ||
          profile.maxThoughtChars < 0 || profile.maxThoughtChars > 2_000_000)) {
      throw new Error("Invalid upstream maxThoughtChars");
    }
    if ((profile.defaultModel !== undefined && typeof profile.defaultModel !== "string") ||
        (profile.anthropicVersion !== undefined && typeof profile.anthropicVersion !== "string")) {
      throw new Error("Invalid upstream model or version");
    }
    let enabledModels: string[] | undefined;
    if (profile.enabledModels !== undefined) {
      if (!Array.isArray(profile.enabledModels) || !profile.enabledModels.every(m => typeof m === "string")) {
        throw new Error("Invalid upstream enabledModels");
      }
      const cleaned = [...new Set(profile.enabledModels.map(m => m.trim()).filter(Boolean))];
      enabledModels = cleaned.length ? cleaned : undefined;
    }
    const sanitizer = { ...DEFAULT_SANITIZER_FLAGS, ...(profile.sanitizer === undefined ? {} : object(profile.sanitizer)) };
    for (const [key, defaultValue] of Object.entries(DEFAULT_SANITIZER_FLAGS)) {
      if (typeof defaultValue === "boolean" && typeof sanitizer[key as keyof typeof sanitizer] !== "boolean") {
        throw new Error("Invalid sanitizer flag");
      }
    }
    if (!["auto", "always", "strip"].includes(sanitizer.preserveReasoningContent) ||
        (sanitizer.maxOutputTokensCap !== undefined && !positiveNumber(sanitizer.maxOutputTokensCap)) ||
        (sanitizer.maxHistoryImages !== undefined && (!Number.isSafeInteger(sanitizer.maxHistoryImages) || sanitizer.maxHistoryImages < 0)) ||
        (sanitizer.maxHistoryToolChars !== undefined && (!Number.isSafeInteger(sanitizer.maxHistoryToolChars) || sanitizer.maxHistoryToolChars < 0)) ||
        (sanitizer.omitParams !== undefined && (!Array.isArray(sanitizer.omitParams) ||
          sanitizer.omitParams.some(key => !["temperature", "top_p", "stop"].includes(key))))) {
      throw new Error("Invalid sanitizer settings");
    }
    if (profile.networkMode !== undefined &&
        profile.networkMode !== "auto" &&
        profile.networkMode !== "direct" &&
        profile.networkMode !== "system-proxy") {
      throw new Error("Invalid upstream networkMode");
    }
    return {
      id: profile.id, name: profile.name, protocol: profile.protocol, baseUrl, apiKey,
      ...(apiKeys && apiKeys.length > 1 ? { apiKeys } : {}),
      enabled: profile.enabled, defaultModel: profile.defaultModel,
      ...(enabledModels ? { enabledModels } : {}),
      customHeaders,
      anthropicVersion: profile.anthropicVersion, ttfbTimeoutMs: profile.ttfbTimeoutMs,
      ...(profile.streamIdleTimeoutMs !== undefined ? { streamIdleTimeoutMs: profile.streamIdleTimeoutMs } : {}),
      ...(profile.continuationMode !== undefined ? { continuationMode: profile.continuationMode } : {}),
      ...(profile.thoughtPolicy !== undefined ? { thoughtPolicy: profile.thoughtPolicy } : {}),
      ...(profile.maxThoughtChars !== undefined ? { maxThoughtChars: profile.maxThoughtChars } : {}),
      ...(profile.networkMode ? { networkMode: profile.networkMode } : {}),
      sanitizer,
    };
  });
  return { version: 1, upstreams } as UpstreamsConfig;
}

export function validateCustomHeaders(value: unknown, previous?: Record<string, string>): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  return Object.fromEntries(Object.entries(object(value)).map(([name, value]) => {
    if (typeof value !== "string") throw new Error("Invalid upstream header");
    const resolved = value === MASK && previous?.[name] !== undefined ? previous[name] : value;
    new Headers([[name, resolved]]);
    return [name, resolved];
  }));
}

export class BridgeStore {
  readonly dataDir: string;
  private routes: RoutesConfig = { version: 1, defaultSlotId: "", slots: [] };
  private upstreams: UpstreamsConfig = { version: 1, upstreams: [] };
  private watcher?: FSWatcher;

  constructor(private readonly options: BridgeStoreOptions = {}) {
    this.dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    this.recoverImport();
    this.reload();
    if (options.watch) this.watch();
  }

  getRoutes(): RoutesConfig { return structuredClone(this.routes); }
  getUpstreams(): UpstreamsConfig { return structuredClone(this.upstreams); }
  getUpstream(id: string) { return structuredClone(this.upstreams.upstreams.find(profile => profile.id === id)); }

  getMaskedUpstreams(): { version: 1; upstreams: MaskedUpstreamProfile[] } {
    return {
      version: 1,
      upstreams: this.getUpstreams().upstreams.map(({ apiKey, apiKeys, ...upstream }) => {
        const count = new Set([apiKey, ...(apiKeys ?? [])].map(k => k.trim()).filter(Boolean)).size;
        return {
          ...upstream, baseUrl: maskedUrl(upstream.baseUrl),
          customHeaders: upstream.customHeaders && Object.fromEntries(
            Object.keys(upstream.customHeaders).map(name => [name, MASK]),
          ),
          apiKeyMasked: maskApiKey(apiKey), hasApiKey: count > 0, apiKeyCount: count,
        };
      }),
    };
  }

  // A crash before the commit marker (journal removal) restores the exact previous bytes.
  private recoverImport(): void {
    const path = join(this.dataDir, ".import-rollback.json");
    let previous: Record<string, unknown>;
    try { previous = object(JSON.parse(readFileSync(path, "utf8"))); }
    catch (error) { if (isMissing(error)) return; throw error; }
    for (const name of ["routes.json", "upstreams.json"]) {
      const content = previous[name];
      const file = join(this.dataDir, name);
      if (content === null) rmSync(file, { force: true });
      else if (typeof content === "string") atomicWrite(file, content);
      else throw new Error("Invalid import recovery record");
    }
    rmSync(path);
  }

  importBundle(upstreams: unknown, routes: unknown, sync: (routes: RoutesConfig) => void): void {
    const next = upstreams === undefined ? this.upstreams : validateUpstreams(upstreams, this.upstreams);
    const routing = routes === undefined ? this.routes : structuredClone(validateRoutes(routes));
    const ids = new Set(next.upstreams.map(u => u.id));
    for (const slot of routing.slots) {
      const extra = slot.synergy;
      for (const target of [...slot.targets, extra?.executorTarget, extra?.visionTarget,
        ...(extra?.auxiliaryRoles ?? []).map(role => role.target)]) {
        if (target && !ids.has(target.upstreamId)) throw new Error("Unknown upstream in import");
      }
    }
    this.commit(next, routing, sync);
  }

  // Derive before writing so the UI, tray and import paths share the same validation.
  private commit(next: UpstreamsConfig, routing: RoutesConfig, sync = this.options.syncRoutes): void {
    let writeRoutes = routing !== this.routes;
    if (!writeRoutes) routing = structuredClone(routing);
    for (const slot of routing.slots) {
      if (!slot.autoContext || !(slot.kind === "orchestrator" || slot.synergy?.enabled)) continue;
      const context = automaticContext(slot, next.upstreams);
      if (context < slot.maxOutputTokens * 2) throw new Error("Automatic window too small for output limit");
      if (slot.maxTokens !== context) {
        slot.maxTokens = context;
        writeRoutes = true;
      }
    }
    if (!writeRoutes) {
      if (next === this.upstreams) return;
      atomicWrite(join(this.dataDir, "upstreams.json"), jsonText(next));
      this.upstreams = next;
      return;
    }
    const snapshot: Record<string, string | null> = {};
    for (const name of ["upstreams.json", "routes.json"]) {
      try { snapshot[name] = readFileSync(join(this.dataDir, name), "utf8"); }
      catch (error) { if (!isMissing(error)) throw error; snapshot[name] = null; }
    }
    const journal = join(this.dataDir, ".import-rollback.json");
    atomicWrite(journal, jsonText(snapshot), true);
    try {
      if (next !== this.upstreams) atomicWrite(join(this.dataDir, "upstreams.json"), jsonText(next));
      atomicWrite(join(this.dataDir, "routes.json"), jsonText(routing));
      sync?.(routing);
      rmSync(journal);
      this.upstreams = next;
      this.routes = routing;
    } catch (error) {
      this.recoverImport();
      throw error;
    }
  }

  setRoutes(value: unknown): RoutesConfig {
    const existing = new Set(this.routes.slots.map(s => s.slotId));
    this.commit(this.upstreams, structuredClone(validateRoutes(value, existing)));
    return this.getRoutes();
  }

  setUpstreams(value: unknown): ReturnType<BridgeStore["getMaskedUpstreams"]> {
    const upstreams = validateUpstreams(value, this.upstreams);
    this.commit(upstreams, this.routes);
    return this.getMaskedUpstreams();
  }

  watch(): void {
    if (this.watcher) return;
    mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    this.watcher = watch(this.dataDir, { persistent: false }, (_event, file) => {
      if (file === "routes.json" || file === "upstreams.json" || file === null) {
        try { this.reload(file ?? undefined); } catch { /* Keep the last valid configuration. */ }
      }
    });
    this.watcher.on("error", () => this.close());
  }

  close(): void {
    this.watcher?.close();
    this.watcher = undefined;
  }

  private reload(file?: string): void {
    if (!file || file === "routes.json") {
      try {
        const raw = JSON.parse(readFileSync(join(this.dataDir, "routes.json"), "utf8"));
        // Load legacy names for repair. Ambiguous requests are rejected by the gateway.
        const ids = new Set<string>(Array.isArray(raw?.slots) ? raw.slots.map((s: ModelSlot) => s.slotId) : []);
        this.routes = validateRoutes(raw, ids);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    if (!file || file === "upstreams.json") {
      try {
        this.upstreams = validateUpstreams(JSON.parse(readFileSync(join(this.dataDir, "upstreams.json"), "utf8")));
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
  }
}
