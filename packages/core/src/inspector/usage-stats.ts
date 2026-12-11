import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite, isMissing, jsonText, object } from "../config/atomic.js";
import type { InspectorRecord } from "../types.js";

export type StatsPeriod = "day" | "week" | "month" | "year";

export interface DailyModelStats {
  requests: number;
  tokens: number;
  errors: number;
  totalLatencyMs: number;
}

export interface DailyUsageBucket {
  date: string; // YYYY-MM-DD (local time)
  requests: number;
  success: number;
  errors: number;
  failovers: number;
  promptTokens: number;
  cachedTokens?: number;
  completionTokens: number;
  totalTokens: number;
  partialUsageRequests?: number;
  totalLatencyMs: number;
  models: Record<string, DailyModelStats>;
  fixes: Record<string, number>;
}

interface UsageStatsFile {
  version: 1;
  days: Record<string, DailyUsageBucket>;
}

export interface AggregatedUsageStats {
  period: StatsPeriod;
  requests: number;
  success: number;
  errors: number;
  failovers: number;
  promptTokens: number;
  cachedTokens: number;
  cacheHitRate: number;
  completionTokens: number;
  totalTokens: number;
  partialUsageRequests?: number;
  avgLatencyMs: number;
  totalFixes: number;
  fixes: Record<string, number>;
  models: Array<{
    model: string;
    requests: number;
    tokens: number;
    errors: number;
    avgLatencyMs: number;
  }>;
  daily: Array<{
    date: string;
    requests: number;
    tokens: number;
    fixes: number;
  }>;
}

function localDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function periodCutoff(period: StatsPeriod, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "week") d.setDate(d.getDate() - 6);
  else if (period === "month") d.setDate(d.getDate() - 29);
  else if (period === "year") d.setDate(d.getDate() - 364);
  return localDateKey(d);
}

function emptyBucket(date: string): DailyUsageBucket {
  return {
    date,
    requests: 0,
    success: 0,
    errors: 0,
    failovers: 0,
    promptTokens: 0,
    cachedTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    totalLatencyMs: 0,
    models: {},
    fixes: {},
  };
}

/**
 * Lightweight local-only aggregated usage & sanitizer protection tracker.
 * Stores ZERO prompt/response content — only numeric counters per day/model/rule.
 */
export class UsageStatsStore {
  private readonly filePath: string;
  private state: UsageStatsFile;

  constructor(dataDir: string) {
    this.filePath = join(dataDir, "usage-stats.json");
    this.state = this.load();
  }

  private load(): UsageStatsFile {
    try {
      const parsed = object(JSON.parse(readFileSync(this.filePath, "utf8")));
      if (parsed.version === 1 && parsed.days && typeof parsed.days === "object" && !Array.isArray(parsed.days)) {
        return { version: 1, days: parsed.days as Record<string, DailyUsageBucket> };
      }
    } catch (error) {
      if (!isMissing(error)) {
        // Corrupt stats file never blocks gateway startup.
      }
    }
    return { version: 1, days: {} };
  }

  private save(): void {
    // Keep at most 400 recent days to bound file size cleanly.
    const keys = Object.keys(this.state.days).sort();
    if (keys.length > 400) {
      for (const old of keys.slice(0, keys.length - 400)) delete this.state.days[old];
    }
    try {
      atomicWrite(this.filePath, jsonText(this.state));
    } catch {
      // Telemetry write failure must never disrupt live proxying.
    }
  }

  record(entry: InspectorRecord): void {
    const dayKey = localDateKey(new Date(entry.timestamp || Date.now()));
    const bucket = this.state.days[dayKey] ?? (this.state.days[dayKey] = emptyBucket(dayKey));
    bucket.requests += 1;
    if (entry.sanitizations.some(a => a.continuation?.usageComplete === false || a.rule === "tool_arguments_retry")) {
      bucket.partialUsageRequests = (bucket.partialUsageRequests ?? 0) + 1;
    }
    const ok = entry.statusCode >= 200 && entry.statusCode < 400;
    if (ok) bucket.success += 1;
    else bucket.errors += 1;
    bucket.failovers += entry.failoverAttempts.length;
    const prompt = entry.usage?.promptTokenCount ?? 0;
    const cached = entry.usage?.cachedContentTokenCount ?? 0;
    const completion = entry.usage?.candidatesTokenCount ?? 0;
    const total = entry.usage?.totalTokenCount ?? (prompt + completion);
    bucket.promptTokens += prompt;
    bucket.cachedTokens = (bucket.cachedTokens ?? 0) + cached;
    bucket.completionTokens += completion;
    bucket.totalTokens += total;
    const latency = Math.max(0, Math.round(entry.totalMs || 0));
    bucket.totalLatencyMs += latency;

    const modelKey = entry.targetModel || entry.slotId || "unknown";
    const m = bucket.models[modelKey] ?? (bucket.models[modelKey] = { requests: 0, tokens: 0, errors: 0, totalLatencyMs: 0 });
    m.requests += 1;
    m.tokens += total;
    if (!ok) m.errors += 1;
    m.totalLatencyMs += latency;

    for (const audit of entry.sanitizations) {
      const weight = typeof audit.count === "number" && audit.count > 0 ? audit.count : 1;
      bucket.fixes[audit.rule] = (bucket.fixes[audit.rule] ?? 0) + weight;
    }

    this.save();
  }

  clear(): void {
    this.state = { version: 1, days: {} };
    this.save();
  }

  query(period: StatsPeriod): AggregatedUsageStats {
    const cutoff = periodCutoff(period);
    const matching = Object.values(this.state.days)
      .filter(b => b.date >= cutoff)
      .sort((a, b) => a.date.localeCompare(b.date));

    let requests = 0;
    let success = 0;
    let errors = 0;
    let failovers = 0;
    let promptTokens = 0;
    let cachedTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let totalLatencyMs = 0;
    const fixes: Record<string, number> = {};
    const modelMap = new Map<string, DailyModelStats>();
    const daily: AggregatedUsageStats["daily"] = [];

    for (const b of matching) {
      requests += b.requests;
      success += b.success;
      errors += b.errors;
      failovers += b.failovers;
      promptTokens += b.promptTokens;
      cachedTokens += b.cachedTokens ?? 0;
      completionTokens += b.completionTokens;
      totalTokens += b.totalTokens;
      totalLatencyMs += b.totalLatencyMs;
      let dayFixes = 0;
      for (const [rule, count] of Object.entries(b.fixes)) {
        fixes[rule] = (fixes[rule] ?? 0) + count;
        dayFixes += count;
      }
      for (const [model, ms] of Object.entries(b.models)) {
        const cur = modelMap.get(model) ?? { requests: 0, tokens: 0, errors: 0, totalLatencyMs: 0 };
        cur.requests += ms.requests;
        cur.tokens += ms.tokens;
        cur.errors += ms.errors;
        cur.totalLatencyMs += ms.totalLatencyMs;
        modelMap.set(model, cur);
      }
      daily.push({ date: b.date, requests: b.requests, tokens: b.totalTokens, fixes: dayFixes });
    }

    const totalFixes = Object.values(fixes).reduce((sum, n) => sum + n, 0);
    const models = [...modelMap.entries()]
      .map(([model, ms]) => ({
        model,
        requests: ms.requests,
        tokens: ms.tokens,
        errors: ms.errors,
        avgLatencyMs: ms.requests ? Math.round(ms.totalLatencyMs / ms.requests) : 0,
      }))
      .sort((a, b) => b.tokens - a.tokens || b.requests - a.requests);

    return {
      period,
      requests,
      success,
      errors,
      failovers,
      promptTokens,
      cachedTokens,
      cacheHitRate: promptTokens > 0 ? Math.min(100, Math.round((cachedTokens / promptTokens) * 100)) : 0,
      completionTokens,
      totalTokens,
      partialUsageRequests: matching.reduce((sum, day) => sum + (day.partialUsageRequests ?? 0), 0),
      avgLatencyMs: requests ? Math.round(totalLatencyMs / requests) : 0,
      totalFixes,
      fixes,
      models,
      daily,
    };
  }
}
