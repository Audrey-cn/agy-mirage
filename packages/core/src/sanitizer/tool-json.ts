/**
 * Salvage dirty/truncated tool-call argument JSON and assign stable tool call IDs.
 */
import type { SanitizerAuditEvent } from "../types.js";

export function salvageToolArguments(raw: string, audits: SanitizerAuditEvent[]): Record<string, unknown> {
  const direct = tryParseObject(raw || "{}");
  if (direct) return direct;

  const fenced = stripCodeFences(raw);
  const candidates = new Set<string>();
  for (const base of [raw, fenced]) {
    addCandidate(candidates, base);
    addCandidate(candidates, extractBalancedObject(base));
    addCandidate(candidates, closeUnclosedJson(base));
  }

  for (const candidate of candidates) {
    const parsed = tryParseObject(candidate);
    if (parsed) {
      audits.push({ rule: "tool_json_salvaged", detail: "Salvaged malformed tool arguments JSON" });
      return parsed;
    }
  }

  return { _raw: raw };
}

export class ToolCallIdTracker {
  private readonly byName = new Map<string, string>();
  private readonly ids = new Set<string>();
  private sequence = 0;

  registerCall(name: string, existingId?: string): string {
    const id = existingId ?? this.nextId(name);
    this.byName.set(name, id);
    this.ids.add(id);
    return id;
  }

  resolveResponseId(name: string, existingId?: string): { id: string; orphan: boolean } {
    if (existingId && this.ids.has(existingId)) return { id: existingId, orphan: false };
    const known = this.byName.get(name);
    if (known) return { id: known, orphan: false };
    const id = existingId ?? this.nextId(name);
    this.byName.set(name, id);
    this.ids.add(id);
    return { id, orphan: true };
  }

  private nextId(name: string): string {
    this.sequence++;
    const hash = fnv1a(name).toString(16).padStart(8, "0").slice(-8);
    return `call_${String(this.sequence).padStart(3, "0")}_${hash}`;
  }
}

function tryParseObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through to the next salvage candidate
  }
  return undefined;
}

function addCandidate(set: Set<string>, value: string): void {
  const trimmed = value.trim();
  if (trimmed) set.add(trimmed);
}

function stripCodeFences(text: string): string {
  const match = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  return match?.[1]?.trim() ?? text;
}

/** Slice off trailing garbage and glued JSON after the first balanced object. */
function extractBalancedObject(text: string): string {
  const start = text.indexOf("{");
  if (start < 0) return text;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text;
}

/** Close unterminated strings/brackets/braces so a truncated payload parses. */
function closeUnclosedJson(text: string): string {
  const start = text.indexOf("{");
  if (start < 0) return text;

  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") stack.push("}");
    else if (char === "[") stack.push("]");
    else if (char === "}" || char === "]") stack.pop();
  }

  let closed = text.slice(start);
  if (inString) closed += '"';
  while (stack.length > 0) closed += stack.pop() ?? "";
  return closed;
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
