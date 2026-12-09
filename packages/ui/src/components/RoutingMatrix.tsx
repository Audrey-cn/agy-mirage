import {useState} from 'react';
import {ArrowDown, ArrowUp, Brain, GripVertical, Image, Layers, Plus, Shield, SlidersHorizontal, Trash2, X, Zap} from 'lucide-react';
import {IconSparkTip} from './MirageIcons';
import ModelSelect, {inferDefaultModelForUpstream} from './ModelSelect';
import type {Effort, ModelCapabilityRecord, ProbeResult, Routes, Slot, Takeover, Upstream} from '../api/client';
import {fill, useI18n} from '../i18n.js';
import {lookupModelDefaults, resolveAutoThinkingTiers} from '../model-defaults';
import {PROVIDER_PRESETS} from '../presets';
const efforts:Effort[]=['low','medium','high','max'];
const MIN_POSITIONS=5;
const MANUAL='__manual__';
// Not in the shared dict yet, so kept local until i18n.ts grows these keys.
const LABELS={
 zh:{subtitle:'添加到槽位的模型，将直接显示在 Antigravity Desktop 的模型列表中。',basic:'基础配置',provider:'服务提供商',test:'测试',manual:'手动输入',caps:{vision:'视觉支持',tools:'工具调用',thinking:'思考链'}},
 en:{subtitle:'Models added to a slot show up directly in the Antigravity Desktop model list.',basic:'Basic config',provider:'Provider',test:'Test',manual:'Manual input',caps:{vision:'Vision',tools:'Tool calls',thinking:'Thinking chain'}}
};
// takeover* props are unused here (App.tsx owns that UI now) but stay optional so the current App call still type-checks.
export interface Props {
 routes:Routes;upstreams:Upstream[];save:(r:Routes)=>Promise<void>;
 capabilities?:ModelCapabilityRecord[];
 onSaveCapabilityOverride?:(payload:{upstreamId:string;model:string;supportsImages?:boolean;supportsThinking?:boolean})=>Promise<void>;
 probe?:(id:string)=>Promise<string>;
 onProbe?:(slotId:string,live:boolean)=>Promise<ProbeResult>;
 onNavigate?:(page:'capabilities'|'orchestrator')=>void;
 takeover?:Takeover|null;takeoverPreview?:{before:unknown;after:unknown}|null;
 onApplyTakeover?:()=>void;onRestoreTakeover?:(source:string)=>void;onLoadTakeoverPreview?:()=>void;
}
export default function RoutingMatrix({routes,upstreams,capabilities=[],onSaveCapabilityOverride,save,probe,onProbe,onNavigate}:Props) {
 const {t,lang}=useI18n();
 const L=LABELS[lang];
 const [nudgeDismissed,setNudgeDismissed]=useState(()=>localStorage.getItem('mirage-slot-nudge-dismissed')==='1');
 const [draft,setDraft]=useState<Slot|null>(null);
 const [draftKind,setDraftKind]=useState<'single'|'orchestrator'>('single');
 const [origin,setOrigin]=useState('');
 const [originModel,setOriginModel]=useState('');
 const [tab,setTab]=useState<'basic'|'caps'>('basic');
 const [manual,setManual]=useState(false);
 const [capsTouched,setCapsTouched]=useState(false);
 const [dragId,setDragId]=useState<string|null>(null);
 const [dragOverId,setDragOverId]=useState<string|null>(null);
 const [test,setTest]=useState<{slotId:string;loading?:boolean;result?:ProbeResult;error?:string}|null>(null);
 const findCap=(upstreamId:string,modelId:string)=>{const clean=modelId.replace(/\[\d+[kKmM]\]$/,'').trim();return capabilities.find(c=>c.upstreamId===upstreamId&&c.model===clean)};
 const open=(s?:Slot)=>{setOrigin(s?.slotId||'');setOriginModel(s?.targets[0]?.model||'');setManual(false);setCapsTouched(false);setDraftKind('single');setDraft(s?{...s}:{slotId:'',displayName:'',maxTokens:65536,maxOutputTokens:8192,supportsImages:false,targets:[]});setTab('basic')};
 const reorderSlots=(fromId:string,toId:string)=>{if(!fromId||!toId||fromId===toId)return;const list=[...routes.slots];const fromIdx=list.findIndex(x=>x.slotId===fromId);const toIdx=list.findIndex(x=>x.slotId===toId);if(fromIdx<0||toIdx<0)return;const [moved]=list.splice(fromIdx,1);list.splice(toIdx,0,moved!);void save({...routes,slots:list})};
 const uniqueId=(model:string)=>{const base=model.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||`model-${Date.now()}`;const taken=new Set(routes.slots.filter(s=>s.slotId!==origin).map(s=>s.slotId));let id=base,n=2;while(taken.has(id))id=`${base}-${n++}`;return id};
 const commit=(s:Slot)=>{const model=s.targets[0]?.model||'';const upstreamId=s.targets[0]?.upstreamId||'';const slotId=origin&&originModel===model?origin:uniqueId(model);const slot={...s,slotId};if(capsTouched&&upstreamId&&model&&onSaveCapabilityOverride){void onSaveCapabilityOverride({upstreamId,model,supportsImages:s.supportsImages,supportsThinking:Boolean(s.supportsThinking)})}return save({...routes,defaultSlotId:routes.defaultSlotId===origin?slotId:(routes.defaultSlotId||slotId),slots:origin?routes.slots.map(x=>x.slotId===origin?slot:x):[...routes.slots,slot]})};
 const remove=(s:Slot)=>{const slots=routes.slots.filter(x=>x.slotId!==s.slotId);void save({...routes,slots,defaultSlotId:routes.defaultSlotId===s.slotId?(slots[0]?.slotId||''):routes.defaultSlotId});setDraft(null)};
 const runTest=async(s:Slot)=>{setTest({slotId:s.slotId,loading:true});try{setTest({slotId:s.slotId,result:onProbe?await onProbe(s.slotId,true):{ok:true,totalMs:0,attempts:[],replyPreview:probe?await probe(s.slotId):''}})}catch(e){setTest({slotId:s.slotId,error:String(e)})}};
 const setPrimary=(s:Slot,upstreamId:string)=>{if(!upstreamId)return s;const existing=s.targets.find(x=>x.upstreamId===upstreamId);const inferred=existing?.model||inferDefaultModelForUpstream(upstreamId,upstreams,routes,'general',capabilities);const target={upstreamId,model:inferred};const rest=s.targets.filter(x=>x.upstreamId!==upstreamId);if(!inferred)return {...s,targets:[target,...rest]};const d=lookupModelDefaults(inferred);const cap=findCap(upstreamId,inferred);const autoTiers=resolveAutoThinkingTiers(inferred,cap);return {...s,displayName:s.displayName||inferred,maxTokens:d.maxTokens,maxOutputTokens:d.maxOutputTokens,supportsImages:cap?cap.supportsImages:d.supportsImages,supportsThinking:autoTiers.supportsThinking,effortVariants:autoTiers.efforts.map(effort=>({effort})),targets:[target,...rest]}};
 const setModel=(model:string)=>{const d=lookupModelDefaults(model);const upstreamId=draft!.targets[0]?.upstreamId||'';const cap=findCap(upstreamId,model);const autoTiers=resolveAutoThinkingTiers(model,cap);setDraft({...draft!,displayName:model,maxTokens:d.maxTokens,maxOutputTokens:d.maxOutputTokens,supportsImages:cap?cap.supportsImages:d.supportsImages,supportsThinking:autoTiers.supportsThinking,effortVariants:autoTiers.efforts.map(effort=>({effort})),targets:[{upstreamId,model},...draft!.targets.slice(1)]})};
 const move=(s:Slot,i:number,d:number)=>{const a=[...s.targets];[a[i],a[i+d]]=[a[i+d]!,a[i]!];return {...s,targets:a}};
 const upstreamOptions=(current:string)=><>{!upstreams.some(u=>u.id===current)&&<option value={current}>{current||t.routing.chooseUpstream}</option>}{upstreams.map(u=><option key={u.id} value={u.id}>{u.name}{u.enabled?'':t.routing.disabled}</option>)}</>;
 // Enrolled models under this provider come first, followed by defaultModel, routed models, and preset suggestions.
 const knownModels=(upstreamId:string)=>{const u=upstreams.find(x=>x.id===upstreamId);const preset=PROVIDER_PRESETS.find(p=>p.baseUrl&&u?.baseUrl.startsWith(p.baseUrl));return [...new Set([...(u?.enabledModels||[]),u?.defaultModel,...routes.slots.flatMap(s=>s.targets.filter(x=>x.upstreamId===upstreamId).map(x=>x.model)),...(preset?.suggestedModels||[])].filter((m):m is string=>!!m))]};
 // Unified ordered list matching Antigravity Desktop 1:1 (includes both single-model slots & orchestrator groups).
 const slots=routes.slots;
 const isOrchestrator=(s:Slot)=>s.kind==='orchestrator'||Boolean(s.synergy?.enabled);
 const model=draft?.targets[0]?.model||'';
 const known=knownModels(draft?.targets[0]?.upstreamId||'');
 const isManual=manual||!known.includes(model);
 const matched=lookupModelDefaults(model).matched;
 const r=test?.result;
 return <div>
  <p className="muted">{lang==='zh'?'以下顺序与 Antigravity Desktop 模型列表 1:1 完全一致，按住左侧手柄可自由拖拽排序（含单模型槽位与协同编排组）。':'Order below matches Antigravity Desktop 1:1. Drag the handle to reorder single-model slots and orchestrator groups.'}</p>
  <div className="slot-list">{slots.map((s,i)=>{const primary=upstreams.find(u=>u.id===s.targets[0]?.upstreamId);const orch=isOrchestrator(s);return <div className={'row-card'+(dragId===s.slotId?' is-dragging':'')+(dragOverId===s.slotId?' is-drag-over':'')} key={s.slotId} draggable onDragStart={e=>{setDragId(s.slotId);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',s.slotId)}} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='move';if(dragOverId!==s.slotId)setDragOverId(s.slotId)}} onDragLeave={()=>{if(dragOverId===s.slotId)setDragOverId(null)}} onDrop={e=>{e.preventDefault();const from=e.dataTransfer.getData('text/plain')||dragId;if(from)reorderSlots(from,s.slotId);setDragId(null);setDragOverId(null)}} onDragEnd={()=>{setDragId(null);setDragOverId(null)}}>
   <span className="slot-drag-handle" data-tooltip={lang==='zh'?'拖拽调整顺序（与反重力列表实时同步）':'Drag to reorder (syncs live with Antigravity)'}><GripVertical size={14}/></span>
   <span className="slot-index-badge tabular-nums">{String(i+1).padStart(2,'0')}</span>
   <div style={{flex:1,minWidth:0}}>
    <div style={{display:'flex',alignItems:'center',gap:6,minWidth:0}}>
     <strong style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.displayName}</strong>
     {orch&&<span className="mini-tag" style={{background:'color-mix(in srgb,var(--accent) 12%,transparent)',color:'var(--accent)',flex:'none'}}>{lang==='zh'?'协同编排组':'Orchestrator Group'}</span>}
    </div>
    <small>{s.targets[0]?.model||s.slotId} · {primary?primary.name:t.routing.noUpstream}</small>
   </div>
   <div className="cap-badges">
    {s.supportsImages&&<span className="icon-badge on" data-tooltip={t.routing.imagesOn}><Image size={12}/></span>}
    {s.supportsThinking&&<span className="icon-badge on" data-tooltip={fill(t.routing.effortCount,{n:s.effortVariants?.length||0})}><Brain size={12}/></span>}
    {s.targets.length>1&&<span className="icon-badge on" data-tooltip={fill(t.routing.failoverCount,{n:s.targets.length-1})}><Shield size={12}/></span>}
   </div>
   <div className="icon-actions">
    <button className="icon-button" disabled={test?.loading} data-tooltip={lang==='zh'?'测试连通与能力':'Test capabilities'} aria-label={lang==='zh'?'测试连通与能力':'Test capabilities'} onClick={()=>void runTest(s)}><Zap size={14}/></button>
    <button className="icon-button" data-tooltip={orch?(lang==='zh'?'前往协同编排组编辑':'Edit in Orchestrator Groups'):(lang==='zh'?'配置槽位':'Configure slot')} aria-label={lang==='zh'?'配置槽位':'Configure slot'} onClick={()=>orch&&onNavigate?onNavigate('orchestrator'):open(s)}><SlidersHorizontal size={14}/></button>
    <button className="icon-button danger" data-tooltip={lang==='zh'?'删除槽位':'Delete slot'} aria-label={lang==='zh'?'删除槽位':'Delete slot'} onClick={()=>remove(s)}><Trash2 size={14}/></button>
   </div>
  </div>})}{Array.from({length:Math.max(1,MIN_POSITIONS-slots.length)},(_,i)=><button key={i} className="dashed-slot-card" onClick={()=>open()}><Plus size={14}/> {fill(t.routing.emptySlot,{n:slots.length+i+1})}</button>)}</div>
  {!nudgeDismissed&&onNavigate&&slots.length>0&&<div className="slot-nudge">
   <span style={{display:'inline-flex',alignItems:'center',gap:7}}><IconSparkTip size={15} style={{color:'var(--accent)',flex:'none'}}/><span>{lang==='zh'?'想让纯文本主力模型也能联网搜索、视觉看图或自动防空转？':'Want Web Search, vision relay, or runaway-thinking guard on text models?'}</span></span>
   <div style={{display:'flex',alignItems:'center',gap:8}}>
    <button type="button" className="text-button" onClick={()=>onNavigate('capabilities')}>{lang==='zh'?'前往能力补齐 →':'Capabilities →'}</button>
    <button type="button" className="text-button" onClick={()=>onNavigate('orchestrator')}>{lang==='zh'?'协同编排 →':'Orchestrator →'}</button>
    <button type="button" className="icon-button" aria-label={t.modal.close} onClick={()=>{setNudgeDismissed(true);localStorage.setItem('mirage-slot-nudge-dismissed','1')}}><X size={13}/></button>
   </div>
  </div>}

  {draft&&<div className="modal-backdrop" onClick={()=>setDraft(null)}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{draft.displayName||t.routing.newSlot}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setDraft(null)}><X size={16}/></button></div>
   {!origin&&onNavigate&&<div style={{padding:'10px 16px 0',display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
    <span style={{fontSize:12,color:'var(--muted)'}}>{lang==='zh'?'槽位类型':'Slot Type'}</span>
    <div className="segmented" role="group">
     <button type="button" className={draftKind==='single'?'on':''} onClick={()=>setDraftKind('single')}>{lang==='zh'?'单个模型':'Single Model'}</button>
     <button type="button" className={draftKind==='orchestrator'?'on':''} onClick={()=>setDraftKind('orchestrator')}>{lang==='zh'?'协同编排组':'Orchestrator Group'}</button>
    </div>
   </div>}
   {draftKind==='orchestrator'&&!origin&&onNavigate?<div className="modal-body" style={{display:'grid',gap:12,padding:'18px 16px'}}>
    <div className="sub-card" style={{display:'grid',gap:8,padding:14}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
      <Layers size={16} style={{color:'var(--accent)'}}/>
      <strong style={{fontSize:13}}>{lang==='zh'?'创建多脑协同编排组':'Create Multi-Brain Orchestrator Group'}</strong>
     </div>
     <p style={{margin:0,fontSize:12,lineHeight:1.6}}>{lang==='zh'?'把纯文本主力大脑（如 DeepSeek）与视觉识图、前端/代码执行等辅助模型融合成一个独立槽位；创建后将自动出现在「模型槽位」列表中，支持与其他槽位自由拖拽排序。':'Fuse a primary reasoning brain with vision/execution helpers into a single slot. Once created, it appears right here in Model Slots and can be reordered freely.'}</p>
    </div>
    <div className="modal-footer" style={{padding:0,border:0}}>
     <button className="secondary-button" onClick={()=>setDraft(null)}>{t.modal.cancel}</button>
     <button className="primary-button" onClick={()=>{setDraft(null);onNavigate('orchestrator')}}>{lang==='zh'?'前往协同编排组配置 →':'Configure Orchestrator Group →'}</button>
    </div>
   </div>:<>
   <div className="modal-tabs" role="tablist"><button role="tab" aria-selected={tab==='basic'} className={tab==='basic'?'on':''} onClick={()=>setTab('basic')}>{L.basic}</button><button role="tab" aria-selected={tab==='caps'} className={tab==='caps'?'on':''} onClick={()=>setTab('caps')}>{t.v23.capsTitle}</button></div>
   <div className="modal-body">{tab==='basic'?<div className="form-grid">
     <label>{L.provider}<select value={draft.targets[0]?.upstreamId||''} onChange={e=>setDraft(setPrimary(draft,e.target.value))}>{upstreamOptions(draft.targets[0]?.upstreamId||'')}</select></label>
     <label>{t.routing.targetModel}<select disabled={!draft.targets[0]?.upstreamId} value={isManual?MANUAL:model} onChange={e=>{if(e.target.value===MANUAL)setManual(true);else{setManual(false);setModel(e.target.value)}}}>{known.map(m=><option key={m} value={m}>{m}</option>)}<option value={MANUAL}>{L.manual}</option></select>{isManual&&<input autoFocus disabled={!draft.targets[0]?.upstreamId} placeholder={t.routing.modelPlaceholder} value={model} onChange={e=>setModel(e.target.value)}/>}</label>
     <label className="full">{t.routing.displayNameHint}<input value={draft.displayName} onChange={e=>setDraft({...draft,displayName:e.target.value})}/></label>
    </div>:<>
    <div className="cap-row">
     {(()=>{const cap=findCap(draft.targets[0]?.upstreamId||'',model);const badge=(val:boolean)=>{if(capsTouched||cap?.source==='manual')return <span className="mini-tag">{lang==='zh'?'手动覆盖':'Manual'}</span>;if(cap)return <span className={'mini-tag '+(val?'green':'')}>{val?(lang==='zh'?'实测支持':'Verified'):(lang==='zh'?'实测不支持':'Not detected')}</span>;return <span className="mini-tag">{lang==='zh'?'预设推测':'Preset'}</span>};return <>
     <label className="switch-line"><span><strong>{t.routing.supportsImages}</strong> {badge(draft.supportsImages)}</span><button type="button" role="switch" aria-checked={draft.supportsImages} aria-label={t.routing.supportsImages} className={'pill-switch '+(draft.supportsImages?'on':'')} onClick={()=>{setCapsTouched(true);setDraft({...draft,supportsImages:!draft.supportsImages})}}/></label>
     <label className="switch-line"><span><strong>{t.routing.supportsThinking}</strong> {badge(!!draft.supportsThinking)}{cap?.respectsThinkingBudget===false&&<span className="mini-tag amber" style={{marginLeft:4}}>{lang==='zh'?'忽略预算':'Ignores budget'}</span>}</span><button type="button" role="switch" aria-checked={!!draft.supportsThinking} aria-label={t.routing.supportsThinking} className={'pill-switch '+(draft.supportsThinking?'on':'')} onClick={()=>{setCapsTouched(true);setDraft({...draft,supportsThinking:!draft.supportsThinking})}}/></label>
     </>})()}
    </div>
    <details className="disclosure" open={!matched}><summary>{t.routing.advanced}</summary><div className="form-grid"><label>{t.routing.contextTokens}<input type="number" value={draft.maxTokens} onChange={e=>setDraft({...draft,maxTokens:Math.max(+e.target.value,2*draft.maxOutputTokens)})}/></label><label>{t.routing.maxOutput}<input type="number" value={draft.maxOutputTokens} onChange={e=>setDraft({...draft,maxOutputTokens:+e.target.value,maxTokens:Math.max(draft.maxTokens,2*+e.target.value)})}/></label></div></details>
    {(()=>{const autoTiers=resolveAutoThinkingTiers(model,findCap(draft.targets[0]?.upstreamId||'',model));const modeLabel=autoTiers.mode==='levels'?(lang==='zh'?'多档预算':'Multi-tier'):autoTiers.mode==='toggle'?(lang==='zh'?'轻/深两档':'2-tier toggle'):(lang==='zh'?'无思考链':'No thinking');return <div style={{display:'grid',gap:6}}>
     <div className="efforts">
      <span>{t.routing.efforts}</span>
      {efforts.map(e=><button key={e} type="button" className={'chip '+(draft.effortVariants?.some(v=>v.effort===e)?'active':'')} onClick={()=>{const exists=draft.effortVariants?.some(v=>v.effort===e);const next=exists?draft.effortVariants!.filter(v=>v.effort!==e):[...(draft.effortVariants||[]),{effort:e}];setDraft({...draft,supportsThinking:next.length>0?true:draft.supportsThinking,effortVariants:next})}}>@{t.routing.effort[e]}</button>)}
      <button type="button" className="text-button" style={{fontSize:11,marginLeft:'auto'}} onClick={()=>{setDraft({...draft,supportsThinking:autoTiers.supportsThinking,effortVariants:autoTiers.efforts.map(effort=>({effort}))})}}>{lang==='zh'?`自动适配 (${modeLabel})`:`Auto (${modeLabel})`}</button>
     </div>
     <small className="muted" style={{margin:0,fontSize:11}}>{lang==='zh'?'勾选后将在 Antigravity 输入框中自动折叠为单个模型的思考等级下拉菜单（不重复显示）；也可点击「自动适配」按模型实测/画像一键匹配。':'Selected tiers collapse into one single model row with Antigravity’s native thinking-level picker (zero duplicates).'}</small>
    </div>})()}
    <div><h4>{t.routing.failoverTitle}</h4><div className="target-list">{draft.targets.length<2&&<div className="empty compact">{t.routing.noTargets}</div>}{draft.targets.slice(1).map((x,i)=>{const at=i+1;return <div className="target" key={at}><span className="target-number">{at}</span><select aria-label={t.routing.targetUpstream} value={x.upstreamId} onChange={e=>{const nextUid=e.target.value;const nextModel=inferDefaultModelForUpstream(nextUid,upstreams,routes,'general',capabilities);setDraft({...draft,targets:draft.targets.map((y,j)=>j===at?{...y,upstreamId:nextUid,model:nextModel}:y)})}}>{upstreamOptions(x.upstreamId)}</select><ModelSelect ariaLabel={t.routing.targetModel} upstreamId={x.upstreamId} upstreams={upstreams} routes={routes} value={x.model} onChange={m=>setDraft({...draft,targets:draft.targets.map((y,j)=>j===at?{...y,model:m}:y)})} placeholder={t.routing.modelPlaceholder} zh={lang==='zh'}/><button className="bare" aria-label={t.routing.moveUp} disabled={at===1} onClick={()=>setDraft(move(draft,at,-1))}><ArrowUp size={14}/></button><button className="bare" aria-label={t.routing.moveDown} disabled={at===draft.targets.length-1} onClick={()=>setDraft(move(draft,at,1))}><ArrowDown size={14}/></button><button className="bare" aria-label={t.routing.removeTarget} onClick={()=>setDraft({...draft,targets:draft.targets.filter((_,j)=>j!==at)})}><Trash2 size={14}/></button></div>})}</div><button className="text-button" disabled={!upstreams.length} onClick={()=>{const uid=upstreams[0]?.id||'';const defM=inferDefaultModelForUpstream(uid,upstreams,routes,'general',capabilities);setDraft({...draft,targets:[...draft.targets,{upstreamId:uid,model:defM}]})}}>{t.routing.addTarget}</button></div>
   </>}</div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setDraft(null)}>{t.modal.cancel}</button><button className="primary-button" disabled={!model||!draft.targets[0]?.upstreamId} onClick={()=>{void commit(draft);setDraft(null)}}>{t.modal.save}</button></div>
   </>}
  </div></div>}

  {test&&<div className="modal-backdrop" onClick={()=>setTest(null)}><div className="modal-card" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <div className="modal-header"><h3>{t.v23.test.title}</h3><button className="icon-button" title={t.modal.close} aria-label={t.modal.close} onClick={()=>setTest(null)}><X size={16}/></button></div>
   <div className="modal-body">{test.loading?<p className="muted">{t.routing.probing}</p>:test.error?<p className="error">{test.error}</p>:r&&<>
    <div className="picker-toolbar"><span className={'mini-tag '+(r.ok?'green':'error')}>{r.ok?t.v23.test.passed:t.v23.test.failed}</span><span className="tabular-nums">{t.v23.test.latency} · {Math.round(r.totalMs)} {t.inspector.ms}</span></div>
    {!r.ok&&<p className="error">{r.attempts.map(a=>a.error).filter(Boolean).join(' / ')||t.v23.test.failed}</p>}
    <div className="test-modal-caps">{([['vision',r.capabilities?.visionAccepted],['tools',r.capabilities?.toolCallSupported],['thinking',r.capabilities?.thinkingDetected]] as const).map(([k,ok])=><span key={k} className={ok?'on':''}>{L.caps[k]} {ok?'✓':'✗'}</span>)}</div>
    <div><h4>{t.v23.test.reply}</h4><pre>{r.replyPreview||t.v23.test.none}</pre></div>
   </>}</div>
   <div className="modal-footer"><button className="secondary-button" onClick={()=>setTest(null)}>{t.modal.close}</button></div>
  </div></div>}
 </div>;
}
