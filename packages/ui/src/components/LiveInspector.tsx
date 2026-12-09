import {useEffect,useRef,useState} from 'react';
import {Check, ChevronDown, Copy, Radio, RotateCcw, Trash2, X} from 'lucide-react';
import type {RecordEntry,RedactedErrorLogEntry,StatsPeriod,UsageStats} from '../api/client';
import {fill, protocolLabel, useI18n} from '../i18n.js';
const compact=(n:number):string=>n>=1e6?`${+(n/1e6).toFixed(1)}M`:n>=1024?`${Math.round(n/1024)}K`:String(n);
// 用大白话说明每条静默修复规则干了什么（未收录的规则直接显示原名）
const FIX_TEXT_ZH:Record<string,string>={schema_int64_coerced:'修复工具参数整数格式',schema_cleanup:'清洗非标工具定义',max_tokens_clamped:'自动安全钳位输出上限',history_images_pruned:'历史旧图自动瘦身（不伤文本缓存）',thinking_effort_mapped:'自动映射思考强度',synergy_routed:'协同分流至辅助模型',vision_relayed:'视觉接力：图转文回灌纯文本主脑',stream_options_downgraded:'自动降级流式参数重试',think_tag_extracted:'拆分内联思考标签',tool_json_salvaged:'挽救残缺工具参数',google_bearer_stripped:'净化原生鉴权头防 401',failover_triggered:'故障自动切换备用节点',transient_retry:'瞬时故障静默重试（防断流）',circuit_breaker_skipped:'熔断跳过异常节点',key_rotated:'同厂商多 Key 池自动轮转',context_overflow_failover:'上下文爆窗无感切换大窗口备援',thinking_runaway_rescued:'思考链超限/复读刹车，已通过「思考接续收敛」保智抢救',prompt_cache_injected:'自动注入 Prompt Caching 断点省流',prompt_cache_downgraded:'缓存断点被拒时自动降级重试',role_normalized:'修复多轮对话角色顺序',tool_id_mapped:'对齐工具调用 ID',tool_config_mapped:'精准映射工具调用约束 (toolConfig)',structured_output_mapped:'映射结构化 JSON 输出约束 (responseSchema)',url_context_fetched:'自动拉取网页正文注入上下文 (urlContext)',history_tool_output_folded:'历史超长工具日志智能折叠（保留首尾防爆窗）',fast_tier_routed:'轻量后台任务已分流至快速通道省流'};
const FIX_TEXT_EN:Record<string,string>={schema_int64_coerced:'Coerced int64 schema fields',schema_cleanup:'Cleaned non-standard tool schema',max_tokens_clamped:'Clamped max output tokens',history_images_pruned:'Pruned earlier history images',thinking_effort_mapped:'Mapped thinking effort level',synergy_routed:'Routed to auxiliary synergy role',vision_relayed:'Vision sidecar relayed images to primary',stream_options_downgraded:'Downgraded stream_options & retried',think_tag_extracted:'Extracted inline <think> tags',tool_json_salvaged:'Salvaged malformed tool JSON',google_bearer_stripped:'Stripped Bearer header for Google',failover_triggered:'Failed over to backup node',transient_retry:'Silently retried transient error',circuit_breaker_skipped:'Skipped open-circuit upstream',key_rotated:'Rotated to next healthy key in pool',context_overflow_failover:'Escalated on context overflow (400)',thinking_runaway_rescued:'Runaway thinking intercepted & converged to final answer',prompt_cache_injected:'Injected Prompt Caching breakpoints',prompt_cache_downgraded:'Auto-downgraded cache_control on 400',role_normalized:'Normalized turn role sequence',tool_id_mapped:'Aligned tool call IDs',tool_config_mapped:'Mapped toolConfig tool_choice constraint',structured_output_mapped:'Mapped structured JSON output schema',url_context_fetched:'Fetched webpage content for urlContext',history_tool_output_folded:'Folded oversized historical tool output (head+tail kept)',fast_tier_routed:'Routed lightweight background task to Fast Tier'};
const PERIODS_ZH:[StatsPeriod,string][]=[['day','今日'],['week','近 7 天'],['month','近 30 天'],['year','今年']];
const PERIODS_EN:[StatsPeriod,string][]=[['day','Today'],['week','7 Days'],['month','30 Days'],['year','This Year']];
// 前 6 列各对应一类规则（第 6 列聚合故障转移/瞬时重试/熔断跳过）；末列收纳鉴权净化及其余未列出规则
const MAIN:string[][]=[['synergy_routed','vision_relayed'],['schema_int64_coerced'],['schema_cleanup'],['max_tokens_clamped','history_images_pruned'],['thinking_effort_mapped','thinking_runaway_rescued'],['failover_triggered','transient_retry','circuit_breaker_skipped','key_rotated','context_overflow_failover']];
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
 if(code===429)return {tone:'amber',title:L('触发上游速率限制（429）','Upstream rate limit reached (429)'),advice:L('可在同一供应商下配置「多 Key 池」自动轮转，或在槽位中增加备援模型。','Add a Multi-Key Pool on this provider or a backup target in Model Slots.')};
 if(code===413||/context|length|too long|token/i.test(msg))return {tone:'amber',title:L('上下文超出上游模型窗口上限','Request exceeded upstream context window'),advice:L('建议在槽位添加 1M 大窗口备援模型（爆窗时自动静默抢救），或清理历史旧图。','Add a 1M-window backup target for automatic context-overflow rescue.')};
 if(code===400)return {tone:'error',title:L('上游拒绝请求参数（HTTP 400）','Upstream rejected request parameters (HTTP 400)'),advice:L('常见于模型 ID 不存在、不支持图片或参数冲突。建议复制上方脱敏诊断包排查。','Usually an invalid model ID, unsupported image input, or parameter conflict. Copy the redacted bundle above to inspect.')};
 if(code===499)return {tone:'amber',title:L('客户端主动取消了请求','Client cancelled the request'),advice:L('可能是你在 IDE 中停止了生成，或客户端等待超时。','The client aborted generation or timed out waiting.')};
 if(code>=500)return {tone:'error',title:L(`上游服务异常（HTTP ${code}）`,`Upstream server error (HTTP ${code})`),advice:L('属于上游节点波动或不可达；可点击测试连接查看是否需切换「直连 / 系统代理」。','Upstream outage or network drop; test connection to check Direct vs System Proxy.')};
 if(r.sanitizations.some(a=>a.rule==='thinking_runaway_rescued'))return {tone:'amber',title:L('检测到思考链超限或复读空转，已通过「思考接续收敛」抢救本次回复','Runaway thinking intercepted; rescued via Thought-to-Answer Continuation'),advice:L('Mirage 保留了前段有效思考并引导模型输出正文，未直接黑箱丢弃推理。若频繁触发，建议在「模型槽位」关闭该模型思考链或切换思考可控的模型。','Leading reasoning was preserved and converged into a final answer. If this happens often, adjust thinking settings in Model Slots or switch models.')};
 if(r.sanitizations.some(a=>a.rule==='failover_triggered'||a.rule==='context_overflow_failover'))return {tone:'amber',title:L('主节点异常，已自动无感切换至备援节点成功完成','Primary failed; transparently succeeded via backup failover'),advice:L('本次请求未中断，但建议关注主节点健康度。','Request completed cleanly via backup target.')};
 return null;
}

export default function LiveInspector({records,clear,streaming,fetchStats,fetchErrorLogs,clearErrorLogs}:{records:RecordEntry[];clear:(resetStats?:boolean)=>void;streaming:boolean;fetchStats:(period:StatsPeriod)=>Promise<UsageStats>;fetchErrorLogs?:()=>Promise<RedactedErrorLogEntry[]>;clearErrorLogs?:()=>Promise<void>}){const {t,lang}=useI18n();const L=(zh:string,en:string)=>lang==='zh'?zh:en;const PERIODS=lang==='zh'?PERIODS_ZH:PERIODS_EN;const COLUMNS=lang==='zh'?COLUMNS_ZH:COLUMNS_EN;const fixText=(rule:string)=>(lang==='zh'?FIX_TEXT_ZH:FIX_TEXT_EN)[rule]??rule;const [id,setId]=useState('');const [period,setPeriod]=useState<StatsPeriod>('day');const [stats,setStats]=useState<UsageStats|null>(null);const [model,setModel]=useState('');const [status,setStatus]=useState('');const [open,setOpen]=useState<Set<string>>(new Set());const [dailyCap,setDailyCap]=useState<number>(()=>Number(localStorage.getItem('mirage-daily-token-cap')||0));const [errorHistory,setErrorHistory]=useState<RedactedErrorLogEntry[]>([]);const [copiedDiag,setCopiedDiag]=useState(false);const activeList:(RecordEntry|RedactedErrorLogEntry)[]=status==='persisted-errors'?errorHistory:records;const r=activeList.find(x=>x.id===id);useEffect(()=>{if(status==='persisted-errors'&&fetchErrorLogs){void fetchErrorLogs().then(setErrorHistory).catch(()=>{})}},[status,fetchErrorLogs]);useEffect(()=>{if(!id)return;const h=(e:KeyboardEvent)=>{if(e.key==='Escape')setId('')};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[id]);
 // fetchStats 每次渲染都是新函数，用 ref 固定，只在周期切换或新记录到达时重查
 const fetchRef=useRef(fetchStats);fetchRef.current=fetchStats;
 useEffect(()=>{let live=true;fetchRef.current(period).then(s=>{if(live)setStats(s)}).catch(()=>{if(live)setStats(null)});return()=>{live=false}},[period,records.length]);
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
 const k=stats?{n:stats.requests,rate:stats.requests?Math.round(stats.success/stats.requests*100):0,failovers:stats.failovers,tokens:stats.totalTokens,i:stats.promptTokens,o:stats.completionTokens,c:stats.cachedTokens||0,hit:stats.cacheHitRate||0,latency:stats.avgLatencyMs,fixes:stats.totalFixes}:{n:todays.length,rate:todays.length?Math.round(ok/todays.length*100):0,failovers,tokens:tokens.t,i:tokens.i,o:tokens.o,c:tokens.c,hit:tokens.i>0?Math.min(100,Math.round(tokens.c/tokens.i*100)):0,latency:avgMs,fixes};
 const dist=stats?stats.models.map(m=>[m.model,{n:m.requests,tokens:m.tokens}] as [string,{n:number;tokens:number}]):models;
 const topModel=Math.max(1,...dist.map(m=>m[1].tokens));
 const modelOptions=[...new Set(records.map(x=>x.targetModel))];
 const filtered=status==='persisted-errors'?errorHistory.filter(x=>!model||x.targetModel===model):records.filter(x=>(!model||x.targetModel===model)&&(status==='error'?x.statusCode>=400:status==='fixed'?x.sanitizations.length>0:true));
 const copyDiagnostic=(rec:RecordEntry|RedactedErrorLogEntry)=>{const bundle={mirageDiagnosticVersion:1,exportedAt:new Date().toISOString(),redacted:true,request:{id:rec.id,timestamp:rec.timestamp,slotId:rec.slotId,upstreamName:rec.upstreamName,protocol:rec.protocol,targetModel:rec.targetModel,isStream:rec.isStream,statusCode:rec.statusCode,ttfbMs:rec.ttfbMs?Math.round(rec.ttfbMs):undefined,totalMs:Math.round(rec.totalMs),hasImages:rec.hasImages,imageCount:rec.imageCount,toolCount:rec.toolCount,usage:'usage' in rec?rec.usage:undefined,errorMessage:rec.errorMessage,failoverAttempts:rec.failoverAttempts,sanitizations:rec.sanitizations,inboundSummary:'inboundSummary' in rec?rec.inboundSummary:undefined}};void navigator.clipboard?.writeText(JSON.stringify(bundle,null,2));setCopiedDiag(true);setTimeout(()=>setCopiedDiag(false),1800)};
 return <div><div className="view-heading"><div className="actions" style={{width:'100%',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 12px'}}>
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
    <button className="secondary-button" onClick={()=>status==='persisted-errors'&&clearErrorLogs?void clearErrorLogs().then(()=>setErrorHistory([])):clear(false)}><Trash2 size={14}/> {status==='persisted-errors'?L('清空日志','Clear Logs'):t.inspector.clear}</button>
    <button className="icon-button" data-tooltip={L('清空请求流并重置周/月累计统计','Clear feed & reset cumulative stats')} aria-label={L('重置累计统计','Reset cumulative stats')} onClick={()=>{clear(true);setTimeout(()=>void fetchStats(period).then(setStats).catch(()=>{}),250)}}><RotateCcw size={14}/></button>
   </div>
  </div></div>
  <div className="stat-grid">
   <div className="stat-card"><small>{L('请求总数','Requests')}</small><strong>{k.n}</strong><small>{fill(t.inspector.successRate,{n:k.rate})} · {fill(t.inspector.failovers,{n:k.failovers})}</small></div>
   <div className="stat-card" style={period==='day'&&dailyCap>0&&k.tokens>=dailyCap?{borderColor:'#e55e59'}:period==='day'&&dailyCap>0&&k.tokens>=dailyCap*0.8?{borderColor:'#f59e0b'}:undefined}><small>{t.inspector.stats.tokens}{period==='day'&&dailyCap>0&&<span style={{marginLeft:6,color:k.tokens>=dailyCap?'#e55e59':k.tokens>=dailyCap*0.8?'#d97706':'var(--muted)'}}>{Math.round(k.tokens/dailyCap*100)}%</span>}</small><strong>{compact(k.tokens)}</strong><small>{k.c>0?<span className="success">{L(`缓存命中 ${k.hit}% · 省 ${compact(k.c)}`,`${k.hit}% cached · ${compact(k.c)} saved`)}</span>:fill(t.inspector.inOut,{i:compact(k.i),o:compact(k.o)})}</small></div>
   <div className="stat-card"><small>{L('平均响应耗时','Avg Latency')}</small><strong>{k.latency||t.inspector.none}</strong><small>{t.inspector.ms}</small></div>
   <div className="stat-card"><small>{L('累计静默修复','Silent Guards')}</small><strong style={{color:'#12a77a',fontWeight:700}}>{k.fixes}</strong><small>{L('已为你自动规避潜在报错','Potential errors prevented')}</small></div>
  </div>
  {(dist.length>0||recent.length>0)&&<div className="monitor-charts" style={{marginBottom:14}}>
   <div className="panel"><small className="muted">{L('各模型消耗分布','Usage by Model')}</small><div style={{display:'grid',gap:8,marginTop:10}}>
    {dist.map(([name,m])=><div key={name} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:'3px 10px',fontSize:11}}>
     <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{name}</span>
     <span className="tabular-nums" style={{color:'var(--muted)',whiteSpace:'nowrap'}}>{L(`${m.n} 次`,`${m.n} reqs`)} · {compact(m.tokens)} tokens</span>
     <div style={{gridColumn:'1/-1',height:6,borderRadius:3,background:'var(--soft)',overflow:'hidden'}}><div style={{width:`${m.tokens/topModel*100}%`,height:'100%',background:'var(--accent)'}}/></div>
    </div>)}
   </div></div>
   <div className="panel"><small className="muted">{L('近期请求耗时','Recent Latency')}</small><div style={{overflowX:'auto',marginTop:10}}><svg width={recent.length*18} height={72} viewBox={`0 0 ${recent.length*18} 100`} preserveAspectRatio="none" role="img" aria-label={L('近期请求耗时','Recent Latency')} style={{display:'block'}}>{recent.map((x,i)=>{const h=Math.max(4,x.totalMs/peak*100);return <rect key={x.id} x={i*18} y={100-h} width={14} height={h} rx={2} fill={x.statusCode<400?'#12a77a':'#e55e59'}><title>{x.slotId} · {x.targetModel} · {Math.round(x.totalMs)} {t.inspector.ms}</title></rect>})}</svg></div></div>
  </div>}
  <div className="feed-list">{filtered.map(x=>{const isOpen=open.has(x.id);const total=x.sanitizations.reduce((a,s)=>a+(s.count||1),0);return <div key={x.id} className="feed-row" style={{padding:0,gap:0}}>
   <button type="button" aria-expanded={isOpen} onClick={()=>toggle(x.id)} style={{display:'flex',alignItems:'center',gap:10,width:'100%',minWidth:0,padding:'10px 12px',border:0,background:'transparent',color:'inherit',textAlign:'left'}}>
    <i className="dot" style={{flex:'none',...(x.statusCode<400?{}:{background:'#e55e59',boxShadow:'none'})}}/>
    <span style={{flex:'1 1 auto',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}><strong>{x.targetModel}</strong><small> · {x.upstreamName}</small></span>
    <span className="tabular-nums" style={{flex:'none',fontSize:11,color:'var(--muted)',whiteSpace:'nowrap'}}>{new Date(x.timestamp).toLocaleTimeString(locale)} · {'usage' in x&&(x as RecordEntry).usage?compact((x as RecordEntry).usage!.totalTokenCount):t.inspector.none} · {ms(x.totalMs)}</span>
    <span className={total?'fix-pill':''} style={total?{flex:'none',whiteSpace:'nowrap'}:{flex:'none',whiteSpace:'nowrap',padding:'3px 8px',borderRadius:999,fontSize:11,fontWeight:600,color:'var(--muted)',background:'var(--soft)'}}>{total?L(`共守护 ${total} 项`,`${total} guarded`):L('直通无异常','Clean pass')}</span>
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
  {status==='persisted-errors'&&errorHistory.length>0&&clearErrorLogs&&<div style={{marginTop:10,textAlign:'right'}}><button type="button" className="text-button" onClick={()=>void clearErrorLogs().then(()=>setErrorHistory([]))}>{L('清空持久化异常日志','Clear persisted error log')}</button></div>}
  {r&&<div className="modal-backdrop" onClick={()=>setId('')}><div className="modal-card" role="dialog" aria-modal="true" aria-label={t.inspector.detail} onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{t.inspector.detail} · {r.slotId}</h3><div className="actions" style={{marginLeft:'auto'}}><button type="button" className="secondary-button" style={{padding:'5px 10px',fontSize:11.5}} onClick={()=>copyDiagnostic(r)}>{copiedDiag?<Check size={13}/>:<Copy size={13}/>} {copiedDiag?L('已复制脱敏诊断包','Diagnostic Copied'):L('复制脱敏诊断包','Copy Diagnostic')}</button><button className="icon-button" data-tooltip={t.inspector.close} aria-label={t.inspector.close} onClick={()=>setId('')}><X size={16}/></button></div></div>
   <div className="modal-body">
    {(()=>{const diag=diagnoseRecord(r,lang);if(!diag)return null;return <div className="drift-alert" style={diag.tone==='error'?{borderColor:'rgba(239,68,68,.35)',background:'rgba(239,68,68,.08)',color:'var(--text)',margin:0}:{margin:0}}><div><strong style={{display:'block',fontSize:12,marginBottom:2}}>{diag.title}</strong><small className="muted" style={{margin:0}}>{diag.advice}</small></div></div>})()}
    <p className="muted" style={{margin:0}}>{r.upstreamName} · {r.targetModel} · <span className={'protocol '+r.protocol}>{protocolLabel(t,r.protocol)}</span> · HTTP {r.statusCode}</p>
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.sanitizerReport}</h4>{r.sanitizations.length?r.sanitizations.map((a,i)=><div className="detail-item" key={i}><span className="audit">{ruleName(a.rule)}{a.count?` ×${a.count}`:''}</span><p>{a.detail}</p></div>):<p className="muted">{t.inspector.noSanitizations}</p>}</div>
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.inbound}</h4><p>{fill(t.inspector.images,{n:r.imageCount})} · {fill(t.inspector.tools,{n:r.toolCount})}</p><pre style={{margin:0,padding:12,borderRadius:6,background:'var(--soft)',fontSize:10,lineHeight:1.6,whiteSpace:'pre-wrap',wordBreak:'break-all'}}>{JSON.stringify('inboundSummary' in r&&r.inboundSummary?r.inboundSummary:{statusCode:r.statusCode,hasImages:r.hasImages,imageCount:r.imageCount,toolCount:r.toolCount},null,2)}</pre></div>
    <div><h4 style={{margin:'0 0 8px'}}>{t.inspector.failover}</h4>{r.failoverAttempts.length?r.failoverAttempts.map((a,i)=><p key={i}>{a.upstreamId} / {a.model} · {a.statusCode||'—'}<br/>{a.error}</p>):<p className="muted">{t.inspector.noFailover}</p>}{r.errorMessage&&<><h4 style={{margin:'12px 0 8px'}}>{t.inspector.error}</h4><p className="error">{r.errorMessage}</p></>}</div>
   </div>
  </div></div>}
 </div>}
