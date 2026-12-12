import type { StreamMetrics } from '../../../core/src/types';
import type { UsageOutcomes } from '../../../core/src/inspector/usage-stats';
import {adminFailure} from '../feedback';
export type Protocol = 'openai' | 'openai-responses' | 'anthropic' | 'google-native';
export type NetworkMode = 'auto' | 'direct' | 'system-proxy';
export interface NetworkAdvice { recommended?:'direct'|'system-proxy'; directOk:boolean; directMs?:number; proxyOk:boolean; proxyMs?:number; reason:'direct_unreachable'|'proxy_unreachable'|'direct_faster'|'proxy_faster'|'comparable'|'both_unreachable' }
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface Sanitizer { sanitizeSchema:boolean; extractInlineThinkTags:boolean; normalizeRoleSequence:boolean; maxOutputTokensCap?:number; adaptiveStreamOptions:boolean; downgradeImagesToText:boolean; salvageMalformedToolJson:boolean; autoPromptCaching?:boolean; maxHistoryImages?:number; maxHistoryToolChars?:number; preserveReasoningContent:'auto'|'always'|'strip'; omitParams?:('temperature'|'top_p'|'stop')[] }
export interface Upstream { id:string; name:string; protocol:Protocol; baseUrl:string; apiKeyMasked:string; hasApiKey:boolean; apiKeyCount?:number; defaultModel?:string; enabledModels?:string[]; customHeaders?:Record<string,string>; anthropicVersion?:string; ttfbTimeoutMs?:number; streamIdleTimeoutMs?:number; maxThoughtChars?:number; thoughtPolicy?:'responsive'; continuationMode?:'conservative'|'quick'|'adaptive'|'off'; networkMode?:NetworkMode; sanitizer:Sanitizer; enabled:boolean; apiKey?:string; apiKeys?:string[] }
export interface Target { upstreamId:string; model:string; maxOutputTokensCap?:number }
export type AuxiliaryRoleKind = 'executor' | 'vision' | 'frontend' | 'custom';
export interface AuxiliaryRole { id:string; kind:AuxiliaryRoleKind; label?:string; target:Target; matchKeywords?:string[]; visionScope?:'latest'|'any'; visionMode?:'route'|'relay' }
export interface Slot { slotId:string; displayName:string; kind?:'slot'|'orchestrator'; autoContext?:boolean; maxTokens:number; maxOutputTokens:number; supportsImages:boolean; supportsThinking?:boolean; thinkingBudget?:number; thinkingLevel?:string; effortVariants?:{effort:Effort; label?:string; thinkingLevel?:string; thinkingBudget?:number}[]; targets:Target[]; synergy?:{enabled:boolean; executorTarget?:Target; visionTarget?:Target; visionScope?:'latest'|'any'; auxiliaryRoles?:AuxiliaryRole[]}; topologyId?:string }
export interface Routes {revision?:string; version:1; defaultSlotId:string; slots:Slot[]}
export interface ProbeResult {ok:boolean; totalMs:number; attempts:RecordEntry['failoverAttempts']; capabilities?:{visionAccepted:boolean; toolCallSupported:boolean; thinkingDetected:boolean; respectsThinkingBudget?:boolean; supportsPromptCache?:boolean}; persistedCapability?:ModelCapabilityRecord; replyPreview?:string; usage?:RecordEntry['usage']; sanitizations?:SanitizerAuditEvent[]}
export interface ModelCapabilityRecord {key:string; upstreamId:string; model:string; supportsImages:boolean; supportsTools:boolean; supportsThinking:boolean; respectsThinkingBudget?:boolean; supportsPromptCache?:boolean; latencyMs?:number; source:'probe'|'manual'; verifiedAt:string}
export interface RedactedErrorLogEntry extends StreamMetrics {continuity?:TaskContinuity; id:string; timestamp:string; slotId:string; upstreamId:string; upstreamName:string; protocol:Protocol; targetModel:string; isStream:boolean; statusCode:number; ttfbMs?:number; totalMs:number; hasImages:boolean; imageCount:number; toolCount:number; errorMessage?:string; failoverAttempts:RecordEntry['failoverAttempts']; sanitizations:SanitizerAuditEvent[]}
export interface DiagnosticAction {kind:'reapply_takeover'|'reset_circuit'|'apply_network_mode'|'navigate'; labelZh:string; labelEn:string; page?:'upstreams'|'routing'|'orchestrator'|'capabilities'|'inspector'|'settings'; upstreamId?:string; networkMode?:'direct'|'system-proxy'}
export interface DiagnosticItem {id:string; category:'environment'|'network'|'credentials'|'topology'|'deep_probe'; severity:'error'|'warn'|'ok'; titleZh:string; titleEn:string; detailZh:string; detailEn:string; latencyMs?:number; action?:DiagnosticAction}
export interface GlobalDiagnosticsReport {checkedAt:string; durationMs:number; deepProbe:boolean; summary:{errors:number;warnings:number;ok:number}; items:DiagnosticItem[]}
export interface CapabilitySidecarsState {version:1; search:{mode:string; geminiUpstreamId?:string; geminiModel?:string; hasTavilyApiKey:boolean; tavilyApiKeyMasked:string; hasBochaApiKey:boolean; bochaApiKeyMasked:string; hasBraveApiKey:boolean; braveApiKeyMasked:string; searxngUrl?:string; maxResults:number}; image:{mode:string; upstreamId?:string; model?:string}; fast?:{mode:string; upstreamId?:string; model?:string}; subagents?:{browser?:{mode:string; upstreamId?:string; model?:string}; research?:{mode:string; upstreamId?:string; model?:string}}; effective:{search:{mode:string; activeTier:string; activeLabel:string; geminiAvailable:boolean; tavilyAvailable:boolean; bochaAvailable:boolean; braveAvailable:boolean; searxngConfigured:boolean}; image:{mode:string; ready:boolean; activeLabel:string; resolvedUpstreamName?:string; resolvedModel?:string}; fast?:{mode:string; ready:boolean; activeLabel:string; resolvedUpstreamName?:string; resolvedModel?:string}; subagents?:{browser?:{mode:string; ready:boolean; activeLabel:string; resolvedUpstreamName?:string; resolvedModel?:string}; research?:{mode:string; ready:boolean; activeLabel:string; resolvedUpstreamName?:string; resolvedModel?:string}}; attachments:{anthropicPdfNative:true; openaiNonImageSafeDowngrade:true}}}
export interface WebSearchTestResult {ok:boolean; provider:string; query:string; elapsedMs:number; results:{title:string; url:string; snippet:string}[]; fallbackNotes:string[]}
export interface SynergyProbeResult {ok:boolean; slotId:string; results:{roleId?:string; role?:string; kind?:string; label?:string; ok:boolean; upstreamId?:string; upstreamName?:string; model?:string; latencyMs?:number; error?:string}[]}
export type ContinuationTrace = {
  trigger: 'thought_time' | 'thought_limit' | 'repetition_loop' | 'max_tokens';
  action: 'quick' | 'limited' | 'stop' | 'handoff';
  outcome: 'answer' | 'tool' | 'incomplete' | 'cancelled' | 'failed';
  elapsedMs: number; extra: number; usageComplete: boolean; chars: number; tools: number;
};
export type SanitizerAuditEvent = {continuation?:ContinuationTrace; rule:'desktop_handoff'|'continuation_stopped'|'schema_cleanup'|'schema_int64_coerced'|'thinking_effort_mapped'|'role_normalized'|'tool_id_mapped'|'max_tokens_clamped'|'stream_options_downgraded'|'think_tag_extracted'|'tool_json_salvaged'|'tool_arg_coerced'|'image_downgraded'|'google_bearer_stripped'|'synergy_routed'|'failover_triggered'|'rate_limit_skipped'|'rate_limited'|'transient_retry'|'circuit_breaker_skipped'|'prompt_cache_injected'|'prompt_cache_downgraded'|'vision_relayed'|'key_rotated'|'history_images_pruned'|'context_overflow_failover'|'context_overflow_compacted'|'response_control_filtered'|'tool_arguments_missing'|'tool_arguments_retry'|'thinking_runaway_rescued'|'web_search_routed'|'web_search_synthesized'|'image_sidecar_routed'|'image_sidecar_unconfigured'|'attachment_downgraded'|'pdf_document_mapped'|'tool_config_mapped'|'structured_output_mapped'|'url_context_fetched'|'history_tool_output_folded'|'fast_tier_routed'|'subagent_routed'; detail:string; count?:number}
export interface DiscoveredModel {id:string; displayName:string; category:string; isNoise:boolean}
export interface FetchModelsResult {ok:boolean; latencyMs:number; models:DiscoveredModel[]; totalCount:number; filteredNoiseCount:number; error?:string; unsupportedListing?:boolean; networkAdvice?:NetworkAdvice}
export interface CcSwitchCandidate {sourceId:string; appType:string; name:string; protocol:Protocol; baseUrl:string; defaultModel?:string; hasApiKey:boolean; apiKeyMasked:string; alreadyExists:boolean}
export interface CcSwitchPreview {dbExists:boolean; dbPath:string; candidates:CcSwitchCandidate[]}
export interface LocalImportCandidate {sourceId:string; source:'cc-switch'|'claude-code'|'codex'|'gemini-cli'|'opencode'|'smart-paste'; sourceLabel:string; appType:string; name:string; protocol:Protocol; baseUrl:string; defaultModel?:string; enabledModels?:string[]; hasApiKey:boolean; apiKeyMasked:string; alreadyExists:boolean; planHint?:string}
export interface LocalAppsPreview {sources:{id:string;label:string;count:number}[]; candidates:LocalImportCandidate[]}
export interface ParsedPasteCandidate extends LocalImportCandidate {apiKey:string; confidence:'high'|'medium'}
export interface ConfigBundle {version:1; exportedAt:string; upstreams:Upstream[]; routes:Routes}
export interface OpenCircuit {upstreamId:string; state:'open'|'half-open'; remainingCooldownMs:number; consecutiveFailures:number}
export interface StickyKeyAlert {upstreamId:string; keyIndex:number; keyMasked:string; status:'invalid'|'exhausted'; statusCode:number; markedAt:string}
export interface TaskContinuity {
  id: string;
  state: "handoff" | "tool" | "answer" | "stalled" | "blocked" | "unconfirmed" | "incomplete";
  interruptions: number;
  resumed: number;
  receipts: number;
  newReceipts?: number;
  blocked: number;
  tokens: number;
  usageComplete: boolean;
}

export interface RecordEntry extends StreamMetrics {continuity?:TaskContinuity; id:string; timestamp:string; slotId:string; upstreamId:string; upstreamName:string; protocol:Protocol; targetModel:string; isStream:boolean; statusCode:number; ttfbMs?:number; totalMs:number; hasImages:boolean; imageCount:number; toolCount:number; usage?:{promptTokenCount:number;candidatesTokenCount:number;totalTokenCount:number;cachedContentTokenCount?:number;thoughtsTokenCount?:number}; sanitizations:SanitizerAuditEvent[]; failoverAttempts:{upstreamId:string;model:string;statusCode?:number;error:string}[]; errorMessage?:string; inboundSummary?:Record<string,unknown>; outboundSummary?:Record<string,unknown>}
export type StatsPeriod = 'day' | 'week' | 'month' | 'year';
export interface UsageStats {firstOutputSamples?:number; avgFirstOutputMs?:number; outcomes?:UsageOutcomes; period:StatsPeriod; requests:number; success:number; errors:number; failovers:number; promptTokens:number; cachedTokens:number; cacheHitRate:number; completionTokens:number; totalTokens:number; partialUsageRequests?:number; avgLatencyMs:number; totalFixes:number; fixes:Record<string,number>; models:{model:string; outcomes?:UsageOutcomes; firstOutputSamples?:number; avgFirstOutputMs?:number; requests:number; tokens:number; errors:number; avgLatencyMs:number}[]; daily:{date:string; requests:number; tokens:number; fixes:number}[]}
export interface Takeover {gatewayEnabled?:boolean;configInvalid?:boolean;status:'unmanaged'|'bridged'|'external_drift'|'missing';configPath:string;configExists:boolean;currentGatewayUrl?:string;currentWireProtocol?:string;bridgeUrl:string;ccSwitchDetected:boolean;ccSwitchAgyMode?:string;backups:{filename:string;path:string;createdAt:string;sha256:string;isBaseline:boolean;summary?:{mode:'official'|'bridged'|'external';modelCount:number;gatewayUrl?:string}}[]}
export interface Connection {baseUrl:string;adminToken:string;port?:number;mode?:'deck'|'tray'}
export interface DesktopPrefs {autoLaunch:boolean; autoTakeoverOnLaunch:boolean; systemNotifications?:boolean; autoCheckUpdates?:boolean; skippedUpdateVersion?:string}
export interface UpdateState {latest:string; available:boolean; ready?:boolean}
declare global { interface Window { mirageDesktop?: {version?():Promise<string>;getUpdateState?():Promise<UpdateState|null>;checkUpdate?():Promise<UpdateState|{error:string}>;downloadUpdate?(v:string):Promise<'ready'|'saved'|{error:string}>;
  installUpdate?(version:string):Promise<'ready'|'busy'|'installing'|'installFailed'>;manageBridge?():Promise<void>;showTray?():Promise<void>;routesChanged?(restart?:boolean):Promise<void>;setLanguage?(lang:'zh'|'en'):Promise<void>;platform?:string;getConnection():Promise<Connection>;openDeck():Promise<void>;getPrefs?():Promise<DesktopPrefs>;setPrefs?(patch:Partial<DesktopPrefs>):Promise<DesktopPrefs>;onNavigate?(cb:(page:string)=>void):()=>void;onOpenDiagnostics?(cb:()=>void):()=>void;onRefreshState?(cb:()=>void):()=>void;onUpdateAvailable?(cb:(info:UpdateState)=>void):()=>void} } }
export class MirageAdminClient {
 constructor(public connection:Connection) {}
 private async request<T>(path:string, method='GET', body?:unknown):Promise<T> {const res=await fetch(this.connection.baseUrl.replace(/\/$/,'')+path,{method,headers:{Authorization:`Bearer ${this.connection.adminToken}`,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}); if(res.status===409)throw new Error("409"); if(!res.ok){throw new Error(adminFailure(res.status,document.documentElement.lang.startsWith("zh")?"zh":"en"))} return res.status===204?undefined as T:res.json() as Promise<T>}
 status(){return this.request<{status:string;host:string;port:number;defaultSlotId:string;openCircuits?:OpenCircuit[];keyAlerts?:StickyKeyAlert[]}>('/admin/status')}
 resetCircuit(upstreamId?:string){return this.request<{openCircuits:OpenCircuit[];keyAlerts?:StickyKeyAlert[]}>('/admin/circuits/reset','POST',upstreamId?{upstreamId}:{})}
 clientKey(){return this.request<{key:string}>('/admin/client-key')}
 switchPrimary(slotId:string,upstreamId:string,previous:Target[]){return this.request<Routes>('/admin/routes/primary','POST',{slotId,upstreamId,previous})}
 routes(){return this.request<Routes>('/admin/routes?versioned=1')} saveRoutes(v:Routes){return this.request<Routes>('/admin/routes','PUT',v)}
 upstreams(){return this.request<{version:1;upstreams:Upstream[]}>('/admin/upstreams')} saveUpstreams(upstreams:Upstream[]){return this.request<{version:1;upstreams:Upstream[]}>('/admin/upstreams','PUT',{version:1,upstreams:upstreams.map(({apiKeyMasked,hasApiKey,apiKeyCount,apiKey,apiKeys,...rest})=>({...rest,...(apiKeys?.length?{apiKeys,apiKey:apiKeys[0]}:apiKey!==undefined?{apiKey}:hasApiKey?{}:{apiKey:''})}))})}
 fetchModels(payload:{upstreamId?:string; protocol?:Protocol; baseUrl?:string; apiKey?:string; customHeaders?:Record<string,string>; anthropicVersion?:string; networkMode?:NetworkMode}){return this.request<FetchModelsResult>('/admin/upstreams/fetch-models','POST',payload)}
 previewCcSwitch(){return this.request<CcSwitchPreview>('/admin/import/cc-switch/preview')}
 applyCcSwitch(items:{sourceId:string;appType:string}[]){return this.request<{imported:number;skipped:number;upstreams:Upstream[]}>('/admin/import/cc-switch/apply','POST',{items})}
 previewLocalApps(){return this.request<LocalAppsPreview>('/admin/import/local-apps/preview')}
 applyLocalApps(sourceIds:string[]){return this.request<{imported:number;skipped:number;upstreams:Upstream[]}>('/admin/import/local-apps/apply','POST',{sourceIds})}
 parseImportText(text:string){return this.request<{candidates:ParsedPasteCandidate[]}>('/admin/import/parse-text','POST',{text})}
 applyParsedImport(items:{name:string;protocol:Protocol;baseUrl:string;apiKey:string;defaultModel?:string;enabledModels?:string[]}[]){return this.request<{imported:number;skipped:number;upstreams:Upstream[]}>('/admin/import/apply-parsed','POST',{items})}
 exportConfig(){return this.request<ConfigBundle>('/admin/config/export')}
 importConfig(bundle:unknown){return this.request<{upstreams:Upstream[];routes:Routes}>('/admin/config/import','POST',bundle)}
 stats(period:StatsPeriod='day'){return this.request<UsageStats>(`/admin/stats?period=${period}`)}
 inspector(){return this.request<RecordEntry[]>('/admin/inspector')} clearInspector(resetStats=false){return this.request<void>(resetStats?'/admin/inspector?resetStats=1':'/admin/inspector','DELETE')}
 capabilities(){return this.request<{records:ModelCapabilityRecord[]}>('/admin/capabilities')}
 setCapabilityOverride(payload:{upstreamId:string;model:string;supportsImages?:boolean;supportsTools?:boolean;supportsThinking?:boolean}){return this.request<ModelCapabilityRecord>('/admin/capabilities','PUT',payload)}
 errorLogs(){return this.request<{entries:RedactedErrorLogEntry[]}>('/admin/error-logs')}
 clearErrorLogs(){return this.request<void>('/admin/error-logs','DELETE')}
 runDiagnostics(deepProbe=false){return this.request<GlobalDiagnosticsReport>('/admin/diagnostics/run','POST',{deepProbe})}
 capabilitySidecars(){return this.request<CapabilitySidecarsState>('/admin/capability-sidecars')}
 saveCapabilitySidecars(payload:Record<string,unknown>){return this.request<CapabilitySidecarsState>('/admin/capability-sidecars','PUT',payload)}
 testWebSearch(query?:string){return this.request<WebSearchTestResult>('/admin/capability-sidecars/test-search','POST',query?{query}:{})}
 mcpStatus(){return this.request<{installed:boolean;mcpConfigPath:string;serverUrl:string}>('/admin/mcp/status')}
 installMcp(){return this.request<{installed:boolean;mcpConfigPath:string;serverUrl:string}>('/admin/mcp/install','POST')}
 restartAntigravity(){return this.request<{restarted:boolean;simulated?:boolean;message:string}>('/admin/antigravity/restart','POST')}
 stream(onRecord:(r:RecordEntry)=>void,onError?:()=>void){const u=new URL('/admin/inspector/stream',this.connection.baseUrl);u.searchParams.set('token',this.connection.adminToken);const s=new EventSource(u);s.onmessage=e=>{try{onRecord(JSON.parse(e.data) as RecordEntry)}catch{}};if(onError)s.onerror=onError;return s}
 takeover(){return this.request<Takeover>('/admin/takeover/status')} preview(source?:string){return this.request<{before:unknown;after:unknown}>(source?`/admin/takeover/preview?source=${encodeURIComponent(source)}`:'/admin/takeover/preview')} apply(){return this.request<Takeover>('/admin/takeover/apply','POST')} restore(source:string){return this.request<Takeover>('/admin/takeover/restore','POST',{source})}
 probe(slotId:string){return this.request<ProbeResult>('/admin/probe','POST',{slotId,multimodal:true})}
 probeSynergy(slotId:string,live=true){return this.request<SynergyProbeResult>('/admin/synergy/probe','POST',{slotId,live})}
}
