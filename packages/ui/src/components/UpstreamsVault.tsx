import {Fragment, useState} from 'react';
import {ChevronDown, ChevronRight, Download, Pencil, Plus, Search, Trash2, X, Zap} from 'lucide-react';
import type {CcSwitchCandidate, CcSwitchPreview, DiscoveredModel, FetchModelsResult, NetworkAdvice, NetworkMode, OpenCircuit, Protocol, Routes, Sanitizer, StickyKeyAlert, Upstream} from '../api/client';
import {PROVIDER_PRESETS} from '../presets';
import {lookupModelDefaults} from '../model-defaults';
import {fill, protocolLabel, useI18n} from '../i18n.js';
const defaults:Sanitizer={sanitizeSchema:true,extractInlineThinkTags:true,normalizeRoleSequence:true,adaptiveStreamOptions:true,downgradeImagesToText:false,salvageMalformedToolJson:true,autoPromptCaching:true,preserveReasoningContent:'auto'};
const protocols:Protocol[]=['openai','openai-responses','anthropic','google-native'];
const flagKeys=['sanitizeSchema','extractInlineThinkTags','normalizeRoleSequence','adaptiveStreamOptions','downgradeImagesToText','salvageMalformedToolJson','autoPromptCaching'] as const;
type FetchPayload={upstreamId?:string;protocol?:Protocol;baseUrl?:string;apiKey?:string;networkMode?:NetworkMode};

export default function UpstreamsVault({upstreams,save,routes,onSaveRoutes,fetchModels,openCircuits,keyAlerts,onResetCircuit,previewCcSwitch,applyCcSwitch}:{upstreams:Upstream[];save:(u:Upstream[])=>Promise<void>;routes:Routes;onSaveRoutes:(r:Routes)=>Promise<void>;fetchModels:(p:FetchPayload)=>Promise<FetchModelsResult>;openCircuits?:OpenCircuit[];keyAlerts?:StickyKeyAlert[];onResetCircuit?:(upstreamId:string)=>Promise<void>;previewCcSwitch?:()=>Promise<CcSwitchPreview>;applyCcSwitch?:(items:{sourceId:string;appType:string}[])=>Promise<{imported:number;skipped:number;upstreams:Upstream[]}>}) {
 const {t,lang}=useI18n();
 const [draft,setDraft]=useState<Upstream|null>(null);
 const [tab,setTab]=useState<'config'|'compat'>('config');
 const [preset,setPreset]=useState('');
 const [models,setModels]=useState<DiscoveredModel[]>([]);
 const [manual,setManual]=useState<string[]>([]);
 const [picked,setPicked]=useState<Record<string,string>>({});
 const [query,setQuery]=useState('');const [showAll,setShowAll]=useState(false);const [manualId,setManualId]=useState('');
 const [busy,setBusy]=useState(false);const [latency,setLatency]=useState<number|null>(null);const [error,setError]=useState('');const [unsupported,setUnsupported]=useState(false);const [advice,setAdvice]=useState<NetworkAdvice|null>(null);const [multiKey,setMultiKey]=useState(false);const [poolText,setPoolText]=useState('');
 const [health,setHealth]=useState<Record<string,{ok:boolean;amber?:boolean;text:string;tip:string}>>({});const [testing,setTesting]=useState('');
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const [confirmDelete,setConfirmDelete]=useState<Upstream|null>(null);
 const [ccModal,setCcModal]=useState<{loading:boolean;data?:CcSwitchPreview;selected:Set<string>;error?:string;importing?:boolean}|null>(null);
 const L=(zh:string,en:string)=>lang==='zh'?zh:en;
 const ccKey=(c:CcSwitchCandidate)=>`${c.appType}|${c.sourceId}`;
 const openCcImport=async()=>{
  if(!previewCcSwitch)return;
  setCcModal({loading:true,selected:new Set()});
  try{
   const data=await previewCcSwitch();
   const preselect=new Set(data.candidates.filter(c=>!c.alreadyExists).map(ccKey));
   setCcModal({loading:false,data,selected:preselect});
  }catch(e){setCcModal({loading:false,selected:new Set(),error:e instanceof Error?e.message:String(e)})}
 };
 const runCcImport=async()=>{
  if(!applyCcSwitch||!ccModal?.data)return;
  const items=ccModal.data.candidates.filter(c=>ccModal.selected.has(ccKey(c))).map(c=>({sourceId:c.sourceId,appType:c.appType}));
  if(!items.length)return;
  setCcModal({...ccModal,importing:true});
  try{await applyCcSwitch(items);setCcModal(null)}
  catch(e){setCcModal({...ccModal,importing:false,error:e instanceof Error?e.message:String(e)})}
 };

 const bound=(id:string)=>routes.slots.filter(s=>s.targets.some(x=>x.upstreamId===id)).length;
 const enrolled=(id:string)=>routes.slots.flatMap(s=>s.targets.filter(x=>x.upstreamId===id).map(x=>({slotId:s.slotId,name:s.displayName,id:x.model||s.slotId})));
 const short=(e:string)=>{const m=e.match(/\b[1-5]\d{2}\b/);return m?`${m[0]} / ${t.upstreams.abnormal}`:t.upstreams.abnormal};
 const quickTest=async(u:Upstream)=>{setTesting(u.id);try{const r=await fetchModels({upstreamId:u.id});setHealth(h=>({...h,[u.id]:r.unsupportedListing?{ok:false,amber:true,text:t.upstreams.abnormal,tip:t.upstreams.unsupportedListing}:{ok:r.ok,text:r.ok?`${Math.round(r.latencyMs)}ms`:short(r.error||''),tip:r.error||''}}))}catch(e){const msg=e instanceof Error?e.message:String(e);setHealth(h=>({...h,[u.id]:{ok:false,text:short(msg),tip:msg}}))}finally{setTesting('')}};
 const open=(u?:Upstream)=>{
  // Bound slots stay visible (and checked) from the start, so fetching never hides what is already routed here.
  const initial:Record<string,string>={};
  if(u)for(const s of routes.slots)for(const x of s.targets)if(x.upstreamId===u.id)initial[x.model||s.slotId]=s.displayName;
  setDraft(u?{...u}:{id:`upstream-${Date.now()}`,name:'',protocol:'openai',baseUrl:'',apiKey:'',apiKeyMasked:'',hasApiKey:false,enabled:true,sanitizer:{...defaults}});
  setPicked(initial);setModels([]);setManual(Object.keys(initial));setPreset('');setQuery('');setShowAll(false);setManualId('');setLatency(null);setError('');setUnsupported(false);setAdvice(null);setMultiKey((u?.apiKeyCount??0)>1);setPoolText('');setTab('config');
 };
 const applyPreset=(id:string)=>{const p=PROVIDER_PRESETS.find(x=>x.id===id);setPreset(id);if(p&&draft)setDraft({...draft,name:lang==='zh'?p.nameZh:p.nameEn,protocol:p.protocol,baseUrl:p.baseUrl})};
 const run=async(overrideMode?:NetworkMode)=>{if(!draft)return;setBusy(true);setError('');setUnsupported(false);try{
  const mode=overrideMode??draft.networkMode;
  const stored=upstreams.some(u=>u.id===draft.id)&&!draft.apiKey&&!overrideMode;
  const r=await fetchModels(stored?{upstreamId:draft.id}:{protocol:draft.protocol,baseUrl:draft.baseUrl,apiKey:draft.apiKey||'',networkMode:mode});
  setAdvice(r.networkAdvice??null);
  if(r.ok){setModels(r.models);setLatency(r.latencyMs)}else if(r.unsupportedListing)setUnsupported(true);else setError(fill(t.upstreams.fetchFailed,{e:r.error||''}));
 }catch(e){setError(fill(t.upstreams.fetchFailed,{e:e instanceof Error?e.message:String(e)}))}finally{setBusy(false)}};
 // Checking a model binds it to this upstream; unchecking unbinds it and removes empty non-orchestrator slots.
 const commit=()=>{if(!draft)return;
  void save(upstreams.some(u=>u.id===draft.id)?upstreams.map(u=>u.id===draft.id?draft:u):[...upstreams,draft]);
  const pickedIds=new Set(Object.keys(picked));
  let slots=routes.slots.flatMap(s=>{
   const isOrch=s.kind==='orchestrator'||!!s.synergy?.enabled;
   if(isOrch)return [s];
   const hadThis=s.targets.some(x=>x.upstreamId===draft.id);
   if(!hadThis)return [s];
   const nextTargets=s.targets.filter(x=>x.upstreamId!==draft.id||pickedIds.has(x.model||s.slotId));
   if(!nextTargets.length)return [];
   return [{...s,targets:nextTargets}];
  });
  for(const id of pickedIds){
   const at=slots.findIndex(s=>s.slotId===id||s.targets.some(x=>x.upstreamId===draft.id&&(x.model||s.slotId)===id));
   if(at<0){
    const d=lookupModelDefaults(id);
    slots.push({slotId:id,displayName:picked[id]||id,maxTokens:d.maxTokens,maxOutputTokens:d.maxOutputTokens,supportsImages:false,targets:[{upstreamId:draft.id,model:id}]});
   }else{
    const s=slots[at]!;
    slots[at]={...s,...(picked[id]?{displayName:picked[id]}:{}),targets:s.targets.some(x=>x.upstreamId===draft.id&&(x.model||s.slotId)===id)?s.targets:[...s.targets,{upstreamId:draft.id,model:id}]};
   }
  }
  const nextDefault=slots.some(s=>s.slotId===routes.defaultSlotId)?routes.defaultSlotId:(slots[0]?.slotId||'');
  if(JSON.stringify(slots)!==JSON.stringify(routes.slots)||nextDefault!==routes.defaultSlotId){
   void onSaveRoutes({...routes,defaultSlotId:nextDefault,slots});
  }
  setDraft(null);
 };
 const removeUpstream=(u:Upstream)=>{
  void save(upstreams.filter(x=>x.id!==u.id));
  const slots=routes.slots.flatMap(s=>{
   const isOrch=s.kind==='orchestrator'||!!s.synergy?.enabled;
   const nextTargets=s.targets.filter(x=>x.upstreamId!==u.id);
   if(!isOrch&&!nextTargets.length&&s.targets.some(x=>x.upstreamId===u.id))return [];
   const nextSynergy=s.synergy?{...s.synergy,auxiliaryRoles:s.synergy.auxiliaryRoles?.filter(r=>r.target.upstreamId!==u.id)}:undefined;
   return [{...s,targets:nextTargets,...(nextSynergy?{synergy:nextSynergy}:{})}];
  });
  const nextDefault=slots.some(s=>s.slotId===routes.defaultSlotId)?routes.defaultSlotId:(slots[0]?.slotId||'');
  if(JSON.stringify(slots)!==JSON.stringify(routes.slots)||nextDefault!==routes.defaultSlotId){
   void onSaveRoutes({...routes,defaultSlotId:nextDefault,slots});
  }
  setConfirmDelete(null);
 };
 const toggle=(id:string)=>setPicked(p=>{const next={...p};if(id in next)delete next[id];else next[id]='';return next});
 const addManual=()=>{const id=manualId.trim();if(!id)return;setManual([...manual,id]);setPicked({...picked,[id]:''});setManualId('')};
 const all=[...models,...manual.filter(id=>!models.some(m=>m.id===id)).map(id=>({id,displayName:id,category:'manual',isNoise:false}))];
 const noise=all.filter(m=>m.isNoise).length;
 const visible=all.filter(m=>(showAll||!m.isNoise)&&(!query.trim()||m.id.toLowerCase().includes(query.trim().toLowerCase())));

 return <div>
  <div className="view-heading"><h2>{t.shell.nav.upstreams}</h2><div className="actions">{previewCcSwitch&&<button className="secondary-button" onClick={()=>void openCcImport()}><Download size={14}/> {L('从 CC Switch 导入','Import from CC Switch')}</button>}<button className="primary-button" onClick={()=>open()}><Plus size={14}/> {t.upstreams.addProvider}</button></div></div>
  <div className="slot-list">{upstreams.map(u=><Fragment key={u.id}>
   <div className="row-card" tabIndex={0} aria-expanded={!!expanded[u.id]} onClick={()=>setExpanded(e=>({...e,[u.id]:!e[u.id]}))} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setExpanded(x=>({...x,[u.id]:!x[u.id]}))}}}>
    <div><strong>{u.name}</strong><small>{u.baseUrl||'—'}</small></div>
    <span className={'protocol '+u.protocol}>{protocolLabel(t,u.protocol)}</span>
    {(u.apiKeyCount??0)>1&&<span className="mini-tag tabular-nums">{u.apiKeyCount} Keys</span>}
    <span className="count tabular-nums">{fill(t.upstreams.boundModels,{n:bound(u.id)})}</span>
    {expanded[u.id]?<ChevronDown size={14}/>:<ChevronRight size={14}/>}
    <span className="icon-actions" onClick={e=>e.stopPropagation()}>
     {(()=>{const alerts=keyAlerts?.filter(a=>a.upstreamId===u.id)??[];if(!alerts.length)return null;const first=alerts[0]!;const msg=first.status==='exhausted'?L(`Key #${first.keyIndex+1} 额度耗尽 (${first.statusCode})`,`Key #${first.keyIndex+1} exhausted (${first.statusCode})`):L(`Key #${first.keyIndex+1} 失效 (${first.statusCode})`,`Key #${first.keyIndex+1} invalid (${first.statusCode})`);return <button type="button" className="mini-tag error tabular-nums" style={{border:0,cursor:'pointer'}} data-tooltip={L('持久化告警：请编辑替换失效密钥，或点击清除标记','Persistent alert: edit to replace key, or click to clear')} onClick={()=>open(u)}>{msg}{alerts.length>1?` +${alerts.length-1}`:''}</button>})()}
     {(()=>{const cb=openCircuits?.find(c=>c.upstreamId===u.id);if(!cb)return null;const sec=Math.max(1,Math.ceil(cb.remainingCooldownMs/1000));return <button type="button" className="mini-tag amber tabular-nums" style={{border:0,cursor:'pointer'}} data-tooltip={L('点击立即复位熔断冷却','Click to reset circuit breaker immediately')} onClick={()=>void onResetCircuit?.(u.id)}>{cb.state==='open'?L(`熔断 ${sec}s · 复位`,`Open ${sec}s · Reset`):L('半开试探 · 复位','Half-open · Reset')}</button>})()}
     {health[u.id]&&<span className={'mini-tag tabular-nums '+(health[u.id]!.amber?'amber':health[u.id]!.ok?'green':'error')} data-tooltip={health[u.id]!.tip||undefined}>{health[u.id]!.text}</span>}
     <button className="icon-button" data-tooltip={L('测试连接与延迟','Test connection & latency')} aria-label={L('测试连接与延迟','Test connection & latency')} disabled={testing===u.id} onClick={()=>void quickTest(u)}><Zap size={14}/></button>
     <button className="icon-button" data-tooltip={L('编辑供应商与模型','Edit provider & models')} aria-label={L('编辑供应商与模型','Edit provider & models')} onClick={()=>open(u)}><Pencil size={14}/></button>
     <button className="icon-button danger" data-tooltip={t.upstreams.deleteUpstream} aria-label={t.upstreams.deleteUpstream} onClick={()=>setConfirmDelete(u)}><Trash2 size={14}/></button>
    </span>
   </div>
   {expanded[u.id]&&<div className="provider-expanded-models">{enrolled(u.id).length?enrolled(u.id).map(m=><div key={m.slotId}><strong>{m.name}</strong><small>{m.id}</small></div>):<small className="muted">{L('暂未入库模型，点击编辑添加','No models enrolled yet — click Edit to add')}</small>}</div>}
  </Fragment>)}{!upstreams.length&&<div className="empty panel">{t.upstreams.empty}</div>}</div>
  {draft&&<div className="modal-backdrop" onClick={()=>setDraft(null)}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{draft.name||t.upstreams.addProvider}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setDraft(null)}><X size={16}/></button></div>
   <div className="modal-tabs" role="tablist">{(['config','compat'] as const).map(k=><button key={k} role="tab" aria-selected={tab===k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{t.upstreams.tabs[k]}</button>)}</div>
   <div className="modal-body">{tab==='config'?<>
    <div className="form-grid">
     <label className="full">{t.upstreams.presetLabel}<select value={preset} onChange={e=>applyPreset(e.target.value)}><option value="">{t.upstreams.presetDesc}</option>{PROVIDER_PRESETS.map(p=><option key={p.id} value={p.id}>{lang==='zh'?p.nameZh:p.nameEn} · {p.tagZh}</option>)}</select></label>
     <label>{t.upstreams.name}<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
     <label>{t.upstreams.protocol}<select value={draft.protocol} onChange={e=>setDraft({...draft,protocol:e.target.value as Protocol})}>{protocols.map(p=><option key={p} value={p}>{protocolLabel(t,p)}</option>)}</select></label>
     <label className="full">{t.upstreams.baseUrl}<input value={draft.baseUrl} onChange={e=>setDraft({...draft,baseUrl:e.target.value})}/></label>
     <label className="full"><div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}><span>{t.upstreams.apiKey}{(draft.apiKeyCount??0)>1?` (${draft.apiKeyCount} Keys)`:''}</span><button type="button" className="text-button" onClick={()=>setMultiKey(m=>!m)}>{multiKey?L('切回单 Key 输入','Single key mode'):L('+ 多 Key 池（429 自动轮转）','+ Multi-Key Pool (429 rotation)')}</button></div>{multiKey?<textarea rows={3} placeholder={L('每行粘贴一把同供应商 API Key（留空保留现有密钥池）','One API key per line (leave blank to keep existing pool)')} value={poolText} onChange={e=>{const val=e.target.value;setPoolText(val);const list=val.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);setDraft({...draft,apiKeys:list.length?list:undefined,apiKey:list[0]})}} style={{color:'var(--text)',background:'var(--input)',border:'1px solid transparent',borderRadius:7,padding:'8px 10px',fontFamily:'ui-monospace,monospace',fontSize:11,resize:'vertical'}}/>:<input type="password" autoComplete="new-password" value={draft.apiKey||''} placeholder={draft.hasApiKey?draft.apiKeyMasked:t.upstreams.apiKeyPlaceholder} onChange={e=>setDraft({...draft,apiKey:e.target.value||undefined,apiKeys:undefined})}/>}<small>{t.upstreams.apiKeyHint}</small></label>
    </div>
    <label className="switch-line"><span><strong>{t.upstreams.enable}</strong><small>{t.upstreams.enableDesc}</small></span><button type="button" role="switch" aria-checked={draft.enabled} aria-label={t.upstreams.enable} className={'pill-switch '+(draft.enabled?'on':'')} onClick={()=>setDraft({...draft,enabled:!draft.enabled})}/></label>
    <div className="picker-toolbar"><button className="secondary-button" disabled={busy} onClick={()=>void run()}><Zap size={14}/> {busy?t.upstreams.fetching:t.upstreams.testAndFetch}</button>{latency!==null&&<span className="mini-tag green tabular-nums">{Math.round(latency)} {t.inspector.ms}</span>}{error&&<span className="error">{error}</span>}</div>{unsupported&&<div className="warning">{t.upstreams.unsupportedListing}</div>}
    {advice&&advice.recommended!==(draft.networkMode||'auto')&&<div className="drift-alert" style={{margin:'4px 0 0'}}><span>{advice.reason==='direct_faster'?L(`检测到直连更快（直连 ${advice.directMs}ms vs 代理 ${advice.proxyMs}ms），建议切换为直连模式`,`Direct is faster (${advice.directMs}ms vs proxy ${advice.proxyMs}ms). Switch to Direct?`):advice.reason==='proxy_unreachable'?L(`检测到系统代理不可达但直连通畅（${advice.directMs}ms），建议切换直连`,`System proxy failed while Direct succeeded (${advice.directMs}ms). Switch to Direct?`):advice.reason==='direct_unreachable'?L(`检测到直连不可达，本机系统代理可用（${advice.proxyMs}ms），建议走系统代理`,`Direct unreachable; local system proxy works (${advice.proxyMs}ms). Use System Proxy?`):L(`检测到本机系统代理更快（${advice.proxyMs}ms vs 直连 ${advice.directMs}ms）`,`System proxy is faster (${advice.proxyMs}ms vs direct ${advice.directMs}ms).`)}</span><button type="button" className="secondary-button" style={{padding:'5px 10px'}} onClick={()=>{setDraft({...draft,networkMode:advice.recommended});setAdvice(null);void run(advice.recommended)}}>{advice.recommended==='direct'?L('一键切换直连','Use Direct'):L('一键走系统代理','Use System Proxy')}</button></div>}
    {!!all.length&&<>
     <div className="picker-toolbar"><Search size={14}/><input placeholder={t.upstreams.modelSearch} value={query} onChange={e=>setQuery(e.target.value)}/><span className="count tabular-nums">{fill(t.upstreams.selectedModels,{n:Object.keys(picked).length})}</span></div>
     {noise>0&&<button className="text-button" onClick={()=>setShowAll(!showAll)}>{fill(t.upstreams.noiseHidden,{n:noise})} · {showAll?t.upstreams.hideNoise:t.upstreams.showAll}</button>}
     <div className="model-picker-list">{visible.map(m=><label key={m.id}><input type="checkbox" checked={m.id in picked} onChange={()=>toggle(m.id)}/><span title={m.id}>{m.id}</span>{m.id in picked&&<input type="text" placeholder={t.upstreams.modelDisplayName} value={picked[m.id]||''} onChange={e=>setPicked({...picked,[m.id]:e.target.value})}/>}</label>)}{!visible.length&&<div className="empty compact">{t.upstreams.noModels}</div>}</div>
    </>}
    <div className="picker-toolbar"><input placeholder={t.upstreams.customModel} value={manualId} onChange={e=>setManualId(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addManual()}}}/><button className="secondary-button" disabled={!manualId.trim()} onClick={addManual}>{t.modal.add}</button></div>
    <small className="muted">{t.upstreams.manualModelHint}</small>
   </>:<>
    <p className="muted">{t.upstreams.compatNote}</p>
    {flagKeys.map(key=>{const [title,desc]=t.upstreams.flags[key];const checked=draft.sanitizer[key]??(key==='autoPromptCaching');return <label className="switch-line" key={key}><span><strong>{title}</strong><small>{desc}</small></span><button type="button" role="switch" aria-checked={checked} aria-label={title} className={'pill-switch '+(checked?'on':'')} onClick={()=>setDraft({...draft,sanitizer:{...draft.sanitizer,[key]:!checked}})}/></label>})}
    <div className="form-grid"><label>{t.upstreams.reasoning}<select value={draft.sanitizer.preserveReasoningContent} onChange={e=>setDraft({...draft,sanitizer:{...draft.sanitizer,preserveReasoningContent:e.target.value as Sanitizer['preserveReasoningContent']}})}><option value="auto">{t.upstreams.reasoningAuto}</option><option value="always">{t.upstreams.reasoningAlways}</option><option value="strip">{t.upstreams.reasoningStrip}</option></select></label>
     <label>{t.upstreams.maxOutputCap}<input type="number" min="1" placeholder={t.upstreams.unlimited} value={draft.sanitizer.maxOutputTokensCap||''} onChange={e=>setDraft({...draft,sanitizer:{...draft.sanitizer,maxOutputTokensCap:e.target.value?+e.target.value:undefined}})}/></label>
     <label>{L('保留近期图片数（0 不限）','Max recent images (0 = all)')}<input type="number" min="0" placeholder="4" value={draft.sanitizer.maxHistoryImages??4} onChange={e=>setDraft({...draft,sanitizer:{...draft.sanitizer,maxHistoryImages:e.target.value===''?undefined:Math.max(0,+e.target.value)}})}/></label>
     <label>{L('出站网络模式','Outbound network mode')}<select value={draft.networkMode||'auto'} onChange={e=>setDraft({...draft,networkMode:e.target.value as NetworkMode})}><option value="auto">{L('自动（默认）','Auto (default)')}</option><option value="direct">{L('直连（绕过代理）','Direct (bypass proxy)')}</option><option value="system-proxy">{L('本机系统代理','OS system proxy')}</option></select></label></div>
   </>}</div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setDraft(null)}>{t.modal.cancel}</button><button className="primary-button" onClick={commit}>{t.modal.save}</button></div>
  </div></div>}
  {confirmDelete&&<div className="modal-backdrop" onClick={()=>setConfirmDelete(null)}><div className="modal-card" role="dialog" aria-modal="true" style={{maxWidth:420}} onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{t.upstreams.deleteUpstream}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setConfirmDelete(null)}><X size={16}/></button></div>
   <div className="modal-body">
    <p style={{margin:0,color:'var(--text)'}}>{L(`确认删除供应商「${confirmDelete.name}」？`,`Delete provider "${confirmDelete.name}"?`)}</p>
    <p className="muted" style={{margin:0}}>{bound(confirmDelete.id)>0
     ?L(`该供应商当前绑定了 ${bound(confirmDelete.id)} 个模型槽位，删除后将自动解绑并清理无可用目标的空槽位。`,`This provider is bound to ${bound(confirmDelete.id)} model slot(s). Deleting it will unbind them and clean up empty slots.`)
     :L('该供应商尚未绑定模型槽位，删除后不会影响现有路由。','No model slots are bound to this provider.')}</p>
   </div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setConfirmDelete(null)}>{t.modal.cancel}</button><button className="primary-button" style={{background:'#dc2626',borderColor:'#dc2626'}} onClick={()=>removeUpstream(confirmDelete)}>{t.modal.delete}</button></div>
  </div></div>}
  {ccModal&&<div className="modal-backdrop" onClick={()=>setCcModal(null)}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{L('从本机 CC Switch 导入供应商（严格只读）','Import from local CC Switch (read-only)')}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setCcModal(null)}><X size={16}/></button></div>
   <div className="modal-body">
    {ccModal.loading?<p className="muted">{L('正在只读扫描 ~/.cc-switch/cc-switch.db…','Scanning ~/.cc-switch/cc-switch.db read-only…')}</p>
     :ccModal.error?<p className="error">{ccModal.error}</p>
     :!ccModal.data?.dbExists?<p className="muted">{L('未检测到本机 CC Switch 数据库。','No local CC Switch database found.')}</p>
     :!ccModal.data.candidates.length?<p className="muted">{L('未找到可导入的外部供应商（已自动跳过本地回环代理）。','No importable external providers found.')}</p>
     :<>
      <p className="muted" style={{margin:0}}>{L('仅只读读取，绝不修改原 CC Switch 配置；密钥将在本机 0600 保险库中安全落盘。','Read-only scan; your CC Switch config is never modified. Keys are stored locally with 0600 permissions.')}</p>
      <div className="model-picker-list">{ccModal.data.candidates.map(c=>{const k=ccKey(c);return <label key={k} style={{opacity:c.alreadyExists?.65:1}}>
       <input type="checkbox" disabled={c.alreadyExists} checked={ccModal.selected.has(k)} onChange={()=>{const next=new Set(ccModal.selected);if(next.has(k))next.delete(k);else next.add(k);setCcModal({...ccModal,selected:next})}}/>
       <span className="mini-tag">{c.appType}</span>
       <span className={'protocol '+c.protocol}>{protocolLabel(t,c.protocol)}</span>
       <strong style={{fontSize:12,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.name}</strong>
       <code>{c.alreadyExists?L('已存在','Exists'):(c.apiKeyMasked||L('无密钥','No key'))}</code>
      </label>})}</div>
     </>}
   </div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setCcModal(null)}>{t.modal.cancel}</button><button className="primary-button" disabled={ccModal.loading||ccModal.importing||!ccModal.selected.size} onClick={()=>void runCcImport()}>{ccModal.importing?L('导入中…','Importing…'):L(`导入已选 (${ccModal.selected.size})`,`Import Selected (${ccModal.selected.size})`)}</button></div>
  </div></div>}
 </div>;
}
