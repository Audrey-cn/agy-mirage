import { randomUUID } from "node:crypto";
import { object } from "../config/atomic.js";
import type { GenAIContent, GenAIPart, GenAIRequestBody, GenAIStreamFrame } from "../types.js";

function parseDataUrl(url: string): { mimeType: string; data: string } | undefined {
  const m = /^data:([^;,]+);base64,(.+)$/i.exec(url.trim());
  return m ? { mimeType: m[1]!, data: m[2]! } : undefined;
}

function safeJson(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // Keep raw string fallback.
    }
    return { _raw: raw };
  }
  return {};
}

export function openaiToGenAI(raw: unknown): { model: string; isStream: boolean; body: GenAIRequestBody } {
  const req = object(raw);
  const model = typeof req.model === "string" ? req.model.trim() : "";
  const isStream = req.stream === true;
  const sysParts: GenAIPart[] = [];
  const contents: GenAIContent[] = [];

  if (Array.isArray(req.messages)) {
    for (const entry of req.messages) {
      const msg = object(entry);
      const role = typeof msg.role === "string" ? msg.role : "user";
      if (role === "system" || role === "developer") {
        if (typeof msg.content === "string" && msg.content) {
          sysParts.push({ text: msg.content });
        } else if (Array.isArray(msg.content)) {
          for (const block of msg.content) {
            const b = object(block);
            if (b.type === "text" && typeof b.text === "string") sysParts.push({ text: b.text });
          }
        }
        continue;
      }

      if (role === "tool") {
        const toolCallId = typeof msg.tool_call_id === "string" ? msg.tool_call_id : undefined;
        const name = typeof msg.name === "string" ? msg.name : "tool";
        contents.push({
          role: "user",
          parts: [{ functionResponse: { id: toolCallId, name, response: msg.content ?? "" } }],
        });
        continue;
      }

      const parts: GenAIPart[] = [];
      if (role === "assistant" && typeof msg.reasoning_content === "string" && msg.reasoning_content) {
        parts.push({ text: msg.reasoning_content, thought: true });
      }
      if (typeof msg.content === "string" && msg.content) {
        parts.push({ text: msg.content });
      } else if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          const b = object(block);
          if (b.type === "text" && typeof b.text === "string") {
            parts.push({ text: b.text });
          } else if (b.type === "image_url") {
            const urlObj = typeof b.image_url === "string" ? b.image_url : String(object(b.image_url).url ?? "");
            const inline = parseDataUrl(urlObj);
            if (inline) parts.push({ inlineData: inline });
          }
        }
      }
      if (role === "assistant" && Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          const call = object(tc);
          const fn = object(call.function);
          if (typeof fn.name === "string") {
            parts.push({
              functionCall: {
                id: typeof call.id === "string" ? call.id : undefined,
                name: fn.name,
                args: safeJson(fn.arguments),
              },
            });
          }
        }
      }
      if (parts.length) {
        contents.push({ role: role === "assistant" ? "model" : "user", parts });
      }
    }
  }

  const tools = Array.isArray(req.tools)
    ? [{
        functionDeclarations: req.tools.flatMap(entry => {
          const t = object(entry);
          const fn = t.type === "function" ? object(t.function) : t;
          if (typeof fn.name !== "string") return [];
          return [{
            name: fn.name,
            description: typeof fn.description === "string" ? fn.description : undefined,
            parameters: fn.parameters && typeof fn.parameters === "object" ? fn.parameters as Record<string, unknown> : undefined,
          }];
        }),
      }].filter(g => g.functionDeclarations.length > 0)
    : undefined;

  const maxOut = typeof req.max_completion_tokens === "number"
    ? req.max_completion_tokens
    : typeof req.max_tokens === "number" ? req.max_tokens : undefined;
  const generationConfig: GenAIRequestBody["generationConfig"] = {};
  if (maxOut && maxOut > 0) generationConfig.maxOutputTokens = maxOut;
  if (typeof req.temperature === "number") generationConfig.temperature = req.temperature;
  if (typeof req.top_p === "number") generationConfig.topP = req.top_p;
  if (typeof req.stop === "string") generationConfig.stopSequences = [req.stop];
  else if (Array.isArray(req.stop)) generationConfig.stopSequences = req.stop.filter((s): s is string => typeof s === "string");
  if (typeof req.reasoning_effort === "string") {
    generationConfig.thinkingConfig = { thinkingLevel: req.reasoning_effort };
  }

  let toolConfig: GenAIRequestBody["toolConfig"];
  if (req.tool_choice === "none") {
    toolConfig = { functionCallingConfig: { mode: "NONE" } };
  } else if (req.tool_choice === "auto") {
    toolConfig = { functionCallingConfig: { mode: "AUTO" } };
  } else if (req.tool_choice === "required") {
    toolConfig = { functionCallingConfig: { mode: "ANY" } };
  } else if (req.tool_choice && typeof req.tool_choice === "object") {
    const tc = object(req.tool_choice);
    const fnName = typeof tc.name === "string"
      ? tc.name
      : (tc.function && typeof tc.function === "object" && typeof object(tc.function).name === "string"
        ? object(tc.function).name as string
        : undefined);
    if (fnName) toolConfig = { functionCallingConfig: { mode: "ANY", allowedFunctionNames: [fnName] } };
  }

  return {
    model,
    isStream,
    body: {
      ...(sysParts.length ? { systemInstruction: { parts: sysParts } } : {}),
      contents,
      ...(tools?.length ? { tools } : {}),
      ...(toolConfig ? { toolConfig } : {}),
      ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
    },
  };
}

export function anthropicToGenAI(raw: unknown): { model: string; isStream: boolean; body: GenAIRequestBody } {
  const req = object(raw);
  const model = typeof req.model === "string" ? req.model.trim() : "";
  const isStream = req.stream === true;
  const sysParts: GenAIPart[] = [];
  if (typeof req.system === "string" && req.system) {
    sysParts.push({ text: req.system });
  } else if (Array.isArray(req.system)) {
    for (const block of req.system) {
      const b = object(block);
      if (b.type === "text" && typeof b.text === "string") sysParts.push({ text: b.text });
    }
  }

  const contents: GenAIContent[] = [];
  if (Array.isArray(req.messages)) {
    for (const entry of req.messages) {
      const msg = object(entry);
      const role = msg.role === "assistant" ? "model" : "user";
      const parts: GenAIPart[] = [];
      if (typeof msg.content === "string" && msg.content) {
        parts.push({ text: msg.content });
      } else if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          const b = object(block);
          if (b.type === "text" && typeof b.text === "string") {
            parts.push({ text: b.text });
          } else if (b.type === "thinking" && typeof b.thinking === "string") {
            parts.push({
              text: b.thinking,
              thought: true,
              ...(typeof b.signature === "string" ? { thoughtSignature: b.signature } : {}),
            });
          } else if (b.type === "image" || b.type === "document") {
            const src = object(b.source);
            if (src.type === "base64" && typeof src.media_type === "string" && typeof src.data === "string") {
              parts.push({ inlineData: { mimeType: src.media_type, data: src.data } });
            }
          } else if (b.type === "tool_use" && typeof b.name === "string") {
            parts.push({
              functionCall: {
                id: typeof b.id === "string" ? b.id : undefined,
                name: b.name,
                args: safeJson(b.input),
              },
            });
          } else if (b.type === "tool_result") {
            const toolId = typeof b.tool_use_id === "string" ? b.tool_use_id : undefined;
            const attachments: GenAIPart[] = [];
            let textResp = "";
            if (typeof b.content === "string") textResp = b.content;
            else if (Array.isArray(b.content)) {
              for (const sub of b.content) {
                const s = object(sub);
                if (s.type === "text" && typeof s.text === "string") textResp += (textResp ? "\n" : "") + s.text;
                else if (s.type === "image") {
                  const src = object(s.source);
                  if (src.type === "base64" && typeof src.media_type === "string" && typeof src.data === "string") {
                    attachments.push({ inlineData: { mimeType: src.media_type, data: src.data } });
                  }
                }
              }
            }
            parts.push({
              functionResponse: {
                id: toolId,
                name: "tool",
                response: textResp,
                ...(attachments.length ? { parts: attachments } : {}),
              },
            });
          }
        }
      }
      if (parts.length) contents.push({ role, parts });
    }
  }

  let hasAnthropicWebSearch = false;
  const fnDecls = Array.isArray(req.tools)
    ? req.tools.flatMap(entry => {
        const t = object(entry);
        const typeStr = typeof t.type === "string" ? t.type : "";
        if (typeStr.startsWith("web_search")) {
          hasAnthropicWebSearch = true;
          return [];
        }
        if (typeof t.name !== "string") return [];
        return [{
          name: t.name,
          description: typeof t.description === "string" ? t.description : undefined,
          parameters: t.input_schema && typeof t.input_schema === "object" ? t.input_schema as Record<string, unknown> : undefined,
        }];
      })
    : [];
  const tools: GenAIRequestBody["tools"] = [
    ...(fnDecls.length ? [{ functionDeclarations: fnDecls }] : []),
    ...(hasAnthropicWebSearch ? [{ googleSearch: {} }] : []),
  ];

  const generationConfig: GenAIRequestBody["generationConfig"] = {};
  if (typeof req.max_tokens === "number" && req.max_tokens > 0) generationConfig.maxOutputTokens = req.max_tokens;
  if (typeof req.temperature === "number") generationConfig.temperature = req.temperature;
  if (typeof req.top_p === "number") generationConfig.topP = req.top_p;
  if (typeof req.top_k === "number") generationConfig.topK = req.top_k;
  if (Array.isArray(req.stop_sequences)) {
    generationConfig.stopSequences = req.stop_sequences.filter((s): s is string => typeof s === "string");
  }
  if (req.thinking && typeof req.thinking === "object") {
    const th = object(req.thinking);
    if (typeof th.budget_tokens === "number" && th.budget_tokens > 0) {
      generationConfig.thinkingConfig = { thinkingBudget: th.budget_tokens, includeThoughts: true };
    }
  }

  let toolConfig: GenAIRequestBody["toolConfig"];
  if (req.tool_choice && typeof req.tool_choice === "object") {
    const tc = object(req.tool_choice);
    if (tc.type === "none") toolConfig = { functionCallingConfig: { mode: "NONE" } };
    else if (tc.type === "auto") toolConfig = { functionCallingConfig: { mode: "AUTO" } };
    else if (tc.type === "any") toolConfig = { functionCallingConfig: { mode: "ANY" } };
    else if (tc.type === "tool" && typeof tc.name === "string" && tc.name) {
      toolConfig = { functionCallingConfig: { mode: "ANY", allowedFunctionNames: [tc.name] } };
    }
  }

  return {
    model,
    isStream,
    body: {
      ...(sysParts.length ? { systemInstruction: { parts: sysParts } } : {}),
      contents,
      ...(tools?.length ? { tools } : {}),
      ...(toolConfig ? { toolConfig } : {}),
      ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
    },
  };
}

function mapFinishToOpenAI(reason?: string, hasTools = false): string {
  if (hasTools) return "tool_calls";
  if (reason === "MAX_TOKENS") return "length";
  if (reason === "SAFETY") return "content_filter";
  return "stop";
}

function mapFinishToAnthropic(reason?: string, hasTools = false): string {
  if (hasTools) return "tool_use";
  if (reason === "MAX_TOKENS") return "max_tokens";
  return "end_turn";
}

export function genAIFrameToOpenAIChat(frame: GenAIStreamFrame, model: string, id = `chatcmpl-${randomUUID()}`) {
  const parts = frame.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter(p => !p.thought && typeof p.text === "string").map(p => p.text!).join("");
  const reasoning = parts.filter(p => p.thought && typeof p.text === "string").map(p => p.text!).join("");
  const toolCalls = parts.filter(p => p.functionCall).map((p, idx) => ({
    id: p.functionCall!.id || `call_${idx}_${randomUUID().slice(0, 8)}`,
    type: "function",
    function: { name: p.functionCall!.name, arguments: JSON.stringify(p.functionCall!.args ?? {}) },
  }));
  const usage = frame.usageMetadata;
  return {
    id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{
      index: 0,
      message: {
        role: "assistant",
        content: text || (toolCalls.length ? null : ""),
        ...(reasoning ? { reasoning_content: reasoning } : {}),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
      finish_reason: mapFinishToOpenAI(frame.candidates?.[0]?.finishReason, toolCalls.length > 0),
    }],
    ...(usage ? {
      usage: {
        prompt_tokens: usage.promptTokenCount,
        completion_tokens: usage.candidatesTokenCount,
        total_tokens: usage.totalTokenCount,
        ...(usage.cachedContentTokenCount ? { prompt_tokens_details: { cached_tokens: usage.cachedContentTokenCount } } : {}),
      },
    } : {}),
  };
}

export function genAIFrameToAnthropicMessage(frame: GenAIStreamFrame, model: string, id = `msg_${randomUUID().replace(/-/g, "").slice(0, 24)}`) {
  const parts = frame.candidates?.[0]?.content?.parts ?? [];
  const content: Array<Record<string, unknown>> = [];
  let hasTools = false;
  for (const p of parts) {
    if (p.thought && p.text) {
      content.push({ type: "thinking", thinking: p.text, ...(p.thoughtSignature ? { signature: p.thoughtSignature } : {}) });
    } else if (p.text) {
      content.push({ type: "text", text: p.text });
    } else if (p.functionCall) {
      hasTools = true;
      content.push({
        type: "tool_use",
        id: p.functionCall.id || `toolu_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
        name: p.functionCall.name,
        input: p.functionCall.args ?? {},
      });
    }
  }
  const usage = frame.usageMetadata;
  return {
    id,
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: mapFinishToAnthropic(frame.candidates?.[0]?.finishReason, hasTools),
    stop_sequence: null,
    usage: {
      input_tokens: Math.max(0, (usage?.promptTokenCount ?? 0) - (usage?.cachedContentTokenCount ?? 0)),
      output_tokens: usage?.candidatesTokenCount ?? 0,
      ...(usage?.cachedContentTokenCount ? { cache_read_input_tokens: usage.cachedContentTokenCount } : {}),
    },
  };
}

function createGenAISseFrameParser() {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const parseLines = (lines: string[]): GenAIStreamFrame[] => {
    const out: GenAIStreamFrame[] = [];
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        out.push(JSON.parse(payload) as GenAIStreamFrame);
      } catch {
        // Ignore malformed non-JSON SSE line.
      }
    }
    return out;
  };

  return {
    push(chunk: string | Uint8Array): GenAIStreamFrame[] {
      const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
      buffer += text;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      return parseLines(lines);
    },
    flush(): GenAIStreamFrame[] {
      buffer += decoder.decode();
      if (!buffer.trim()) {
        buffer = "";
        return [];
      }
      const lines = buffer.split(/\r?\n/);
      buffer = "";
      return parseLines(lines);
    },
  };
}

export function createOpenAISseTranslator(model: string) {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const parser = createGenAISseFrameParser();
  let sentRole = false;
  let toolIndex = 0;
  let hasTools = false;

  const translateFrames = (frames: GenAIStreamFrame[]): string[] => {
    const out: string[] = [];
    for (const frame of frames) {
      const cand = frame.candidates?.[0];
      const parts = cand?.content?.parts ?? [];
      for (const p of parts) {
        const delta: Record<string, unknown> = sentRole ? {} : { role: "assistant" };
        sentRole = true;
        if (p.thought && p.text) delta.reasoning_content = p.text;
        else if (p.text) delta.content = p.text;
        else if (p.functionCall) {
          hasTools = true;
          delta.tool_calls = [{
            index: toolIndex++,
            id: p.functionCall.id || `call_${toolIndex}_${randomUUID().slice(0, 8)}`,
            type: "function",
            function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args ?? {}) },
          }];
        } else continue;
        out.push("data: " + JSON.stringify({
          id, object: "chat.completion.chunk", created, model,
          choices: [{ index: 0, delta, finish_reason: null }],
        }) + "\n\n");
      }
      if (cand?.finishReason || frame.usageMetadata) {
        const usage = frame.usageMetadata;
        out.push("data: " + JSON.stringify({
          id, object: "chat.completion.chunk", created, model,
          choices: cand?.finishReason ? [{ index: 0, delta: {}, finish_reason: mapFinishToOpenAI(cand.finishReason, hasTools) }] : [],
          ...(usage ? {
            usage: {
              prompt_tokens: usage.promptTokenCount,
              completion_tokens: usage.candidatesTokenCount,
              total_tokens: usage.totalTokenCount,
              ...(usage.cachedContentTokenCount ? { prompt_tokens_details: { cached_tokens: usage.cachedContentTokenCount } } : {}),
            },
          } : {}),
        }) + "\n\n");
      }
    }
    return out;
  };

  return {
    transform(chunk: string | Uint8Array): string[] {
      return translateFrames(parser.push(chunk));
    },
    finish(): string[] {
      return [...translateFrames(parser.flush()), "data: [DONE]\n\n"];
    },
  };
}

export function createAnthropicSseTranslator(model: string) {
  const id = `msg_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const parser = createGenAISseFrameParser();
  let started = false;
  let blockIndex = -1;
  let activeType: "text" | "thinking" | null = null;
  let hasTools = false;
  let stopReason = "end_turn";
  let lastUsage: GenAIStreamFrame["usageMetadata"];

  const emit = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const closeActive = (out: string[]) => {
    if (activeType !== null) {
      out.push(emit("content_block_stop", { type: "content_block_stop", index: blockIndex }));
      activeType = null;
    }
  };
  const ensureStart = (out: string[]) => {
    if (started) return;
    started = true;
    out.push(emit("message_start", {
      type: "message_start",
      message: { id, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } },
    }));
  };

  const translateFrames = (frames: GenAIStreamFrame[]): string[] => {
    const out: string[] = [];
    for (const frame of frames) {
      const cand = frame.candidates?.[0];
      if (frame.usageMetadata) lastUsage = frame.usageMetadata;
      if (cand?.finishReason) stopReason = mapFinishToAnthropic(cand.finishReason, hasTools);
      for (const p of cand?.content?.parts ?? []) {
        ensureStart(out);
        if (p.thought && p.text) {
          if (activeType !== "thinking") {
            closeActive(out);
            blockIndex++;
            activeType = "thinking";
            out.push(emit("content_block_start", { type: "content_block_start", index: blockIndex, content_block: { type: "thinking", thinking: "" } }));
          }
          out.push(emit("content_block_delta", { type: "content_block_delta", index: blockIndex, delta: { type: "thinking_delta", thinking: p.text } }));
        } else if (p.text) {
          if (activeType !== "text") {
            closeActive(out);
            blockIndex++;
            activeType = "text";
            out.push(emit("content_block_start", { type: "content_block_start", index: blockIndex, content_block: { type: "text", text: "" } }));
          }
          out.push(emit("content_block_delta", { type: "content_block_delta", index: blockIndex, delta: { type: "text_delta", text: p.text } }));
        } else if (p.functionCall) {
          closeActive(out);
          hasTools = true;
          blockIndex++;
          const toolId = p.functionCall.id || `toolu_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
          out.push(emit("content_block_start", { type: "content_block_start", index: blockIndex, content_block: { type: "tool_use", id: toolId, name: p.functionCall.name, input: {} } }));
          out.push(emit("content_block_delta", { type: "content_block_delta", index: blockIndex, delta: { type: "input_json_delta", partial_json: JSON.stringify(p.functionCall.args ?? {}) } }));
          out.push(emit("content_block_stop", { type: "content_block_stop", index: blockIndex }));
        }
      }
    }
    return out;
  };

  return {
    transform(chunk: string | Uint8Array): string[] {
      return translateFrames(parser.push(chunk));
    },
    finish(): string[] {
      const out = translateFrames(parser.flush());
      ensureStart(out);
      closeActive(out);
      out.push(emit("message_delta", {
        type: "message_delta",
        delta: { stop_reason: hasTools ? "tool_use" : stopReason, stop_sequence: null },
        usage: {
          output_tokens: lastUsage?.candidatesTokenCount ?? 0,
          ...(lastUsage?.cachedContentTokenCount ? { cache_read_input_tokens: lastUsage.cachedContentTokenCount } : {}),
        },
      }));
      out.push(emit("message_stop", { type: "message_stop" }));
      return out;
    },
  };
}
