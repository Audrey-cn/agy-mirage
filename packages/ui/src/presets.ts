import type {Protocol} from './api/client';

export interface ProviderPreset { id:string; nameZh:string; nameEn:string; tagZh:string; protocol:Protocol; baseUrl:string; suggestedModels:string[] }

// suggestedModels only lists IDs that are stable and well known; everything else comes from the
// live model fetch (POST /admin/upstreams/fetch-models), so uncertain providers ship empty.
export const PROVIDER_PRESETS:ProviderPreset[]=[
 {id:'deepseek',nameZh:'DeepSeek 官方',nameEn:'DeepSeek',tagZh:'官方 API',protocol:'openai',baseUrl:'https://api.deepseek.com',suggestedModels:['deepseek-chat','deepseek-reasoner']},
 {id:'ark',nameZh:'火山方舟 · 标准',nameEn:'Volcano Ark',tagZh:'官方 API',protocol:'openai',baseUrl:'https://ark.cn-beijing.volces.com/api/v3',suggestedModels:[]},
 {id:'ark-coding',nameZh:'火山方舟 · Coding Plan',nameEn:'Volcano Ark · Coding Plan',tagZh:'订阅 Plan',protocol:'anthropic',baseUrl:'https://ark.cn-beijing.volces.com/api/compatible',suggestedModels:[]},
 {id:'mimo',nameZh:'小米 MiMo',nameEn:'Xiaomi MiMo',tagZh:'官方 API',protocol:'openai',baseUrl:'https://api.xiaomimimo.com/v1',suggestedModels:[]},
 {id:'minimax-cn',nameZh:'MiniMax · 国内 Token Plan',nameEn:'MiniMax · China Token Plan',tagZh:'订阅 Plan',protocol:'anthropic',baseUrl:'https://api.minimaxi.com/anthropic',suggestedModels:[]},
 {id:'minimax-intl',nameZh:'MiniMax · 国际版',nameEn:'MiniMax · International',tagZh:'订阅 Plan',protocol:'anthropic',baseUrl:'https://api.minimax.io/anthropic',suggestedModels:[]},
 {id:'glm',nameZh:'智谱 GLM · 标准',nameEn:'Zhipu GLM',tagZh:'官方 API',protocol:'openai',baseUrl:'https://open.bigmodel.cn/api/paas/v4',suggestedModels:['glm-4.6','glm-4.5-air']},
 {id:'glm-coding',nameZh:'智谱 GLM · Coding Plan',nameEn:'Zhipu GLM · Coding Plan',tagZh:'订阅 Plan',protocol:'openai',baseUrl:'https://open.bigmodel.cn/api/coding/paas/v4',suggestedModels:['glm-4.6']},
 {id:'moonshot',nameZh:'Kimi / Moonshot',nameEn:'Kimi / Moonshot',tagZh:'官方 API',protocol:'openai',baseUrl:'https://api.moonshot.cn/v1',suggestedModels:['moonshot-v1-8k','moonshot-v1-32k','moonshot-v1-128k']},
 {id:'qwen',nameZh:'阿里百炼 Qwen',nameEn:'Alibaba Bailian Qwen',tagZh:'官方 API',protocol:'openai',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',suggestedModels:['qwen-plus','qwen3-max','qwen3-coder-plus']},
 {id:'siliconflow',nameZh:'硅基流动 SiliconFlow',nameEn:'SiliconFlow',tagZh:'聚合中转',protocol:'openai',baseUrl:'https://api.siliconflow.cn/v1',suggestedModels:['deepseek-ai/DeepSeek-V3','Qwen/Qwen3-8B']},
 {id:'openrouter',nameZh:'OpenRouter',nameEn:'OpenRouter',tagZh:'聚合中转',protocol:'openai',baseUrl:'https://openrouter.ai/api/v1',suggestedModels:['openai/gpt-4o-mini','deepseek/deepseek-chat']},
 {id:'openai',nameZh:'OpenAI · Chat 兼容',nameEn:'OpenAI · Chat',tagZh:'官方 API',protocol:'openai',baseUrl:'https://api.openai.com/v1',suggestedModels:['gpt-4o','gpt-4o-mini']},
 {id:'openai-responses',nameZh:'OpenAI · Responses',nameEn:'OpenAI · Responses',tagZh:'官方 API',protocol:'openai-responses',baseUrl:'https://api.openai.com/v1',suggestedModels:['gpt-4o','gpt-4o-mini']},
 {id:'anthropic',nameZh:'Anthropic 官方',nameEn:'Anthropic',tagZh:'官方 API',protocol:'anthropic',baseUrl:'https://api.anthropic.com',suggestedModels:['claude-sonnet-4-20250514','claude-opus-4-20250514','claude-3-5-haiku-20241022']},
 {id:'google',nameZh:'Google AI Studio 原生',nameEn:'Google AI Studio',tagZh:'官方 API',protocol:'google-native',baseUrl:'https://generativelanguage.googleapis.com',suggestedModels:['gemini-2.5-pro','gemini-2.5-flash']},
 {id:'custom',nameZh:'自定义兼容端点',nameEn:'Custom endpoint',tagZh:'自定义',protocol:'openai',baseUrl:'',suggestedModels:[]}
];
