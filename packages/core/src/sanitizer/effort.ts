/**
 * Thinking-effort parsing/mapping and Antigravity models.list[] expansion.
 */
import type { GenAIRequestBody, ModelSlot, ThinkingEffort } from "../types.js";

const EFFORTS = new Set<ThinkingEffort>(["low", "medium", "high", "xhigh", "max"]);

const ANTHROPIC_BUDGETS: Record<ThinkingEffort, number> = {
  low: 2048,
  medium: 8192,
  high: 16384,
  xhigh: 24576,
  max: 32768,
};

export function parseModelEffort(rawModelId: string): { slotId: string; effort?: ThinkingEffort } {
  const match = /^(.+)@(?:effort-)?(low|medium|high|xhigh|max)$/i.exec(rawModelId);
  if (!match) return { slotId: rawModelId };
  return { slotId: match[1] as string, effort: match[2]!.toLowerCase() as ThinkingEffort };
}

export function resolveThinkingEffort(
  parsedEffort: ThinkingEffort | undefined,
  body: GenAIRequestBody,
): { effort?: ThinkingEffort; budgetTokens?: number } {
  const thinkingConfig = body.generationConfig?.thinkingConfig;
  const effort = parsedEffort ?? toEffort(thinkingConfig?.thinkingLevel);
  const budgetTokens =
    typeof thinkingConfig?.thinkingBudget === "number" && thinkingConfig.thinkingBudget > 0
      ? thinkingConfig.thinkingBudget
      : undefined;
  return { effort, budgetTokens };
}

export function mapEffortToOpenAI(effort: ThinkingEffort): "low" | "medium" | "high" {
  if (effort === "low") return "low";
  if (effort === "medium") return "medium";
  return "high";
}

export function mapEffortToAnthropicBudget(effort: ThinkingEffort, explicitBudget?: number): number {
  return explicitBudget ?? ANTHROPIC_BUDGETS[effort];
}

/** Antigravity language_server hard rule: maxTokens >= 2 * maxOutputTokens. */
export function enforceContextWindowInvariant(
  maxTokens: number,
  maxOutputTokens: number,
): { maxTokens: number; maxOutputTokens: number; adjusted: boolean } {
  const required = maxOutputTokens * 2;
  if (maxTokens >= required) return { maxTokens, maxOutputTokens, adjusted: false };
  return { maxTokens: required, maxOutputTokens, adjusted: true };
}

export function expandSlotToAntigravityModels(slot: ModelSlot): Array<Record<string, unknown>> {
  const variants = slot.effortVariants ?? [];
  // When effortVariants are configured, emit ONLY the @effort-* entries so Antigravity Desktop
  // groups them cleanly into ONE model item with a collapsible thinking-level picker (no 2x duplicate).
  if (variants.length > 0) {
    return variants.map((variant) => {
      const level = variant.thinkingLevel ?? (variant.effort === "max" ? "xhigh" : variant.effort);
      return buildEntry(
        slot,
        `${slot.slotId}@effort-${variant.effort}`,
        `${slot.displayName} (${variant.label ?? capitalize(variant.effort)})`,
        true,
        level,
        variant.thinkingBudget,
      );
    });
  }

  return [
    buildEntry(slot, slot.slotId, slot.displayName, slot.supportsThinking, slot.thinkingLevel, slot.thinkingBudget),
  ];
}

function buildEntry(
  slot: ModelSlot,
  modelId: string,
  displayName: string,
  supportsThinking: boolean | undefined,
  thinkingLevel: string | undefined,
  thinkingBudget: number | undefined,
): Record<string, unknown> {
  const { maxTokens, maxOutputTokens } = enforceContextWindowInvariant(slot.maxTokens, slot.maxOutputTokens);
  const entry: Record<string, unknown> = {
    modelId,
    displayName,
    maxTokens,
    maxOutputTokens,
    supportsImages: slot.supportsImages,
  };
  if (supportsThinking !== undefined) entry["supportsThinking"] = supportsThinking;
  if (thinkingBudget !== undefined) entry["thinkingBudget"] = thinkingBudget;
  if (thinkingLevel !== undefined) entry["thinkingLevel"] = thinkingLevel;
  return entry;
}

function toEffort(value: unknown): ThinkingEffort | undefined {
  if (typeof value !== "string") return undefined;
  const lower = value.toLowerCase() as ThinkingEffort;
  return EFFORTS.has(lower) ? lower : undefined;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
