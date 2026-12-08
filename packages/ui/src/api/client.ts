export type Protocol = 'openai' | 'openai-responses' | 'anthropic' | 'google-native';
export type NetworkMode = 'auto' | 'direct' | 'system-proxy';
export interface NetworkAdvice { recommended:'direct'|'system-proxy'; directOk:boolean; directMs?:number; proxyOk:boolean; proxyMs?:number; reason:'direct_unreachable'|'proxy_unreachable'|'direct_faster'|'proxy_faster' }
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface Sanitizer { sanitizeSchema:boolean; extractInlineThinkTags:boolean; normalizeRoleSequence:boolean; maxOutputTokensCap?:number; adaptiveStreamOptions:boolean; downgradeImagesToText:boolean; salvageMalformedToolJson:boolean; autoPromptCaching?:boolean; maxHistoryImages?:number; preserveReasoningContent:'auto'|'always'|'strip'; omitParams?:('temperature'|'top_p'|'stop')[] }
export interface Upstream { id:string; name:string; protocol:Protocol; baseUrl:string; apiKeyMasked:string; hasApiKey:boolean; apiKeyCount?:number; defaultModel?:string; customHeaders?:Record<string,string>; anthropicVersion?:string; ttfbTimeoutMs?:number; networkMode?:NetworkMode; sanitizer:Sanitizer; enabled:boolean; apiKey?:string; apiKeys?:string[] }
export interface Target { upstreamId:string; model:string; maxOutputTokensCap?:number }
export type AuxiliaryRoleKind = 'executor' | 'vision' | 'frontend' | 'custom';
export interface AuxiliaryRole { id:string; kind:AuxiliaryRoleKind; label?:string; target:Target; matchKeywords?:string[]; visionScope?:'latest'|'any'; visionMode?:'route'|'relay' }
export interface Slot { slotId:string; displayName:string; kind?:'slot'|'orchestrator'; maxTokens:number; maxOutputTokens:number; supportsImages:boolean; supportsThinking?:boolean; thinkingBudget?:number; thinkingLevel?:string; effortVariants?:{effort:Effort; label?:string; thinkingLevel?:string; thinkingBudget?:number}[]; targets:Target[]; synergy?:{enabled:boolean; executorTarget?:Target; visionTarget?:Target; visionScope?:'latest'|'any'; auxiliaryRoles?:AuxiliaryRole[]}; topologyId?:string }
export interface Routes {version:1; defaultSlotId:string; slots:Slot[]}
export interface ProbeResult {ok:boolean; totalMs:number; attempts:RecordEntry['failoverAttempts']; capabilities?:{visionAccepted:boolean; toolCallSupported:boolean; thinkingDetected:boolean}; replyPreview?:string; usage?:RecordEntry['usage']; sanitizations?:SanitizerAuditEvent[]}
export interface SynergyProbeResult {ok:boolean; slotId:string; results:{roleId?:string; role?:string; kind?:string; label?:string; ok:boolean; upstreamId?:string; upstreamName?:string; model?:string; latencyMs?:number; error?:string}[]}
export type SanitizerAuditEvent = {rule:'schema_cleanup'|'schema_int64_coerced'|'thinking_effort_mapped'|'role_normalized'|'tool_id_mapped'|'max_tokens_clamped'|'stream_options_downgraded'|'think_tag_extracted'|'tool_json_salvaged'|'image_downgraded'|'google_bearer_stripped'|'synergy_routed'|'failover_triggered'|'transient_retry'|'circuit_breaker_skipped'|'prompt_cache_injected'|'prompt_cache_downgraded'|'vision_relayed'|'key_rotated'|'history_images_pruned'|'context_overflow_failover'; detail:string; count?:number}
export interface DiscoveredModel {id:string; displayName:string; category:string; isNoise:boolean}
export interface FetchModelsResult {ok:boolean; latencyMs:number; models:DiscoveredModel[]; totalCount:number; filteredNoiseCount:number; error?:string; unsupportedListing?:boolean; networkAdvice?:NetworkAdvice}
export interface CcSwitchCandidate {sourceId:string; appType:string; name:string; protocol:Protocol; baseUrl:string; defaultModel?:string; hasApiKey:boolean; apiKeyMasked:string; alreadyExists:boolean}
export interface CcSwitchPreview {dbExists:boolean; dbPath:string; candidates:CcSwitchCandidate[]}
export interface ConfigBundle {version:1; exportedAt:string; upstreams:Upstream[]; routes:Routes}
export interface OpenCircuit {upstreamId:string; state:'open'|'half-open'; remainingCooldownMs:number; consecutiveFailures:number}
export interface StickyKeyAlert {upstreamId:string; keyIndex:number; keyMasked:string; status:'invalid'|'exhausted'; statusCode:number; markedAt:string}
export interface RecordEntry {id:string; timestamp:string; slotId:string; upstreamId:string; upstreamName:string; protocol:Protocol; targetModel:string; isStream:boolean; statusCode:number; ttfbMs?:number; totalMs:number; hasImages:boolean; imageCount:number; toolCount:number; usage?:{promptTokenCount:number;candidatesTokenCount:number;totalTokenCount:number;cachedContentTokenCount?:number}; sanitizations:SanitizerAuditEvent[]; failoverAttempts:{upstreamId:string;model:string;statusCode?:number;error:string}[]; errorMessage?:string; inboundSummary?:Record<string,unknown>; outboundSummary?:Record<string,unknown>}
export type StatsPeriod = 'day' | 'week' | 'month' | 'year';
export interface UsageStats {period:StatsPeriod; requests:number; success:number; errors:number; failovers:number; promptTokens:number; cachedTokens:number; cacheHitRate:number; completionTokens:number; totalTokens:number; avgLatencyMs:number; totalFixes:number; fixes:Record<string,number>; models:{model:string; requests:number; tokens:number; errors:number; avgLatencyMs:number}[]; daily:{date:string; requests:number; tokens:number; fixes:number}[]}
export interface Takeover {status:'unmanaged'|'bridged'|'external_drift'|'missing';configPath:string;configExists:boolean;currentGatewayUrl?:string;currentWireProtocol?:string;bridgeUrl:string;ccSwitchDetected:boolean;ccSwitchAgyMode?:string;backups:{filename:string;path:string;createdAt:string;sha256:string;isBaseline:boolean}[]}
export interface Connection {baseUrl:string;adminToken:string;port?:number;mode?:'deck'|'tray'}
declare global { interface Window { mirageDesktop?: {getConnection():Promise<Connection>;openDeck():Promise<void>} } }
export class MirageAdminClient {
 constructor(public connection:Connection) {}
 private async request<T>(path:string, method='GET', body?:unknown):Promise<T> {const res=await fetch(this.connection.baseUrl.replace(/\/$/,'')+path,{method,headers:{Authorization:`Bearer ${this.connection.adminToken}`,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}); if(!res.ok){const message=await res.text(); throw new Error(message || `HTTP ${res.status}`)} return res.status===204?undefined as T:res.json() as Promise<T>}
 status(){return this.request<{status:string;host:string;port:number;defaultSlotId:string;openCircuits?:OpenCircuit[];keyAlerts?:StickyKeyAlert[]}>('/admin/status')}
 resetCircuit(upstreamId?:string){return this.request<{openCircuits:OpenCircuit[];keyAlerts?:StickyKeyAlert[]}>('/admin/circuits/reset','POST',upstreamId?{upstreamId}:{})}
 routes(){return this.request<Routes>('/admin/routes')} saveRoutes(v:Routes){return this.request<Routes>('/admin/routes','PUT',v)}
 upstreams(){return this.request<{version:1;upstreams:Upstream[]}>('/admin/upstreams')} saveUpstreams(upstreams:Upstream[]){return this.request<{version:1;upstreams:Upstream[]}>('/admin/upstreams','PUT',{version:1,upstreams:upstreams.map(({apiKeyMasked,hasApiKey,apiKeyCount,apiKey,apiKeys,...rest})=>({...rest,...(apiKeys?.length?{apiKeys,apiKey:apiKeys[0]}:apiKey!==undefined?{apiKey}:hasApiKey?{}:{apiKey:''})}))})}
 fetchModels(payload:{upstreamId?:string; protocol?:Protocol; baseUrl?:string; apiKey?:string; customHeaders?:Record<string,string>; anthropicVersion?:string; networkMode?:NetworkMode}){return this.request<FetchModelsResult>('/admin/upstreams/fetch-models','POST',payload)}
 previewCcSwitch(){return this.request<CcSwitchPreview>('/admin/import/cc-switch/preview')}
 applyCcSwitch(items:{sourceId:string;appType:string}[]){return this.request<{imported:number;skipped:number;upstreams:Upstream[]}>('/admin/import/cc-switch/apply','POST',{items})}
 exportConfig(){return this.request<ConfigBundle>('/admin/config/export')}
 importConfig(bundle:unknown){return this.request<{upstreams:Upstream[];routes:Routes}>('/admin/config/import','POST',bundle)}
 stats(period:StatsPeriod='day'){return this.request<UsageStats>(`/admin/stats?period=${period}`)}
 inspector(){return this.request<RecordEntry[]>('/admin/inspector')} clearInspector(){return this.request<void>('/admin/inspector','DELETE')}
 stream(onRecord:(r:RecordEntry)=>void,onError?:()=>void){const u=new URL('/admin/inspector/stream',this.connection.baseUrl);u.searchParams.set('token',this.connection.adminToken);const s=new EventSource(u);s.onmessage=e=>{try{onRecord(JSON.parse(e.data) as RecordEntry)}catch{}};if(onError)s.onerror=onError;return s}
 takeover(){return this.request<Takeover>('/admin/takeover/status')} preview(){return this.request<{before:unknown;after:unknown}>('/admin/takeover/preview')} apply(){return this.request<Takeover>('/admin/takeover/apply','POST')} restore(source:string){return this.request<Takeover>('/admin/takeover/restore','POST',{source})}
 probe(slotId:string){return this.request<ProbeResult>('/admin/probe','POST',{slotId,multimodal:true})}
 probeSynergy(slotId:string,live=true){return this.request<SynergyProbeResult>('/admin/synergy/probe','POST',{slotId,live})}
}
