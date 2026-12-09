import type { GenAIRequestBody, GenAIStreamFrame } from "../types.js";

export type RunawayReason = "thought_limit" | "repetition_loop";

export interface BuiltInGuardProfile {
  tier: "strict" | "standard";
  maxThoughtChars: number;
  streamIdleTimeoutMs: number;
  reasonZh: string;
  reasonEn: string;
}

const STRICT_THOUGHT_PATTERN = /minimax|doubao|seed[-_]?thinking|qwq|deepseek[-_]?r1|reasoner/i;

/**
 * Built-in model-aware guard template so users get safe defaults with zero manual tuning:
 * - High-risk unbounded-thinking models (MiniMax, Doubao/Volcengine, QwQ, DeepSeek R1/reasoner) -> Strict (12K chars / 35s)
 * - Standard models -> Standard (28K chars / 60s)
 */
export function resolveBuiltInGuardProfile(modelId: string, baseUrl = ""): BuiltInGuardProfile {
  if (STRICT_THOUGHT_PATTERN.test(modelId) || /minimax\.cn|volces\.com/i.test(baseUrl)) {
    return {
      tier: "strict",
      maxThoughtChars: 12_000,
      streamIdleTimeoutMs: 35_000,
      reasonZh: "自动匹配高风险长思考模型（严格防空转：12,000 字 / 35 秒）",
      reasonEn: "Auto-matched unbounded-thinking model (Strict: 12K chars / 35s)",
    };
  }
  return {
    tier: "standard",
    maxThoughtChars: 28_000,
    streamIdleTimeoutMs: 60_000,
    reasonZh: "自动匹配标准守护（28,000 字 / 60 秒）",
    reasonEn: "Auto-matched standard guard (28K chars / 60s)",
  };
}

export interface ThoughtGuardOptions {
  /** Max pure-thought chars allowed before any answer text or tool call appears. Default: 28000 (~14K-18K tokens). */
  maxThoughtChars?: number;
  /** Minimum chunk size for repetition loop detection. Default: 120 chars. */
  repetitionWindow?: number;
  /** Number of repeated windows required to trigger repetition_loop. Default: 3. */
  repetitionThreshold?: number;
}

/**
 * Monitors streamed GenAI frames for runaway thinking (infinite reasoning or repetition loops
 * with zero answer text / tool calls emitted).
 */
export class ThinkingRunawayGuard {
  private readonly maxThoughtChars: number;
  private readonly repetitionWindow: number;
  private readonly repetitionThreshold: number;
  private thoughtBuffer = "";
  private hasAnswerOrTool = false;
  private triggered: RunawayReason | undefined;

  constructor(options: ThoughtGuardOptions = {}) {
    this.maxThoughtChars = options.maxThoughtChars ?? 28_000;
    this.repetitionWindow = options.repetitionWindow ?? 120;
    this.repetitionThreshold = options.repetitionThreshold ?? 3;
  }

  get thoughtChars(): number {
    return this.thoughtBuffer.length;
  }

  get thoughtText(): string {
    return this.thoughtBuffer;
  }

  get answered(): boolean {
    return this.hasAnswerOrTool;
  }

  get runawayReason(): RunawayReason | undefined {
    return this.triggered;
  }

  observeFrame(frame: GenAIStreamFrame): RunawayReason | undefined {
    if (this.hasAnswerOrTool || this.triggered) return this.triggered;
    for (const cand of frame.candidates ?? []) {
      for (const part of cand.content?.parts ?? []) {
        if (part.functionCall || (!part.thought && typeof part.text === "string" && part.text.trim().length > 0)) {
          this.hasAnswerOrTool = true;
          return undefined;
        }
        if (part.thought && typeof part.text === "string") {
          this.thoughtBuffer += part.text;
        }
      }
    }
    if (this.thoughtBuffer.length >= this.maxThoughtChars) {
      this.triggered = "thought_limit";
      return this.triggered;
    }
    if (this.detectRepetitionLoop()) {
      this.triggered = "repetition_loop";
      return this.triggered;
    }
    return undefined;
  }

  observeSseChunk(chunk: string | Uint8Array): RunawayReason | undefined {
    if (this.hasAnswerOrTool || this.triggered) return this.triggered;
    const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const reason = this.observeFrame(JSON.parse(payload) as GenAIStreamFrame);
        if (reason) return reason;
      } catch {
        // Partial JSON line; ignore safely.
      }
    }
    return undefined;
  }

  private detectRepetitionLoop(): boolean {
    const win = this.repetitionWindow;
    const normalized = this.thoughtBuffer.replace(/\s+/g, " ").trim();
    if (normalized.length < win * this.repetitionThreshold) return false;
    const tail = normalized.slice(-win * (this.repetitionThreshold + 4));
    const needle = tail.slice(-win);
    if (needle.length < win) return false;
    let count = 0;
    let pos = 0;
    while (pos <= tail.length - win) {
      const idx = tail.indexOf(needle, pos);
      if (idx === -1) break;
      count++;
      if (count >= this.repetitionThreshold) return true;
      pos = idx + Math.max(1, Math.floor(win / 2));
    }
    return false;
  }
}

/**
 * Checks whether a non-streaming response exhausted output tokens purely on thinking
 * without producing any answer text or tool calls.
 */
export function extractThoughtOnlyOverflow(frame: GenAIStreamFrame | undefined): string | undefined {
  if (!frame?.candidates?.length) return undefined;
  let thought = "";
  let hasAnswer = false;
  let hitMaxTokens = false;
  for (const cand of frame.candidates) {
    if (cand.finishReason === "MAX_TOKENS") hitMaxTokens = true;
    for (const part of cand.content?.parts ?? []) {
      if (part.functionCall || (!part.thought && typeof part.text === "string" && part.text.trim().length > 0)) {
        hasAnswer = true;
      } else if (part.thought && typeof part.text === "string") {
        thought += part.text;
      }
    }
  }
  if (hitMaxTokens && !hasAnswer && thought.trim().length > 0) return thought;
  return undefined;
}

/**
 * Thought-to-Answer Continuation: preserves the useful leading portion of the model's
 * reasoning (stripping trailing repetition) and asks it to immediately produce the final
 * answer or tool call with thinking disabled.
 */
export function buildThoughtContinuationBody(
  originalBody: GenAIRequestBody,
  thoughtText: string,
  maxSummaryChars = 4000,
): GenAIRequestBody {
  const cleaned = thoughtText.trim().slice(0, maxSummaryChars).trimEnd();
  const nextGen = originalBody.generationConfig ? { ...originalBody.generationConfig } : {};
  delete nextGen.thinkingConfig;
  return {
    ...originalBody,
    generationConfig: nextGen,
    contents: [
      ...(originalBody.contents ?? []),
      {
        role: "model",
        parts: [{ text: `[Reasoning draft before convergence]\n${cleaned}` }],
      },
      {
        role: "user",
        parts: [{
          text: "Your reasoning is complete. Based on the analysis above, output the final answer or required tool call directly now without any further extended thinking.",
        }],
      },
    ],
  };
}
