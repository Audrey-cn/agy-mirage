import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite, isMissing, jsonText, object } from "../config/atomic.js";
import type { UpstreamProfile } from "../types.js";

export type KeyHardStatus = "invalid" | "exhausted";

export interface StickyKeyAlert {
  upstreamId: string;
  keyIndex: number;
  keyMasked: string;
  status: KeyHardStatus;
  statusCode: number;
  markedAt: string;
}

interface AlertsFile {
  version: 1;
  alerts: StickyKeyAlert[];
}

function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function keysOfUpstream(upstream: Pick<UpstreamProfile, "apiKey" | "apiKeys">): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const raw of [upstream.apiKey, ...(upstream.apiKeys ?? [])]) {
    const trimmed = typeof raw === "string" ? raw.trim() : "";
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    list.push(trimmed);
  }
  return list;
}

/**
 * Per-upstream API key pool with two distinct health tiers:
 * 1. Ephemeral cooldown (memory-only, e.g. HTTP 429 rate limit) — auto-recovers silently.
 * 2. Sticky hard alert (persisted redacted to key-alerts.json, e.g. HTTP 401/402/403) —
 *    surfaced in UI so the user knows which key is invalid or exhausted until replaced.
 */
export class UpstreamKeyPool {
  private readonly filePath?: string;
  private readonly now: () => number;
  private readonly cursors = new Map<string, number>();
  private readonly cooldowns = new Map<string, number>();
  private readonly sticky = new Map<string, StickyKeyAlert>();

  constructor(options: { dataDir?: string; now?: () => number } = {}) {
    this.filePath = options.dataDir ? join(options.dataDir, "key-alerts.json") : undefined;
    this.now = options.now ?? Date.now;
    this.load();
  }

  private slotKey(upstreamId: string, keyIndex: number): string {
    return `${upstreamId}::${keyIndex}`;
  }

  private load(): void {
    if (!this.filePath) return;
    try {
      const parsed = object(JSON.parse(readFileSync(this.filePath, "utf8")));
      if (parsed.version === 1 && Array.isArray(parsed.alerts)) {
        for (const item of parsed.alerts) {
          const alert = object(item);
          if (
            typeof alert.upstreamId === "string" &&
            typeof alert.keyIndex === "number" &&
            typeof alert.keyMasked === "string" &&
            (alert.status === "invalid" || alert.status === "exhausted") &&
            typeof alert.statusCode === "number" &&
            typeof alert.markedAt === "string"
          ) {
            this.sticky.set(this.slotKey(alert.upstreamId, alert.keyIndex), alert as unknown as StickyKeyAlert);
          }
        }
      }
    } catch (err) {
      if (!isMissing(err)) {
        // Corrupt alert cache must never block gateway startup.
      }
    }
  }

  private save(): void {
    if (!this.filePath) return;
    const payload: AlertsFile = { version: 1, alerts: [...this.sticky.values()] };
    try {
      atomicWrite(this.filePath, jsonText(payload));
    } catch {
      // Non-fatal persistence error.
    }
  }

  pickOrder(upstream: UpstreamProfile): Array<{ index: number; key: string; masked: string }> {
    const keys = keysOfUpstream(upstream);
    if (keys.length <= 1) {
      const key = keys[0] ?? upstream.apiKey ?? "";
      return [{ index: 0, key, masked: maskApiKey(key) }];
    }
    const now = this.now();
    const start = (this.cursors.get(upstream.id) ?? 0) % keys.length;
    this.cursors.set(upstream.id, (start + 1) % keys.length);

    const healthy: Array<{ index: number; key: string; masked: string }> = [];
    const cooling: Array<{ index: number; key: string; masked: string; until: number }> = [];
    const dead: Array<{ index: number; key: string; masked: string }> = [];

    for (let offset = 0; offset < keys.length; offset++) {
      const index = (start + offset) % keys.length;
      const key = keys[index]!;
      const item = { index, key, masked: maskApiKey(key) };
      const id = this.slotKey(upstream.id, index);
      if (this.sticky.has(id)) {
        dead.push(item);
        continue;
      }
      const until = this.cooldowns.get(id) ?? 0;
      if (until > now) {
        cooling.push({ ...item, until });
      } else {
        if (until > 0) this.cooldowns.delete(id);
        healthy.push(item);
      }
    }

    cooling.sort((a, b) => a.until - b.until);
    if (healthy.length > 0) {
      return [...healthy, ...cooling.map(({ until: _u, ...rest }) => rest)];
    }
    if (cooling.length > 0) {
      return cooling.map(({ until: _u, ...rest }) => rest);
    }
    // All keys marked dead -> still probe 1 so the caller gets the live upstream error.
    return [dead[0]!];
  }

  recordRateLimit(upstreamId: string, keyIndex: number, cooldownMs = 30_000): void {
    this.cooldowns.set(this.slotKey(upstreamId, keyIndex), this.now() + Math.max(1_000, cooldownMs));
  }

  recordHardFailure(upstreamId: string, keyIndex: number, key: string, statusCode: number): void {
    const status: KeyHardStatus = statusCode === 402 ? "exhausted" : "invalid";
    this.sticky.set(this.slotKey(upstreamId, keyIndex), {
      upstreamId,
      keyIndex,
      keyMasked: maskApiKey(key),
      status,
      statusCode,
      markedAt: new Date(this.now()).toISOString(),
    });
    this.save();
  }

  recordSuccess(upstreamId: string, keyIndex: number): void {
    const id = this.slotKey(upstreamId, keyIndex);
    this.cooldowns.delete(id);
    if (this.sticky.delete(id)) {
      this.save();
    }
  }

  clearUpstream(upstreamId?: string): void {
    let changed = false;
    if (!upstreamId) {
      this.cooldowns.clear();
      if (this.sticky.size > 0) {
        this.sticky.clear();
        changed = true;
      }
    } else {
      const prefix = `${upstreamId}::`;
      for (const k of [...this.cooldowns.keys()]) {
        if (k.startsWith(prefix)) this.cooldowns.delete(k);
      }
      for (const k of [...this.sticky.keys()]) {
        if (k.startsWith(prefix)) {
          this.sticky.delete(k);
          changed = true;
        }
      }
    }
    if (changed) this.save();
  }

  getStickyAlerts(): StickyKeyAlert[] {
    return [...this.sticky.values()].sort(
      (a, b) => a.upstreamId.localeCompare(b.upstreamId) || a.keyIndex - b.keyIndex,
    );
  }
}
