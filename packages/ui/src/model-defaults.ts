export interface ModelDefaults {
  maxTokens: number;
  maxOutputTokens: number;
  supportsImages: boolean;
  supportsThinking: boolean;
  matched: boolean;
}

// Aligned with CC Switch agyPresetModels.ts & piModelCatalog.ts (2026-12 verified catalog).
// First match wins, so more specific families precede broader ones.
const FAMILIES: [string[], Omit<ModelDefaults, 'matched'>][] = [
  [['gemini-4-hydrogen', 'gemini-4-neon'], { maxTokens: 1048576, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['gemini-4-carbon', 'gemini-4-argon'], { maxTokens: 1048576, maxOutputTokens: 32768, supportsImages: true, supportsThinking: true }],
  [['gemini-4', 'gemini-3', 'gemini-2.5'], { maxTokens: 1048576, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['claude-opus-4.6', 'claude-opus-4.7', 'claude-opus-4.8', 'claude-opus-5', 'claude-sonnet-4.6', 'claude-sonnet-5', 'claude-fable-5'], { maxTokens: 1000000, maxOutputTokens: 128000, supportsImages: true, supportsThinking: true }],
  [['claude-haiku-4.5', 'claude-haiku-4-5'], { maxTokens: 200000, maxOutputTokens: 64000, supportsImages: true, supportsThinking: true }],
  [['claude-opus', 'claude-sonnet', 'claude-3', 'claude-4', 'claude-5'], { maxTokens: 200000, maxOutputTokens: 64000, supportsImages: true, supportsThinking: true }],
  [['deepseek-v4.1', 'deepseek-v4-1'], { maxTokens: 1048576, maxOutputTokens: 131072, supportsImages: true, supportsThinking: true }],
  [['deepseek-v4', 'deepseek-flash'], { maxTokens: 1048576, maxOutputTokens: 65536, supportsImages: false, supportsThinking: true }],
  [['deepseek-r1', 'deepseek-reasoner'], { maxTokens: 131072, maxOutputTokens: 32768, supportsImages: false, supportsThinking: true }],
  [['deepseek'], { maxTokens: 131072, maxOutputTokens: 8192, supportsImages: false, supportsThinking: true }],
  [['mimo-v2.6', 'mimo-v2-6'], { maxTokens: 1048576, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['mimo'], { maxTokens: 262144, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['minimax-m4', 'minimax-m3', 'minimax'], { maxTokens: 1048576, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['gpt-6.2', 'gpt-6.1', 'gpt-6'], { maxTokens: 400000, maxOutputTokens: 128000, supportsImages: true, supportsThinking: true }],
  [['gpt-5', 'gpt-4o', 'o3', 'o4'], { maxTokens: 400000, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['glm-5', 'kimi-k3', 'qwen3'], { maxTokens: 262144, maxOutputTokens: 65536, supportsImages: true, supportsThinking: true }],
  [['qwen', 'glm', 'kimi', 'moonshot'], { maxTokens: 131072, maxOutputTokens: 16384, supportsImages: true, supportsThinking: true }],
];

const FALLBACK: Omit<ModelDefaults, 'matched'> = {
  maxTokens: 262144,
  maxOutputTokens: 32768,
  supportsImages: true,
  supportsThinking: true,
};

export function lookupModelDefaults(modelId: string): ModelDefaults {
  const id = modelId.toLowerCase();
  const hit = FAMILIES.find(([keys]) => keys.some(k => id.includes(k)));
  return { ...(hit ? hit[1] : FALLBACK), matched: !!hit };
}
