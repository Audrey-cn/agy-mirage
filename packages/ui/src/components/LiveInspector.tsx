import { continuationReason, continuationSummary } from '../feedback';
import {useEffect,useRef,useState} from 'react';
import {Check, ChevronDown, Copy, Radio, RotateCcw, Trash2, X} from 'lucide-react';
import type {RecordEntry,RedactedErrorLogEntry,StatsPeriod,UsageStats} from '../api/client';
import {fill, protocolLabel, useI18n} from '../i18n.js';
const compact=(n:number):string=>n>=1e6?`${+(n/1e6).toFixed(1)}M`:n>=1024?`${Math.round(n/1024)}K`:String(n);
// 用大白话说明每条静默修复规则干了什么（未收录的规则直接显示原名）
const FIX_TEXT_ZH:Record<string,string>={schema_int64_coerced:'修复工具参数整数格式',schema_cleanup:'清洗非标工具定义',max_tokens_clamped:'自动安全钳位输出上限',history_images_pruned:'历史旧图自动瘦身（不伤文本缓存）',thinking_effort_mapped:'自动映射思考强度',synergy_routed:'协同分流至辅助模型',vision_relayed:'视觉接力：图转文回灌纯文本主脑',stream_options_downgraded:'自动降级流式参数重试',think_tag_extracted:'拆分内联思考标签',tool_json_salvaged:'挽救残缺工具参数',google_bearer_stripped:'净化原生鉴权头防 401',failover_triggered:'故障自动切换备用节点',rate_limited:'上游限流',rate_limit_skipped:'跳过冷却中的密钥',transient_retry:'瞬时故障静默重试（防断流）',circuit_breaker_skipped:'熔断跳过异常节点',key_rotated:'同厂商多 Key 池自动轮转',context_overflow_failover:'上下文爆窗无感切换大窗口备援',context_overflow_compacted:'上下文爆窗已紧急压缩历史思考/工具日志自救重试',response_control_filtered:'过滤内部控制标签',tool_arguments_missing:'拦截缺少必填参数的调用',tool_arguments_retry:'请求模型纠正工具参数',desktop_handoff:'已交还 Desktop 接续',continuation_stopped:'已停止接续',thinking_runaway_rescued:'已请求模型接续回答',prompt_cache_injected:'自动注入 Prompt Caching 断点省流',prompt_cache_downgraded:'缓存断点被拒时自动降级重试',role_normalized:'修复多轮对话角色顺序',tool_id_mapped:'对齐工具调用 ID',tool_config_mapped:'精准映射工具调用约束 (toolConfig)',structured_output_mapped:'映射结构化 JSON 输出约束 (responseSchema)',url_context_fetched:'自动拉取网页正文注入上下文 (urlContext)',history_tool_output_folded:'历史超长工具日志智能折叠（保留首尾防爆窗）',fast_tier_routed:'轻量后台任务已分流至快速通道省流',subagent_routed:'子代理大脑精细化分流（保留原生 Harness）',tool_arg_coerced:'自动纠偏工具参数类型（如字符串 JSON 转对象）'};
const FIX_TEXT_EN:Record<string,string>={schema_int64_coerced:'Coerced int64 schema fields',schema_cleanup:'Cleaned non-standard tool schema',max_tokens_clamped:'Clamped max output tokens',history_images_pruned:'Pruned earlier history images',thinking_effort_mapped:'Mapped thinking effort level',synergy_routed:'Routed to auxiliary synergy role',vision_relayed:'Vision sidecar relayed images to primary',stream_options_downgraded:'Downgraded stream_options & retried',think_tag_extracted:'Extracted inline <think> tags',tool_json_salvaged:'Salvaged malformed tool JSON',google_bearer_stripped:'Stripped Bearer header for Google',failover_triggered:'Failed over to backup node',rate_limited:'Upstream rate limit',rate_limit_skipped:'Skipped cooling key',transient_retry:'Silently retried transient error',circuit_breaker_skipped:'Skipped open-circuit upstream',key_rotated:'Rotated to next healthy key in pool',context_overflow_failover:'Escalated on context overflow (400)',context_overflow_compacted:'Emergency-compacted history on context overflow & retried',response_control_filtered:'Internal control markup filtered',tool_arguments_missing:'Incomplete tool call blocked',tool_arguments_retry:'Requested corrected arguments',desktop_handoff:'Handed back to Desktop',continuation_stopped:'Continuation stopped',thinking_runaway_rescued:'Continuation requested',prompt_cache_injected:'Injected Prompt Caching breakpoints',prompt_cache_downgraded:'Auto-downgraded cache_control on 400',role_normalized:'Normalized turn role sequence',tool_id_mapped:'Aligned tool call IDs',tool_config_mapped:'Mapped toolConfig tool_choice constraint',structured_output_mapped:'Mapped structured JSON output schema',url_context_fetched:'Fetched webpage content for urlContext',history_tool_output_folded:'Folded oversized historical tool output (head+tail kept)',fast_tier_routed:'Routed lightweight background task to Fast Tier',subagent_routed:'Routed subagent brain while preserving native harness',tool_arg_coerced:'Coerced tool arguments to match declared schema'};
const PERIODS_ZH:[StatsPeriod,string][]=[['day','今日'],['week','近 7 天'],['month','近 30 天'],['year','今年']];
const PERIODS_EN:[StatsPeriod,string][]=[['day','Today'],['week','7 Days'],['month','30 Days'],['year','This Year']];
// 前 6 列各对应一类规则（第 6 列聚合故障转移/瞬时重试/熔断跳过）；末列收纳鉴权净化及其余未列出规则
const MAIN:string[][]=[['synergy_routed','vision_relayed','subagent_routed','fast_tier_routed'],['schema_int64_coerced'],['schema_cleanup','tool_arg_coerced'],['max_tokens_clamped','history_images_pruned','history_tool_output_folded'],['thinking_effort_mapped','thinking_runaway_rescued','desktop_handoff','continuation_stopped'],['failover_triggered','rate_limited','rate_limit_skipped','transient_retry','circuit_breaker_skipped','key_rotated','context_overflow_failover','context_overflow_compacted']];
const ALL_MAIN=new Set(MAIN.flat());
const COLUMNS_ZH=['协同编排','整数修复','定义清洗','长度钳位','思考映射','防断流','鉴权净化'];
const COLUMNS_EN=['Synergy','Int64 Fix','Schema','Clamp','Thinking','Anti-Drop','Auth/Other'];
const guarded=(x:RecordEntry,i:number):number=>x.sanitizations.reduce((n,s)=>{const hit=i<MAIN.length?MAIN[i]!.includes(s.rule):!ALL_MAIN.has(s.rule);return n+(hit?s.count||1:0)},0);
function diagnoseRecord(r:RecordEntry|RedactedErrorLogEntry,lang:'zh'|'en'):{title:string;advice:string;tone:'error'|'amber'}|null{
 const L=(zh:string,en:string)=>lang==='zh'?zh:en;
 const code=r.statusCode;
 const msg=(r.errorMessage||'').toLowerCase();
 if(code===401||code===403)return {tone:'error',title:L('鉴权失败（API Key 无效或无权限）','Authentication failed (invalid or unauthorized key)'),advice:L('请前往「供应商 → 编辑」核对密钥是否过期，或检查多 Key 池标红告警。','Open Providers → Edit to verify or replace the API key.')};
 if(code===402)return {tone:'error',title:L('上游账户余额或套餐额度已耗尽','Upstream balance or plan quota exhausted'),advice:L('请充值、切换其他供应商，或在槽位中配置备援目标实现无感故障转移。','Top up quota or add a failover backup target in Model Slots.')};
 if(code===429) {
   const skipped=r.sanitizations.at(-1)?.rule==='rate_limit_skipped';
   const wait=r.retryAfterSeconds;
   const delay=wait ? L(`当时建议等待 ${wait} 秒。`,`The suggested wait was ${wait}s. `) : '';
   return {tone:'amber',title:skipped ? L('线路冷却中（429）','Route cooling down (429)') : L('上游触发限流（429）','Upstream rate limit (429)'),
     advice:delay+(r.hasToolResult
       ? L('请保留已有回执。重试前核对工具是否已执行，避免重复操作。','Keep the existing tool result. Check for completed actions before retrying.')
       : L('请稍后重试，或选择有独立额度的备用线路。','Retry later or use a backup with independent capacity.'))};
 }
 if(code===413||/context|length|too long|token/i.test(msg))return {tone:'amber',title:L('上下文超出上游模型窗口上限','Request exceeded upstream context window'),advice:L('建议在槽位添加 1M 大窗口备援模型（爆窗时自动静默抢救），或清理历史旧图。','Add a 1M-window backup target for automatic context-overflow rescue.')};
 if(code===400)return {tone:'error',title:L('上游拒绝请求参数（HTTP 400）','Upstream rejected request parameters (HTTP 400)'),advice:L('常见于模型 ID 不存在、不支持图片或参数冲突。建议复制上方脱敏诊断包排查。','Usually an invalid model ID, unsupported image input, or parameter conflict. Copy the redacted bundle above to inspect.')};
 if(code===499)return {tone:'amber',title:L('客户端主动取消了请求','Client cancelled the request'),advice:L('可能是你在 IDE 中停止了生成，或客户端等待超时。','The client aborted generation or timed out waiting.')};
 if(code>=500)return {tone:'error',title:L(`上游服务异常（HTTP ${code}）`,`Upstream server error (HTTP ${code})`),advice:L('属于上游节点波动或不可达；可点击测试连接查看是否需切换「直连 / 系统代理」。','Upstream outage or network drop; test connection to check Direct vs System Proxy.')};
 if ('continuity' in r && r.continuity && (r.continuity.interruptions || ['blocked','incomplete'].includes(r.continuity.state))) {
   const task = r.continuity;
   const status = task.state === 'handoff' ? L('等待 Desktop 接续','Waiting for Desktop')
     : task.state === 'tool' ? L('已发送工具调用，等待回执','Tool sent, awaiting result')
     : task.state === 'answer' ? L('已返回正文，任务结果待核验','Reply returned, outcome unverified')
     : continuationReason(task.state, lang);
   const counts = L(`中断 ${task.interruptions} · 接续 ${task.resumed} · 回执 ${task.receipts} · 拦截重复 ${task.blocked}`,
     `Interruptions ${task.interruptions} · Resumed ${task.resumed} · Results ${task.receipts} · Replays blocked ${task.blocked}`);
   const usage = `${task.tokens} tokens${task.usageComplete ? '' : L('（用量不完整）',' (partial)')}`;
   return {tone: 'amber', title: status, advice: [task.id, counts, usage].join(' · ')};
 }
 const continuation = r.sanitizations.find(a => a.rule === 'thinking_runaway_rescued' || a.rule === 'continuation_stopped');
 if(continuation) return {tone:'amber',title:continuationReason(continuation.continuation?.trigger ?? continuation.detail,lang),advice:continuation.continuation ? continuationSummary(continuation.continuation, lang) : L('已请求模型继续回答或调用工具。可在「扩展能力」调整思考上限，接续可能产生额外费用。','Requested an answer or tool call. Adjust limits in Capabilities. Continuations may incur extra charges.')};
 if(r.sanitizations.some(a=>a.rule==='tool_arguments_missing')) return {tone:'amber',title:L('已拦截缺少必填参数的工具调用','Incomplete tool call blocked'),advice:L('请核对执行结果。其他有效调用可能已执行，无需重复整批操作。','Check the results before retrying. Other valid calls may already have run.')};
 if(r.sanitizations.some(a=>a.rule==='context_overflow_compacted'))return {tone:'amber',title:L('检测到上下文爆窗，已自动紧急压缩历史思考与超长工具日志并自救成功','Context overflow detected; emergency-compacted history and recovered cleanly'),advice:L('本次请求已在单节点自救完成。若长任务频繁触发，建议在槽位中配置 1M 大窗口备援模型。','Recovered automatically on the same node. Add a 1M-window backup target for heavy long runs.')};
 if(r.sanitizations.some(a=>a.rule==='failover_triggered'||a.rule==='context_overflow_failover'))return {tone:'amber',title:L('主节点异常，已自动无感切换至备援节点成功完成','Primary failed; transparently succeeded via backup failover'),advice:L('本次请求未中断，但建议关注主节点健康度。','Request completed cleanly via backup target.')};
 return null;
}

export default function LiveInspector({inspectId,onInspected,records,clear,streaming,fetchStats,fetchErrorLogs,clearErrorLogs}:{inspectId?:string;onInspected?:()=>void;records:RecordEntry[];clear:(resetStats?:boolean)=>void;streaming:boolean;fetchStats:(period:StatsPeriod)=>Promise<UsageStats>;fetchErrorLogs?:()=>Promise<RedactedErrorLogEntry[]>;clearErrorLogs?:()=>Promise<void>}){const {t,lang}=useI18n();const L=(zh:string,en:string)=>lang==='zh'?zh:en;const PERIODS=lang==='zh'?PERIODS_ZH:PERIODS_EN;const COLUMNS=lang==='zh'?COLUMNS_ZH:COLUMNS_EN;const fixText=(rule:string)=>(lang==='zh'?FIX_TEXT_ZH:FIX_TEXT_EN)[rule]??rule;const [id,setId]=useState('');const [period,setPeriod]=useState<StatsPeriod>('day');const [stats,setStats]=useState<UsageStats|null>(null);const [model,setModel]=useState('');const [status,setStatus]=useState('');const [open,setOpen]=useState<Set<string>>(new Set());const [dailyCap,setDailyCap]=useState<number>(()=>Number(localStorage.getItem('mirage-daily-token-cap')||0));const [errorHistory,setErrorHistory]=useState<RedactedErrorLogEntry[]>([]);const [copiedDiag,setCopiedDiag]=useState(false);const activeList:(RecordEntry|RedactedErrorLogEntry)[]=status==='persisted-errors'?errorHistory:records;const r=activeList.find(x=>x.id===id);useEffect(()=>{if(status==='persisted-errors'&&fetchErrorLogs){void fetchErrorLogs().then(setErrorHistory).catch(()=>{})}},[status,fetchErrorLogs]);useEffect(()=>{if(!id)return;const h=(e:KeyboardEvent)=>{if(e.key==='Escape')setId('')};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[id]);
 useEffect(()=>{if(inspectId){setStatus('');setId(inspectId);onInspected?.()}},[inspectId,onInspected]);
 // fetchStats 每次渲染都是新函数，用 ref 固定，只在周期切换或新记录到达时重查
 const latest = records.at(-1);
 const unconfirmed = records.filter(r => r.continuity?.state === 'unconfirmed').length;
 const fetchRef=useRef(fetchStats);fetchRef.current=fetchStats;
 useEffect(()=>{let live=true;fetchRef.current(period).then(s=>{if(live)setStats(s)}).catch(()=>{if(live)setStats(null)});return()=>{live=false}},[period,records.length,latest?.id,unconfirmed]);
 const toggle=(rid:string)=>setOpen(o=>{const n=new Set(o);if(n.has(rid))n.delete(rid);else n.add(rid);return n});
 const recent=records.slice(-60);const peak=Math.max(1,...recent.map(x=>x.totalMs));const locale=lang==='zh'?'zh-CN':'en-US';const ms=(n:number)=>`${Math.round(n)} ${t.inspector.ms}`;const ruleName=(rule:string)=>(t.inspector.rules as Record<string,string>)[rule]??rule;
 const today=new Date().toDateString();
 const todays=records.filter(x=>new Date(x.timestamp).toDateString()===today);
 const ok=todays.filter(x=>x.statusCode<400).length;
 const failovers=todays.reduce((a,x)=>a+x.failoverAttempts.length,0);
 const tokens=records.reduce((a,x)=>({i:a.i+(x.usage?.promptTokenCount||0),o:a.o+(x.usage?.candidatesTokenCount||0),t:a.t+(x.usage?.totalTokenCount||0),c:a.c+(x.usage?.cachedContentTokenCount||0)}),{i:0,o:0,t:0,c:0});
 const avgMs=records.length?Math.round(records.reduce((a,x)=>a+x.totalMs,0)/records.length):0;
 const fixes=records.reduce((a,x)=>a+x.sanitizations.reduce((b,s)=>b+(s.count||1),0),0);
 const models=[...records.reduce((m,x)=>{const e=m.get(x.targetModel)||{n:0,tokens:0};e.n++;e.tokens+=x.usage?.totalTokenCount||0;m.set(x.targetModel,e);return m},new Map<string,{n:number;tokens:number}>())].sort((a,b)=>b[1].n-a[1].n);
 // 统计接口可用时以所选周期为准，否则退回当前内存记录
 const outcomes = stats?.outcomes;
 const partialUsage=stats?.partialUsageRequests ?? todays.filter(r=>r.sanitizations.some(a=>a.continuation?.usageComplete===false||a.rule==='tool_arguments_retry')).length;
 const k=stats?{n:stats.requests,rate:stats.requests?Math.round(stats.success/stats.requests*100):0,failovers:stats.failovers,tokens:stats.totalTokens,i:stats.promptTokens,o:stats.completionTokens,c:stats.cachedTokens||0,hit:stats.cacheHitRate||0,latency:stats.avgLatencyMs,fixes:stats.totalFixes}:{n:todays.length,rate:todays.length?Math.round(ok/todays.length*100):0,failovers,tokens:tokens.t,i:tokens.i,o:tokens.o,c:tokens.c,hit:tokens.i>0?Math.min(100,Math.round(tokens.c/tokens.i*100)):0,latency:avgMs,fixes};
 const dist=stats?stats.models.map(m=>[m.model,{n:m.requests,tokens:m.tokens}] as [string,{n:number;tokens:number}]):models;
 const topModel=Math.max(1,...dist.map(m=>m[1].tokens));
 const modelOptions=[...new Set([...records.map(x=>x.targetModel),...stats?.models.map(m=>m.model)??[]])];
 const [clearFailed,setClearFailed]=useState(false);
 const clearLogs=async()=>{if(!clearErrorLogs||!window.confirm(L('确定永久清空异常日志？','Permanently clear the error log?')))return;try{await clearErrorLogs();setErrorHistory([]);setClearFailed(false)}catch{setClearFailed(true)}};
 const filtered=status==='persisted-errors'?errorHistory.filter(x=>!model||x.targetModel===model):records.filter(x=>(!model||x.targetModel===model)&&(status==='error'?x.statusCode>=400:status==='fixed'?x.sanitizations.length>0:true));
 const copyDiagnostic=(rec:RecordEntry|RedactedErrorLogEntry)=>{const bundle={mirageDiagnosticVersion:1,exportedAt:new Date().toISOString(),redacted:true,request:{id:rec.id,timestamp:rec.timestamp,slotId:rec.slotId,upstreamName:rec.upstreamName,protocol:rec.protocol,targetModel:rec.targetModel,isStream:rec.isStream,statusCode:rec.statusCode,retryAfterSeconds:rec.retryAfterSeconds,firstOutputMs:rec.firstOutputMs,thinkingMs:rec.thinkingMs,maxIdleMs:rec.maxIdleMs,continuity:rec.continuity,responseState:rec.responseState,hasToolResult:rec.hasToolResult,ttfbMs:rec.ttfbMs?Math.round(rec.ttfbMs):undefined,totalMs:Math.round(rec.totalMs),hasImages:rec.hasImages,imageCount:rec.imageCount,toolCount:rec.toolCount,usage:'usage' in rec?rec.usage:undefined,errorMessage:rec.errorMessage,failoverAttempts:rec.failoverAttempts,sanitizations:rec.sanitizations,inboundSummary:'inboundSummary' in rec?rec.inboundSummary:undefined}};void navigator.clipboard?.writeText(JSON.stringify(bundle,null,2));setCopiedDiag(true);setTimeout(()=>setCopiedDiag(false),1800)};
 return <div>{clearFailed&&<p role="alert" className="error">{L('清空失败，请重试。','Could not clear the log. Please retry.')}</p>}{id&&!r&&<p role="status">{L('该请求已离开实时列表，可在错误日志中查找。','Request no longer in the live feed. Check the error log.')}</p>}<div className="view-heading"><div className="actions" style={{width:'100%',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 12px'}}>
   <div className="actions"><span className="live-label"><i className={streaming?'':'off'}/> {streaming?t.inspector.live:t.inspector.reconnecting}</span>
    <div className="segmented" role="group" aria-label={L('统计周期','Period')}>{PERIODS.map(([p,label])=><button key={p} type="button" className={period===p?'on':''} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{label}</button>)}</div>
   </div>
   <div className="actions" style={{flexWrap:'wrap'}}>
    {fetchErrorLogs&&<div className="segmented" role="group" aria-label={L('视图切换','Feed mode')}>
     <button type="button" className={status!=='persisted-errors'?'on':''} onClick={()=>setStatus('')}>{L('实时请求流','Live Feed')}</button>
     <button type="button" className={status==='persisted-errors'?'on':''} onClick={()=>setStatus('persisted-errors')}>{L('异常日志（重启保留）','Error Log')}</button>
    </div>}
    <select aria-label={L('模型筛选','Filter by model')} value={model} onChange={e=>setModel(e.target.value)} style={{padding:'6px 26px 6px 10px',fontSize:11}}><option value="">{L('全部模型','All models')}</option>{modelOptions.map(m=><option key={m} value={m}>{m}</option>)}</select>
    {status!=='persisted-errors'&&<select aria-label={L('状态筛选','Filter by status')} value={status} onChange={e=>setStatus(e.target.value)} style={{padding:'6px 26px 6px 10px',fontSize:11}}><option value="">{L('全部状态','All')}</option><option value="error">{L('仅异常','Errors only')}</option><option value="fixed">{L('仅触发守护','Guarded only')}</option></select>}
    <select aria-label={L('日 Token 警戒线','Daily token alert')} value={String(dailyCap)} onChange={e=>{const v=Number(e.target.value);setDailyCap(v);localStorage.setItem('mirage-daily-token-cap',String(v))}} style={{padding:'6px 26px 6px 10px',fontSize:11}}><option value="0">{L('警戒线: 不限','Alert: Off')}</option><option value="1000000">{L('警戒线: 1M/日','Alert: 1M/day')}</option><option value="3000000">{L('警戒线: 3M/日','Alert: 3M/day')}</option><option value="5000000">{L('警戒线: 5M/日','Alert: 5M/day')}</option><option value="10000000">{L('警戒线: 10M/日','Alert: 10M/day')}</option></select>
    <button className="secondary-button" onClick={()=>status==='persisted-errors'&&clearErrorLogs?void clearLogs():window.confirm(L('清空当前请求记录？','Clear the current request feed?'))&&clear(false)}><Trash2 size={14}/> {status==='persisted-errors'?L('清空日志','Clear Logs'):t.inspector.clear}</button>
    <button className="icon-button" data-tooltip={L('清空请求流并重置周/月累计统计','Clear feed & reset cumulative stats')} aria-label={L('重置累计统计','Reset cumulative stats')} onClick={()=>{if(!window.confirm(L('将清空请求流并重置全部累计统计，无法撤销。继续吗？','Clear requests and reset cumulative statistics? This cannot be undone.')))return;clear(true);setTimeout(()=>void fetchStats(period).then(setStats).catch(()=>{}),250)}}><RotateCcw size={14}/></button>
   </div>
  </div></div>
  <div className="stat-grid">
   <div className="stat-card"><small>{L('请求总数','Requests')}</small><strong>{k.n}</strong><small>{L('HTTP 成功率','HTTP success')} {k.rate}% · {fill(t.inspector.failovers,{n:k.failovers})}</small></div>
   <div className="stat-card" style={period==='day'&&dailyCap>0&&k.tokens>=dailyCap?{borderColor:'var(--danger)'}:period==='day'&&dailyCap>0&&k.tokens>=dailyCap*0.8?{borderColor:'var(--warn)'}:undefined}><small>{t.inspector.stats.tokens}{partialUsage > 0 && L(` · ${partialUsage} 条用量不完整`,` · ${partialUsage} partial`)}{period==='day'&&dailyCap>0&&<span style={{marginLeft:6,color:k.tokens>=dailyCap?'var(--danger)':k.tokens>=dailyCap*0.8?'var(--warn)':'var(--muted)'}}>{Math.round(k.tokens/dailyCap*100)}%</span>}</small><strong>{compact(k.tokens)}</strong><small>{k.c>0?<span className="success">{L(`缓存命中 ${k.hit}% · 省 ${compact(k.c)}`,`${k.hit}% cached · ${compact(k.c)} saved`)}</span>:fill(t.inspector.inOut,{i:compact(k.i),o:compact(k.o)})}</small></div>
   <div className="stat-card"><small>{L('平均首次有效输出','Avg first output')}</small>
    <strong>{stats?.avgFirstOutputMs !== undefined ? ms(stats.avgFirstOutputMs) : t.inspector.none}</strong>
    <small>{L(`${stats?.firstOutputSamples ?? 0} 条样本 · 平均总耗时`,`${stats?.firstOutputSamples ?? 0} samples · Avg total`)} {ms(k.latency)}</small>
   </div>
   <div className="stat-card"><small>{L('守护记录','Guard events')}</small><strong style={{color:'var(--ok)',fontWeight:700}}>{k.fixes}</strong><small>{L('含接续与纠正尝试','Includes recovery attempts')}</small></div>
  </div>
  {outcomes && <details className="disclosure">
   <summary>{L('请求结果与工具纠正','Response outcomes and tool corrections')} · {L('正文','Answer')} {outcomes.answer ?? 0} · {L('工具','Tool')} {outcomes.tool ?? 0} · {L('有回执','With results')} {outcomes.resultRequests ?? 0}</summary>
   <div className="disclosure-body tabular-nums">
    <div>{L('返回正文','Answer')} {outcomes.answer ?? 0} · {L('发出工具调用','Tool issued')} {outcomes.tool ?? 0} · {L('携带回执的请求','Requests with tool results')} {outcomes.resultRequests ?? 0} · {L('桌面新增回执','New desktop receipts')} {outcomes.receipts ?? 0} · {L('已发起续接','Handoff issued')} {outcomes.handoff ?? 0} · {L('拦截','Blocked')} {outcomes.blocked ?? 0}</div>
    <div>{L('中断或未完成','Stalled or incomplete')} {(outcomes.stalled ?? 0)+(outcomes.incomplete ?? 0)+(outcomes.unconfirmed ?? 0)} · {L('客户端取消','Client cancelled')} {outcomes.cancelled ?? 0} · {L('请求失败','Failed')} {outcomes.failed ?? 0} · {L('未跟踪','Untracked')} {outcomes.unknown ?? 0}</div>
    <div>{L('缺参拦截','Missing arguments')} {outcomes.toolRejected ?? 0} · {L('请求纠正','Correction requested')} {outcomes.toolRetried ?? 0} · {L('纠正后发出调用','Tool issued after correction')} {outcomes.correctedTool ?? 0}</div>
    {(outcomes.rateLimited || outcomes.cooldownSkipped) ? <div>
      {L('遇到上游限流','Rate limited')} {outcomes.rateLimited ?? 0} · {L('跳过冷却密钥','Skipped cooling keys')} {outcomes.cooldownSkipped ?? 0}
      <small className="muted"> {L('同一请求可能命中两项，也可能已切换成功。','Counts can overlap and include successful failovers.')}</small>
    </div> : null}
    <small className="muted">{L('按请求统计。正文不代表任务完成，桌面回执也可能包含执行错误。平均首次输出仅包含有观测值的请求。','Per request. Answers do not establish task completion. Desktop receipts can contain errors. First output averages include observed samples only.')}</small>
    {stats?.models.filter(m => m.outcomes && (!model || model === m.model)).map(m => {
      const o = m.outcomes!;
      const incomplete = (o.stalled ?? 0) + (o.incomplete ?? 0) + (o.unconfirmed ?? 0) + (o.blocked ?? 0);
      return <div key={m.model} style={{overflowWrap:'anywhere'}}>
        <strong>{m.model}</strong> · {L('平均首次输出','Avg first output')} {m.avgFirstOutputMs === undefined ? '—' : ms(m.avgFirstOutputMs)} ({m.firstOutputSamples ?? 0})
        {' · '}{L('正文','Answer')} {o.answer ?? 0} · {L('工具','Tool')} {o.tool ?? 0} · {L('携带回执','With results')} {o.resultRequests ?? 0} · {L('桌面新增回执','New desktop receipts')} {o.receipts ?? 0} · {L('发起接续','Handoff')} {o.handoff ?? 0} · {L('未完成或拦截','Incomplete or blocked')} {incomplete}
        {o.rescueAttempts ? <div className="muted">
          {L('网关续答','Gateway continuations')} {o.rescueAttempts} · {L('正文','Answer')} {o.rescueAnswers ?? 0} · {L('工具','Tool')} {o.rescueTools ?? 0}
          {' · '}{L('未完成','Incomplete')} {o.rescueIncomplete ?? 0} · {L('失败或取消','Failed or cancelled')} {o.rescueFailed ?? 0}
          {' · '}{L('全程 ≥30 秒','Total ≥30s')} {o.rescueSlow ?? 0}
        </div> : null}
      </div>;
    })}
   </div>
  </details>}
  {(dist.length>0||recent.length>0)&&<details className="disclosure request-trends" open={k.n>=5}><summary>{L('模型用量与近期耗时','Model usage & recent latency')}</summary><div className="monitor-charts">
   <div className="panel"><small className="muted">{L('各模型消耗分布','Usage by Model')}</small><div style={{display:'grid',gap:8,marginTop:10}}>
    {dist.map(([name,m])=><div key={name} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:'3px 10px',fontSize:11}}>
     <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{name}</span>
     <span className="tabular-nums" style={{color:'var(--muted)',whiteSpace:'nowrap'}}>{L(`${m.n} 次`,`${m.n} reqs`)} · {compact(m.tokens)} tokens</span>
     <div style={{gridColumn:'1/-1',height:6,borderRadius:3,background:'var(--soft)',overflow:'hidden'}}><div style={{width:`${m.tokens/topModel*100}%`,height:'100%',background:'var(--accent)'}}/></div>
    </div>)}
   </div></div>
   <div className="panel"><small className="muted">{L('近期请求耗时','Recent Latency')}</small><div style={{overflowX:'auto',marginTop:10}}><svg width={recent.length*18} height={72} viewBox={`0 0 ${recent.length*18} 100`} preserveAspectRatio="none" role="img" aria-label={L('近期请求耗时','Recent Latency')} style={{display:'block'}}>{recent.map((x,i)=>{const h=Math.max(4,x.totalMs/peak*100);return <rect key={x.id} x={i*18} y={100-h} width={14} height={h} rx={2} fill={x.statusCode<400?'var(--ok)':'var(--danger)'}><title>{x.slotId} · {x.targetModel} · {Math.round(x.totalMs)} {t.inspector.ms}</title></rect>})}</svg></div></div>
  </div></details>}
  <div className="feed-list">{filtered.map(x=>{
   const state = x.continuity?.state ?? x.responseState;
   const pending = state && ['incomplete','blocked','stalled','unconfirmed','handoff'].includes(state);
   const isOpen=open.has(x.id);const total=x.sanitizations.reduce((a,s)=>a+(s.count||1),0);return <div key={x.id} className="feed-row" style={{padding:0,gap:0}}>
   <button type="button" aria-expanded={isOpen} onClick={()=>toggle(x.id)} style={{display:'flex',alignItems:'center',gap:10,width:'100%',minWidth:0,padding:'10px 12px',border:0,background:'transparent',color:'inherit',textAlign:'left'}}>
    <i className="dot" style={{flex:'none',...(x.statusCode>=400?{background:'var(--danger)',boxShadow:'none'}:pending?{background:'var(--warn)',boxShadow:'none'}:{})}}/>
    <span style={{flex:'1 1 auto',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}><strong>{x.targetModel}</strong><small> · {x.upstreamName}</small></span>
    <span className="tabular-nums" style={{flex:'none',fontSize:11,color:'var(--muted)',whiteSpace:'nowrap'}}>{new Date(x.timestamp).toLocaleTimeString(locale)} · {'usage' in x&&(x as RecordEntry).usage?compact((x as RecordEntry).usage!.totalTokenCount):t.inspector.none} · {ms(x.totalMs)}</span>
    <span className={total?'fix-pill':''} style={total?{flex:'none',whiteSpace:'nowrap'}:{flex:'none',whiteSpace:'nowrap',padding:'3px 8px',borderRadius:999,fontSize:11,fontWeight:600,color:'var(--muted)',background:'var(--soft)'}}>{x.statusCode>=400 ? `HTTP ${x.statusCode}` : state === 'handoff' ? L('已发起接续','Handoff') : pending ? L('未完成或待核实','Incomplete or unconfirmed') : state === 'tool' ? L('工具调用','Tool sent') : state === 'answer' ? L('已返回正文','Answer returned') : total ? L(`共守护 ${total} 项`,`${total} guarded`) : L('未跟踪','Untracked')}</span>
    <ChevronDown size={14} style={{flex:'none',color:'var(--muted)',transform:isOpen?'rotate(180deg)':'',transition:'transform .16s ease'}}/>
   </button>
   <div inert={!isOpen} style={{display:'grid',gridTemplateRows:isOpen?'1fr':'0fr',transition:'grid-template-rows .18s ease'}}><div style={{overflow:'hidden',minHeight:0}}>
    <table style={{tableLayout:'fixed',width:'100%',whiteSpace:'normal'}}>
     <thead><tr>{COLUMNS.map((label,i)=><th key={label} data-tooltip={fixText(MAIN[i]?.[0]??'google_bearer_stripped')} style={{padding:'7px 4px',textAlign:'center',whiteSpace:'normal',lineHeight:1.3,letterSpacing:0}}>{label}</th>)}</tr></thead>
     <tbody><tr style={{cursor:'default'}}>{COLUMNS.map((label,i)=>{const n=guarded(x,i);return <td key={label} style={{padding:'9px 4px',textAlign:'center',fontSize:12}}>{n===0?<span className="muted">—</span>:n===1?<span className="success" style={{fontWeight:700}}>✓</span>:<strong className="success tabular-nums">×{n}</strong>}</td>})}</tr></tbody>
    </table>
    <div style={{padding:'2px 12px 10px',textAlign:'right'}}><button type="button" className="text-button" onClick={()=>setId(x.id)}>{L('查看完整报文明细','View full payload details')}</button></div>
   </div></div>
  </div>})}</div>
  {records.length>0&&!filtered.length&&<div className="empty compact"><span>{L('没有符合筛选条件的记录','No records match the current filters')}</span></div>}
  {!records.length&&<div className="empty"><Radio size={22}/><strong>{t.inspector.waiting}</strong><span>{t.inspector.waitingDesc}</span></div>}
  {status==='persisted-errors'&&errorHistory.length>0&&clearErrorLogs&&<div style={{marginTop:10,textAlign:'right'}}><button type="button" className="text-button" onClick={()=>void clearLogs()}>{L('清空持久化异常日志','Clear persisted error log')}</button></div>}
  {r&&<div className="modal-backdrop" onClick={()=>setId('')}><div className="modal-card" role="dialog" aria-modal="true" aria-label={t.inspector.detail} onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{t.inspector.detail} · {r.slotId}</h3><div className="actions" style={{marginLeft:'auto'}}><button type="button" className="secondary-button" style={{padding:'5px 10px',fontSize:11.5}} onClick={()=>copyDiagnostic(r)}>{copiedDiag?<Check size={13}/>:<Copy size={13}/>} {copiedDiag?L('已复制脱敏诊断包','Diagnostic Copied'):L('复制脱敏诊断包','Copy Diagnostic')}</button><button className="icon-button" data-tooltip={t.inspector.close} aria-label={t.inspector.close} onClick={()=>setId('')}><X size={16}/></button></div></div>
   <div className="modal-body">
    {(()=>{const diag=diagnoseRecord(r,lang);if(!diag)return null;return <div className="drift-alert" style={diag.tone==='error'?{borderColor:'rgba(239,68,68,.35)',background:'rgba(239,68,68,.08)',color:'var(--text)',margin:0}:{margin:0}}><div><strong style={{display:'block',fontSize:12,marginBottom:2}}>{diag.title}</strong><small className="muted" style={{margin:0}}>{diag.advice}</small></div></div>})()}
    <p className="muted" style={{margin:0}}>{r.upstreamName} · {r.targetModel} · <span className={'protocol '+r.protocol}>{protocolLabel(t,r.protocol)}</span> · HTTP {r.statusCode}{'usage' in r&&(r as RecordEntry).usage?.thoughtsTokenCount?` · ${L('思考','Reasoning')} ${compact((r as RecordEntry).usage!.thoughtsTokenCount!)}`:''}</p>
    {r.hasToolResult && <small>{L('本次请求携带工具回执','This request includes a tool result')}</small>}
    {r.maxIdleMs !== undefined && <div className="tabular-nums">
      {L('首次有效输出','First output')} {r.firstOutputMs === undefined ? '—' : r.firstOutputMs + ' ms'}{r.isStream && <> · {L('前置思考','Initial thinking')} {r.thinkingMs === undefined ? '—' : r.thinkingMs + ' ms'} · {L('最长帧间停顿','Max stream gap')} {r.maxIdleMs} ms</>}
    </div>}
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.sanitizerReport}</h4>{r.sanitizations.length?r.sanitizations.map((a,i)=><div className="detail-item" key={i}><span className="audit">{ruleName(a.rule)}{a.count?` ×${a.count}`:''}</span><p>{a.continuation ? continuationReason(a.continuation.trigger,lang) + ' · ' + a.continuation.chars + L(' 字',' chars') : a.detail}</p></div>):<p className="muted">{t.inspector.noSanitizations}</p>}</div>
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.inbound}</h4><p>{fill(t.inspector.images,{n:r.imageCount})} · {fill(t.inspector.tools,{n:r.toolCount})}</p><pre style={{margin:0,padding:12,borderRadius:6,background:'var(--soft)',fontSize:10,lineHeight:1.6,whiteSpace:'pre-wrap',wordBreak:'break-all'}}>{JSON.stringify('inboundSummary' in r&&r.inboundSummary?r.inboundSummary:{statusCode:r.statusCode,hasImages:r.hasImages,imageCount:r.imageCount,toolCount:r.toolCount},null,2)}</pre></div>
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.failover}</h4>{r.failoverAttempts.length?r.failoverAttempts.map((a,i)=><p key={i}>{a.upstreamId} / {a.model} · {a.statusCode||'—'}<br/>{a.error}</p>):<p className="muted">{t.inspector.noFailover}</p>}{r.errorMessage&&<><h4 style={{margin:'12px 0 8px'}}>{t.inspector.error}</h4><p className="error">{r.errorMessage}</p></>}</div>
   </div>
  </div></div>}
 </div>}
