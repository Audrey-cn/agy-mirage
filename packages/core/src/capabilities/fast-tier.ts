import type { GenAIRequestBody, UpstreamProfile } from "../types.js";
import type { CapabilitySidecarsConfig } from "./sidecars-store.js";

const LIGHTWEIGHT_MODEL_ALIAS = /(?:^|[-_/])(?:flash[-_]?lite|fast|mini|haiku)(?:$|[-_/@])/i;
const BACKGROUND_TASK_PATTERN = /conversation title|generate a(?: short| concise)? title|title for this|summarize (?:the |this )?conversation|compact (?:the |this )?conversation|commit message|起个标题|生成.*标题|对话标题|压缩.*对话|总结.*对话/i;

export interface FastTierMatch {
  reason: "alias" | "background_task" | "compaction";
  detail: string;
}

/**
 * Strictly identifies lightweight background / compaction tasks so real coding
 * or multi-turn tool-calling turns are NEVER mistakenly downgraded.
 */
export function detectFastTierTask(
  requestedModel: string,
  body: GenAIRequestBody,
  isKnownSlot: boolean,
): FastTierMatch | undefined {
  const hasFnTools = (body.tools ?? []).some(t => (t.functionDeclarations?.length ?? 0) > 0);
  const hasSearchOrUrl = (body.tools ?? []).some(
    t => t.googleSearch !== undefined || t.googleSearchRetrieval !== undefined || t.urlContext !== undefined,
  );
  if (hasFnTools || hasSearchOrUrl) return undefined;

  const turns = body.contents ?? [];
  let totalChars = 0;
  for (const turn of turns) {
    for (const part of turn.parts) {
      if (part.functionCall || part.functionResponse || part.inlineData || part.fileData) {
        return undefined;
      }
      if (typeof part.text === "string") totalChars += part.text.length;
    }
  }

  // 1. Explicit lightweight model alias not bound as a dedicated slot
  if (!isKnownSlot && LIGHTWEIGHT_MODEL_ALIAS.test(requestedModel)) {
    return { reason: "alias", detail: `Lightweight model alias "${requestedModel}"` };
  }

  const sysText = [
    ...(body.systemInstruction?.parts ?? []),
    ...(body.system_instruction?.parts ?? []),
  ].map(p => p.text ?? "").join("\n");
  const latestUserText = (() => {
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i]?.role !== "model" && turns[i]?.role !== "system") {
        return (turns[i]?.parts ?? []).map(p => p.text ?? "").join("\n");
      }
    }
    return "";
  })();
  const combinedHint = `${sysText.slice(0, 800)}\n${latestUserText.slice(0, 800)}`;

  // 2. Explicit compaction / summary request without tools
  if (/compact (?:the |this )?conversation|summarize (?:the |this )?conversation|压缩.*对话|总结.*对话/i.test(combinedHint)) {
    return { reason: "compaction", detail: "Conversation compaction / summary turn" };
  }

  // 3. Short background utility task (title generation, classification, commit message)
  const maxOut = body.generationConfig?.maxOutputTokens;
  if (totalChars <= 4_000 && (maxOut === undefined || maxOut <= 512) && BACKGROUND_TASK_PATTERN.test(combinedHint)) {
    return { reason: "background_task", detail: "Short background utility task (title/classification)" };
  }

  return undefined;
}

export function resolveFastTierTarget(
  config: CapabilitySidecarsConfig,
  upstreams: UpstreamProfile[],
): { upstream: UpstreamProfile; model: string } | undefined {
  const fast = config.fast;
  if (!fast || fast.mode !== "custom" || !fast.upstreamId) return undefined;
  const upstream = upstreams.find(u => u.id === fast.upstreamId && u.enabled && Boolean(u.apiKey));
  if (!upstream) return undefined;
  const model = fast.model || upstream.defaultModel || upstream.enabledModels?.[0];
  if (!model) return undefined;
  return { upstream, model };
}
