import { executeAnthropic } from "./anthropic.js";
import { executeGoogleNative } from "./google-native.js";
import { executeOpenAI } from "./openai.js";
import { executeOpenAIResponses } from "./openai-responses.js";
import { type AdapterContext, type AdapterResult } from "./shared.js";

export function executeAdapter(ctx: AdapterContext): Promise<AdapterResult> {
  if (ctx.countTokens && ctx.upstream.protocol !== "google-native") {
    // Chat Completions and Messages have no shared tokenizer endpoint.
    const { generationConfig: _config, ...prompt } = ctx.body;
    return Promise.resolve({ response: {
      totalTokens: Math.ceil(Buffer.byteLength(JSON.stringify(prompt)) / 4),
    } });
  }
  switch (ctx.upstream.protocol) {
    case "openai": return executeOpenAI(ctx);
    case "openai-responses": return executeOpenAIResponses(ctx);
    case "anthropic": return executeAnthropic(ctx);
    case "google-native": return executeGoogleNative(ctx);
  }
}

export { buildOpenAIRequest, executeOpenAI } from "./openai.js";
export { buildOpenAIResponsesRequest, executeOpenAIResponses } from "./openai-responses.js";
export { buildAnthropicRequest, executeAnthropic } from "./anthropic.js";
export { executeGoogleNative } from "./google-native.js";
export { detectSystemProxy, mirageFetch, probeNetworkAdvice, type NetworkAdvice } from "./transport.js";
export { UpstreamError } from "./shared.js";
export type { AdapterContext, AdapterOptions, AdapterResult } from "./shared.js";
