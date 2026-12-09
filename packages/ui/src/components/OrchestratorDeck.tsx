import {useEffect} from 'react';
import {useState} from 'react';
import {Brain, Plus, SlidersHorizontal, Trash2, X, Zap} from 'lucide-react';
import type {AuxiliaryRole, AuxiliaryRoleKind, Effort, Routes, Slot, SynergyProbeResult, Target, Upstream} from '../api/client';
import {useI18n} from '../i18n.js';
import {resolveAutoThinkingTiers} from '../model-defaults';
import ModelSelect, {inferDefaultModelForUpstream} from './ModelSelect';
type Probe=(slotId:string,live?:boolean)=>Promise<SynergyProbeResult>;
type ProbeRow=SynergyProbeResult['results'][number];
const kinds=['executor','vision','frontend','custom'] as const;
const efforts:Effort[]=['low','medium','high','max'];
// Mirrors the gateway's getAuxiliaryRoles(): legacy executorTarget/visionTarget hydrate into auxiliaryRoles[].
const auxOf=(s:Slot):AuxiliaryRole[]=>{
 if(s.synergy?.auxiliaryRoles)return s.synergy.auxiliaryRoles;
 const roles:AuxiliaryRole[]=[];
 if(s.synergy?.visionTarget)roles.push({id:'vision',kind:'vision',target:s.synergy.visionTarget,visionScope:s.synergy.visionScope??'any'});
 if(s.synergy?.executorTarget)roles.push({id:'executor',kind:'executor',target:s.synergy.executorTarget});
 return roles;
};
export default function OrchestratorDeck({editor,clearEditor,routes,upstreams,save,probeSynergy,onProbeSynergy}:{editor:string|null;clearEditor:()=>void;routes:Routes;upstreams:Upstream[];save:(r:Routes)=>Promise<boolean>;probeSynergy:Probe;onProbeSynergy?:Probe}) {
 const {t,lang}=useI18n();
 const [committing,setCommitting]=useState(false);
 const [draft,setDraft]=useState<Slot|null>(null);
 const [origin,setOrigin]=useState('');
 const [results,setResults]=useState<Record<string,SynergyProbeResult>>({});
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState('');
 const [testing,setTesting]=useState('');
 const L=(zh:string,en:string)=>lang==='zh'?zh:en;
 const open=(s?:Slot)=>{setOrigin(s?.slotId||'');setDraft(s?{...s,synergy:{enabled:true,auxiliaryRoles:auxOf(s).map(r=>({...r}))}}:{slotId:`orchestrator-${Date.now().toString(36)}`,displayName:t.orchestrator.namePrefix,kind:'orchestrator',maxTokens:65536,maxOutputTokens:8192,supportsImages:true,targets:[],synergy:{enabled:true,auxiliaryRoles:[]}})};
 const commit=(s:Slot)=>save({...routes,defaultSlotId:routes.defaultSlotId===origin?s.slotId:(routes.defaultSlotId||s.slotId),slots:origin?routes.slots.map(x=>x.slotId===origin?s:x):[...routes.slots,s]});
 const remove=(s:Slot)=>{const slots=routes.slots.filter(x=>x.slotId!==s.slotId);void save({...routes,slots,defaultSlotId:routes.defaultSlotId===s.slotId?(slots[0]?.slotId||''):routes.defaultSlotId});setDraft(null)};
 const runProbe=async(id:string)=>{setBusy(id);try{const res=await (onProbeSynergy??probeSynergy)(id,true);setResults(r=>({...r,[id]:res}));setErrors(e=>({...e,[id]:''}))}catch(err){setErrors(e=>({...e,[id]:String(err)}))}finally{setBusy('')}};
 const setPrimary=(s:Slot,upstreamId:string)=>{if(!upstreamId)return s;const existing=s.targets.find(x=>x.upstreamId===upstreamId);const model=existing?.model||inferDefaultModelForUpstream(upstreamId,upstreams,routes,'general');const target={upstreamId,model};return {...s,targets:[target,...s.targets.filter(x=>x.upstreamId!==upstreamId)]}};
 const setAux=(s:Slot,id:string,patch:Partial<AuxiliaryRole>)=>({...s,synergy:{enabled:true,auxiliaryRoles:auxOf(s).map(r=>r.id===id?{...r,...patch}:r)}});
 const delAux=(s:Slot,id:string)=>({...s,synergy:{enabled:true,auxiliaryRoles:auxOf(s).filter(r=>r.id!==id)}});
 const addAux=(s:Slot,kind:AuxiliaryRoleKind)=>{const uid=upstreams[0]?.id||'';const defM=uid?inferDefaultModelForUpstream(uid,upstreams,routes,kind==='vision'?'vision':'general'):'';return {...s,synergy:{enabled:true,auxiliaryRoles:[...auxOf(s),{id:`${kind}-${Date.now().toString(36)}`,kind,target:{upstreamId:uid,model:defM}}]}}};
 const upstreamOptions=(current:string)=><>{!upstreams.some(u=>u.id===current)&&<option value={current}>{current||t.routing.chooseUpstream}</option>}{upstreams.map(u=><option key={u.id} value={u.id}>{u.name}{u.enabled?'':t.routing.disabled}</option>)}</>;
 const modelInput=(_listId:string,upstreamId:string,value:string,onChange:(v:string)=>void)=><ModelSelect ariaLabel={t.routing.targetModel} upstreamId={upstreamId} upstreams={upstreams} routes={routes} value={value} onChange={onChange} placeholder={t.routing.modelPlaceholder} zh={lang==='zh'}/>;
 const nameOf=(x?:Target)=>x?(x.model||upstreams.find(u=>u.id===x.upstreamId)?.name||x.upstreamId||'—'):'—';
 const providerOf=(x?:Target)=>upstreams.find(u=>u.id===x?.upstreamId)?.name;
 const badgeOf=(k:AuxiliaryRoleKind)=>k==='executor'?t.orchestrator.roles.executor:k==='vision'?t.orchestrator.roles.vision:k==='frontend'?L('前端','Frontend'):L('自定义','Custom');
 const roleName=(r:ProbeRow)=>r.kind==='orchestrator'||!r.kind?t.orchestrator.roles.orchestrator:(t.v23.roleKinds[r.kind as AuxiliaryRoleKind]??r.label??r.roleId??r.role??'');
 const slots=routes.slots.filter(s=>s.kind==='orchestrator'||s.synergy?.enabled);
 useEffect(()=>{if(editor!==null){open(slots.find(s=>s.slotId===editor));clearEditor()}},[editor]);
 const shown=results[testing];const shownError=errors[testing];
 const testName=routes.slots.find(s=>s.slotId===testing)?.displayName;
 return <div>
  <div className="info-banner">{L('对标官方 Orchestrator，多模型协同合为单条入口（每条额外占 1 个模型位）。','Mirrors Antigravity Orchestrator: combines multiple models into one entry (occupies 1 extra model slot).')}</div>
  <div className="slot-list">{slots.map(s=>{const aux=auxOf(s);const h=Math.max(1,aux.length)*28;const mid=aux.length*14;return <div className="row-card orch-tree-card" key={s.slotId} onClick={()=>open(s)}>
   <div style={{minWidth:0}}><strong>{s.displayName}</strong><small>{t.orchestrator.roles.orchestrator} · {nameOf(s.targets[0])}</small></div>
   <div style={{display:'flex',alignItems:'center',gap:10,minWidth:0}}>
    <svg className="muted" style={{flexShrink:0}} width={32} height={h} viewBox={`0 0 32 ${h}`} fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
     {aux.length?<><path d={`M0 ${mid}H10`}/>{aux.map((r,i)=><path key={r.id} d={`M10 ${mid}C20 ${mid} 20 ${i*28+14} 32 ${i*28+14}`}/>)}</>:<path d="M0 14H32" strokeDasharray="3 3"/>}
    </svg>
    <div className="aux-stack">{aux.map(r=><div key={r.id} style={{height:28,display:'flex',alignItems:'center',gap:8,whiteSpace:'nowrap'}}><span className="mini-tag">{badgeOf(r.kind)}{r.kind==='vision'&&r.visionMode==='relay'?L('·接力','·Relay'):''}</span><span className="tabular-nums">{r.target.model||'—'}</span></div>)}
     {!aux.length&&<small className="muted">{L('暂未添加辅助位','No auxiliary roles yet')}</small>}</div>
   </div>
   <div className="icon-actions">
    <button className="icon-button" data-tooltip={L('测试各协同链路','Test every synergy chain')} aria-label={L('测试各协同链路','Test every synergy chain')} disabled={busy===s.slotId} onClick={e=>{e.stopPropagation();if(!window.confirm(L('将测试多个协同模型，可能产生多次调用费用。继续吗？','Test all models in this group? Multiple requests may incur charges.')))return;setTesting(s.slotId);void runProbe(s.slotId)}}><Zap size={14}/></button>
    <button className="icon-button" data-tooltip={L('配置协同编排','Configure orchestration')} aria-label={L('配置协同编排','Configure orchestration')} onClick={e=>{e.stopPropagation();open(s)}}><SlidersHorizontal size={14}/></button>
    <button className="icon-button danger" data-tooltip={t.orchestrator.delete} aria-label={t.orchestrator.delete} onClick={e=>{e.stopPropagation();if(window.confirm(t.orchestrator.delete+" · "+s.displayName+"?"))remove(s)}}><Trash2 size={14}/></button>
   </div>
  </div>})}<button className="dashed-slot-card" onClick={()=>open()}><Plus size={14}/> {slots.length?t.orchestrator.addMore:t.orchestrator.createFirst}</button></div>

  {draft&&<div className="modal-backdrop" onClick={()=>setDraft(null)}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{draft.displayName||t.orchestrator.newTitle}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setDraft(null)}><X size={16}/></button></div>
   <div className="modal-body">
    <div className="form-grid">
     <label>{t.routing.displayNameHint}<input value={draft.displayName} onChange={e=>setDraft({...draft,displayName:e.target.value})}/></label>
     <label>{t.routing.slotId}<input value={draft.slotId} onChange={e=>setDraft({...draft,slotId:e.target.value})}/></label>
    </div>
    <div className="target-list"><small className="muted">{L('主脑模型 (Orchestrator)','Orchestrator model')}</small><div className="target"><span className="target-number primary"><Brain size={12}/></span><select aria-label={t.orchestrator.primary} value={draft.targets[0]?.upstreamId||''} onChange={e=>setDraft(setPrimary(draft,e.target.value))}>{upstreamOptions(draft.targets[0]?.upstreamId||'')}</select>{modelInput('orchestrator-primary',draft.targets[0]?.upstreamId||'',draft.targets[0]?.model||'',v=>setDraft({...draft,targets:draft.targets.map((x,i)=>i===0?{...x,model:v}:x)}))}</div></div>
    <div className="target-list"><small className="muted">{L('协同辅助位','Auxiliary roles')}</small>
     {auxOf(draft).map(r=>{const kindName=t.v23.roleKinds[r.kind];return <div className="target" key={r.id}>
      <span className="mini-tag">{kindName}</span>
      <select aria-label={kindName} value={r.target.upstreamId} onChange={e=>{const nextUid=e.target.value;const nextModel=inferDefaultModelForUpstream(nextUid,upstreams,routes,r.kind==='vision'?'vision':'general');setDraft(setAux(draft,r.id,{target:{upstreamId:nextUid,model:nextModel}}))}}>{upstreamOptions(r.target.upstreamId)}</select>
      {modelInput(`aux-${r.id}`,r.target.upstreamId,r.target.model,v=>setDraft(setAux(draft,r.id,{target:{...r.target,model:v}})))}
      {(r.kind==='frontend'||r.kind==='custom')&&<input aria-label={L('关键词','Keywords')} placeholder={L('关键词，逗号分隔（前端可留空）','Keywords, comma separated (optional for frontend)')} value={(r.matchKeywords||[]).join(', ')} onChange={e=>{const kw=e.target.value.split(',').map(k=>k.trim()).filter(Boolean);setDraft(setAux(draft,r.id,{matchKeywords:kw.length?kw:undefined}))}}/>}
      {r.kind==='vision'&&<><select aria-label={t.orchestrator.visionScope} value={r.visionScope||'any'} onChange={e=>setDraft(setAux(draft,r.id,{visionScope:e.target.value as 'latest'|'any'}))}><option value="latest">{t.orchestrator.scopeLatest}</option><option value="any">{t.orchestrator.scopeAny}</option></select><select aria-label={L('视觉模式','Vision mode')} value={r.visionMode||'route'} onChange={e=>setDraft(setAux(draft,r.id,{visionMode:e.target.value as 'route'|'relay'}))}><option value="route">{L('直接分流','Direct route')}</option><option value="relay">{L('视觉接力（图转文回灌主脑）','Vision relay (to primary)')}</option></select></>}
      <button className="bare" title={t.modal.delete} aria-label={`${t.modal.delete} ${kindName}`} onClick={()=>setDraft(delAux(draft,r.id))}><Trash2 size={14}/></button>
     </div>})}
     <div className="picker-toolbar"><span className="muted">{L('+ 添加协同位','+ Add auxiliary role')}</span>{kinds.map(k=><button key={k} className="chip" onClick={()=>setDraft(addAux(draft,k))}>+ {t.v23.roleKinds[k]}</button>)}</div>
    </div>
    {(()=>{const primaryModel=draft.targets[0]?.model||'';const autoTiers=resolveAutoThinkingTiers(primaryModel);const modeLabel=autoTiers.mode==='levels'?L('多档预算','Multi-tier'):autoTiers.mode==='toggle'?L('轻/深两档','2-tier'):L('无思考链','None');return <div style={{display:'grid',gap:6,marginTop:8}}>
     <div className="efforts">
      <span>{t.routing.efforts}</span>
      {efforts.map(e=><button key={e} type="button" className={'chip '+(draft.effortVariants?.some(v=>v.effort===e)?'active':'')} onClick={()=>{const exists=draft.effortVariants?.some(v=>v.effort===e);const next=exists?draft.effortVariants!.filter(v=>v.effort!==e):[...(draft.effortVariants||[]),{effort:e}];setDraft({...draft,supportsThinking:next.length>0?true:draft.supportsThinking,effortVariants:next})}}>@{t.routing.effort[e]}</button>)}
      <button type="button" className="text-button" style={{fontSize:11,marginLeft:'auto'}} onClick={()=>{setDraft({...draft,supportsThinking:autoTiers.supportsThinking,effortVariants:autoTiers.efforts.map(effort=>({effort}))})}}>{L(`自动适配 (${modeLabel})`,`Auto (${modeLabel})`)}</button>
     </div>
     <small className="muted" style={{margin:0,fontSize:11}}>{L('勾选后将在 Antigravity 输入框中自动折叠为单个模型的思考等级下拉菜单（不重复显示）。','Selected tiers collapse into one single model row with Antigravity’s native thinking-level picker.')}</small>
    </div>})()}
   </div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setDraft(null)}>{t.modal.cancel}</button><button className="primary-button" disabled={committing||!draft.slotId||!draft.targets[0]?.upstreamId} onClick={async()=>{if(committing)return;setCommitting(true);try{if(await commit({...draft,kind:'orchestrator',synergy:{enabled:true,auxiliaryRoles:auxOf(draft)}}))setDraft(null)}finally{setCommitting(false)}}}>{t.modal.save}</button></div>
  </div></div>}

  {testing&&<div className="modal-backdrop" onClick={()=>setTesting('')}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{t.v23.test.title}{testName?` · ${testName}`:''}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setTesting('')}><X size={16}/></button></div>
   <div className="modal-body">{shownError?<p className="error">{shownError}</p>:!shown?<p className="muted">{t.routing.probing}</p>:
    <div className="slot-list">{shown.results.map(r=><div className="row-card" key={r.roleId??r.role}>
     <div><strong>{roleName(r)}</strong><small>{r.upstreamName||'—'} · {r.model||'—'}</small></div>
     <span className={'mini-tag tabular-nums '+(r.ok?'green':'error')} data-tooltip={r.error||undefined}>{r.ok?'✓':'✗'} {Math.round(r.latencyMs??0)}ms</span>
    </div>)}</div>}
   </div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setTesting('')}>{t.modal.close}</button></div>
  </div></div>}
 </div>;
}
