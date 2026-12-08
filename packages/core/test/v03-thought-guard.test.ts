import { describe, expect, it } from "vitest";
import {
  buildThoughtContinuationBody,
  DEFAULT_SANITIZER_FLAGS,
  executeWithFailover,
  extractThoughtOnlyOverflow,
  ThinkingRunawayGuard,
  type GenAIStreamFrame,
  type ResolvedExecutionPlan,
  type TopologyContext,
  type UpstreamProfile,
} from "../src/index.js";

describe("v0.3 Glass-Box Thought Guard & Continuation Rescue", () => {
  it("detects pure thought_limit runaway when zero answer text appears", () => {
    const guard = new ThinkingRunawayGuard({ maxThoughtChars: 200 });
    expect(guard.observeFrame({ candidates: [{ content: { role: "model", parts: [{ thought: true, text: "A".repeat(120) }] } }] })).toBeUndefined();
    expect(guard.observeFrame({ candidates: [{ content: { role: "model", parts: [{ thought: true, text: "B".repeat(100) }] } }] })).toBe("thought_limit");
  });

  it("detects repetition_loop in pure thinking stream without false positives after answer starts", () => {
    const guard = new ThinkingRunawayGuard({ maxThoughtChars: 50_000, repetitionWindow: 60, repetitionThreshold: 3 });
    const loopSentence = "Wait let me double check the exact config file path again carefully. ";
    let reason;
    for (let i = 0; i < 6; i++) {
      reason = guard.observeFrame({ candidates: [{ content: { role: "model", parts: [{ thought: true, text: loopSentence }] } }] });
      if (reason) break;
    }
    expect(reason).toBe("repetition_loop");

    // Once answer text appears, guard must NOT trigger
    const okGuard = new ThinkingRunawayGuard({ maxThoughtChars: 100 });
    okGuard.observeFrame({ candidates: [{ content: { role: "model", parts: [{ text: "Final answer." }] } }] });
    expect(okGuard.observeFrame({ candidates: [{ content: { role: "model", parts: [{ thought: true, text: "X".repeat(500) }] } }] })).toBeUndefined();
  });

  it("detects thought-only MAX_TOKENS overflow and builds Thought-to-Answer continuation body", () => {
    const overflowFrame: GenAIStreamFrame = {
      candidates: [{
        finishReason: "MAX_TOKENS",
        content: { role: "model", parts: [{ thought: true, text: "Step 1: inspect schema. Step 2: update port." }] },
      }],
    };
    const thought = extractThoughtOnlyOverflow(overflowFrame);
    expect(thought).toContain("Step 1");

    const cont = buildThoughtContinuationBody(
      { contents: [{ role: "user", parts: [{ text: "Fix the bug" }] }], generationConfig: { thinkingConfig: { thinkingBudget: 8192 } } },
      thought!,
    );
    expect(cont.generationConfig?.thinkingConfig).toBeUndefined();
    expect(cont.contents).toHaveLength(3);
    expect(cont.contents?.[1]?.parts[0]?.text).toContain("Step 1");
  });

  it("executes Thought-to-Answer Continuation rescue on non-streaming MAX_TOKENS thought-only response", async () => {
    const prevFetch = globalThis.fetch;
    let callCount = 0;
    const seenBodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
      callCount++;
      seenBodies.push(JSON.parse(String(init?.body ?? "{}")));
      if (callCount === 1) {
        return Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          stop_reason: "max_tokens",
          content: [{ type: "thinking", thinking: "Deep analysis about port binding and schema..." }],
          usage: { input_tokens: 100, output_tokens: 4096 },
        });
      }
      return Response.json({
        id: "msg_2",
        type: "message",
        role: "assistant",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Converged final answer." }],
        usage: { input_tokens: 150, output_tokens: 20 },
      });
    }) as typeof fetch;

    try {
      const upstream: UpstreamProfile = {
        id: "mm",
        name: "MiniMax",
        protocol: "anthropic",
        baseUrl: "https://fixture.invalid/anthropic",
        apiKey: "sk-test",
        enabled: true,
        sanitizer: { ...DEFAULT_SANITIZER_FLAGS },
      };
      const ctx: TopologyContext = {
        requestId: "req-rescue",
        slotId: "mm-slot",
        isStream: false,
        signal: new AbortController().signal,
        audits: [],
        body: { contents: [{ role: "user", parts: [{ text: "Solve this" }] }] },
      };
      const plan: ResolvedExecutionPlan = {
        targets: [{ upstream, model: "MiniMax-M4" }],
        transformedBody: ctx.body,
      };
      const res = await executeWithFailover(ctx, plan, {
        attempts: [],
        maxTransientRetries: 0,
        onFirstChunk() {},
        async writeSse() {},
      });
      expect(callCount).toBe(2);
      expect(seenBodies[1]?.thinking).toEqual({ type: "disabled" });
      expect(ctx.audits.some(a => a.rule === "thinking_runaway_rescued")).toBe(true);
      const frame = res.response as GenAIStreamFrame;
      expect(frame.candidates?.[0]?.content?.parts?.[0]?.text).toBe("Converged final answer.");
    } finally {
      globalThis.fetch = prevFetch;
    }
  });
});
