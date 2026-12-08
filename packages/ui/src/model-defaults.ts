export interface ModelDefaults { maxTokens:number; maxOutputTokens:number; supportsImages:boolean; supportsThinking:boolean; matched:boolean }

// First match wins, so specific families (deepseek-r1) must precede broader ones (deepseek).
const FAMILIES:[string[], Omit<ModelDefaults,'matched'>][]=[
 [['gemini-4','gemini-3','gemini-2.5'],{maxTokens:1048576,maxOutputTokens:65536,supportsImages:true,supportsThinking:true}],
 [['mimo'],{maxTokens:262144,maxOutputTokens:65536,supportsImages:true,supportsThinking:true}],
 [['minimax'],{maxTokens:1048576,maxOutputTokens:65536,supportsImages:true,supportsThinking:true}],
 [['deepseek-r1','deepseek-v4','deepseek-reasoner'],{maxTokens:131072,maxOutputTokens:32768,supportsImages:false,supportsThinking:true}],
 [['deepseek'],{maxTokens:131072,maxOutputTokens:8192,supportsImages:false,supportsThinking:true}],
 [['claude-opus','claude-sonnet','claude-3','claude-4','claude-5'],{maxTokens:200000,maxOutputTokens:64000,supportsImages:true,supportsThinking:true}],
 [['gpt-6','gpt-5','gpt-4o','o3','o4'],{maxTokens:400000,maxOutputTokens:65536,supportsImages:true,supportsThinking:true}],
 [['qwen','glm','kimi','moonshot'],{maxTokens:131072,maxOutputTokens:16384,supportsImages:true,supportsThinking:true}],
];
const FALLBACK:Omit<ModelDefaults,'matched'>={maxTokens:262144,maxOutputTokens:32768,supportsImages:true,supportsThinking:true};

export function lookupModelDefaults(modelId:string):ModelDefaults {
 const id=modelId.toLowerCase();
 const hit=FAMILIES.find(([keys])=>keys.some(k=>id.includes(k)));
 return {...(hit?hit[1]:FALLBACK),matched:!!hit};
}
