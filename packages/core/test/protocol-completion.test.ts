import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  buildAnthropicRequest,
  buildOpenAIRequest,
  buildOpenAIResponsesRequest,
  DEFAULT_SANITIZER_FLAGS,
  type GenAIRequestBody,
  type SanitizerAuditEvent,
  type UpstreamProfile,
} from "../src/index.js";
import { anthropicToGenAI, openaiToGenAI } from "../src/adapters/inbound.js";

const sampleTools: GenAIRequestBody["tools"] = [{
  functionDeclarations: [
    { name: "read_file", description: "Read a file", parameters: { type: "object", properties: { path: { type: "string" } } } },
    { name: "finish", description: "Finish task", parameters: { type: "object", properties: { answer: { type: "string" } } } },
  ],
}];

const baseUpstream: UpstreamProfile = {
  id: "u1",
  name: "Test",
  protocol: "openai",
  baseUrl: "https://api.example.com/v1",
  apiKey: "sk-test",
  enabled: true,
  sanitizer: { ...DEFAULT_SANITIZER_FLAGS },
};

describe("Protocol Completion #1: toolConfig bidirectional mapping", () => {
  it("maps GenAI toolConfig (ANY single/multi, NONE, AUTO) cleanly to OpenAI Chat & Responses", () => {
    // 1. ANY + single allowedFunctionName -> forced function object & narrowed tools
    const bodySingle: GenAIRequestBody = {
      contents: [{ role: "user", parts: [{ text: "Done" }] }],
      tools: sampleTools,
      toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames: ["finish"] } },
    };
    const audits1: SanitizerAuditEvent[] = [];
    const oaiChat = buildOpenAIRequest("gpt-4o", bodySingle, false, baseUpstream, {}, audits1) as {
      tools?: Array<{ function: { name: string } }>;
      tool_choice?: unknown;
    };
    assert.deepEqual(oaiChat.tool_choice, { type: "function", function: { name: "finish" } });
    assert.equal(oaiChat.tools?.length, 1);
    assert.equal(oaiChat.tools?.[0]?.function.name, "finish");
    assert.ok(audits1.some(a => a.rule === "tool_config_mapped"));

    // Responses API uses flat { type: "function", name }
    const oaiResp = buildOpenAIResponsesRequest("gpt-5", bodySingle, false, { ...baseUpstream, protocol: "openai-responses" }, {}, []) as {
      tool_choice?: unknown;
    };
    assert.deepEqual(oaiResp.tool_choice, { type: "function", name: "finish" });

    // 2. NONE -> tool_choice: "none"
    const bodyNone: GenAIRequestBody = {
      contents: [{ role: "user", parts: [{ text: "Just answer" }] }],
      tools: sampleTools,
      toolConfig: { functionCallingConfig: { mode: "NONE" } },
    };
    const oaiNone = buildOpenAIRequest("gpt-4o", bodyNone, false, baseUpstream, {}, []) as { tool_choice?: unknown };
    assert.equal(oaiNone.tool_choice, "none");

    // 3. Empty tools must NEVER emit tool_choice (prevents HTTP 400)
    const bodyNoTools: GenAIRequestBody = {
      contents: [{ role: "user", parts: [{ text: "Hi" }] }],
      toolConfig: { functionCallingConfig: { mode: "ANY" } },
    };
    const oaiNoTools = buildOpenAIRequest("gpt-4o", bodyNoTools, false, baseUpstream, {}, []) as { tool_choice?: unknown };
    assert.equal(oaiNoTools.tool_choice, undefined);
  });

  it("maps toolConfig to Anthropic Messages and auto-downgrades ANY -> auto when extended thinking is enabled", () => {
    const anthUpstream: UpstreamProfile = { ...baseUpstream, protocol: "anthropic" };
    const bodySingle: GenAIRequestBody = {
      contents: [{ role: "user", parts: [{ text: "Finish now" }] }],
      tools: sampleTools,
      toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames: ["finish"] } },
    };

    // Without thinking: forces exact tool
    const reqNormal = buildAnthropicRequest("claude-sonnet-4-5", bodySingle, false, anthUpstream, {}, []) as {
      tool_choice?: unknown;
      tools?: Array<{ name: string }>;
    };
    assert.deepEqual(reqNormal.tool_choice, { type: "tool", name: "finish" });
    assert.equal(reqNormal.tools?.length, 1);

    // With extended thinking enabled: Anthropic forbids forced tool_choice -> auto-downgrades to { type: "auto" }
    const auditsThink: SanitizerAuditEvent[] = [];
    const reqThinking = buildAnthropicRequest("claude-sonnet-4-5", bodySingle, false, anthUpstream, { effort: "high" }, auditsThink) as {
      thinking?: { type: string };
      tool_choice?: unknown;
    };
    assert.equal(reqThinking.thinking?.type, "enabled");
    assert.deepEqual(reqThinking.tool_choice, { type: "auto" });
    assert.ok(auditsThink.some(a => a.rule === "tool_config_mapped" && a.detail.includes("Downgraded")));
  });

  it("parses inbound OpenAI & Anthropic tool_choice into canonical GenAI toolConfig", () => {
    const fromOai = openaiToGenAI({
      model: "slot-1",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ type: "function", function: { name: "finish", parameters: { type: "object" } } }],
      tool_choice: { type: "function", function: { name: "finish" } },
    });
    assert.deepEqual(fromOai.body.toolConfig, {
      functionCallingConfig: { mode: "ANY", allowedFunctionNames: ["finish"] },
    });

    const fromAnth = anthropicToGenAI({
      model: "slot-1",
      max_tokens: 64,
      messages: [{ role: "user", content: "hi" }],
      tools: [{ name: "finish", input_schema: { type: "object" } }],
      tool_choice: { type: "any" },
    });
    assert.deepEqual(fromAnth.body.toolConfig, {
      functionCallingConfig: { mode: "ANY" },
    });
  });
});
