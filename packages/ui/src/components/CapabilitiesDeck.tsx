import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  Image,
  ShieldAlert,
  Sparkles,
  Timer,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  CapabilitySidecarsState,
  ModelCapabilityRecord,
  ProbeResult,
  Routes,
  Upstream,
  WebSearchTestResult,
} from '../api/client';
import { useI18n } from '../i18n';

interface Props {
  state: CapabilitySidecarsState | null;
  routes: Routes;
  upstreams: Upstream[];
  capabilities: ModelCapabilityRecord[];
  onSaveSidecars: (payload: Record<string, unknown>) => Promise<void>;
  onSaveUpstreams: (upstreams: Upstream[]) => Promise<void>;
  onTestSearch: (query?: string) => Promise<WebSearchTestResult>;
  onProbeSlot: (slotId: string) => Promise<ProbeResult>;
  onGoUpstreams: () => void;
}

type SectionKey = 'search' | 'image' | 'guard' | 'attachments';

function searchQualityInfo(provider: string, zh: boolean): {
  label: string;
  tone: 'green' | 'amber' | 'blue';
  hint: string;
} {
  if (provider === 'gemini' || provider === 'tavily' || provider === 'bocha' || provider === 'brave') {
    return {
      label: zh ? '高质量（专业检索）' : 'High Quality (Dedicated API)',
      tone: 'green',
      hint: zh ? '支持结构化摘要与高精度来源引用。' : 'Structured snippets with high-precision citations.',
    };
  }
  if (provider === 'searxng') {
    return {
      label: zh ? '中高质量（自建聚合）' : 'Medium-High (Self-hosted)',
      tone: 'blue',
      hint: zh ? '来自你的 SearXNG 聚合实例。' : 'Results from your SearXNG instance.',
    };
  }
  return {
    label: zh ? '基础质量（免 Key 兜底）' : 'Basic Quality (Zero-Key Fallback)',
    tone: 'amber',
    hint: zh
      ? '当前使用 Bing 中文 RSS 免 Key 兜底，已可正常联网；填入免费的 Tavily 或博查 Key 可升级为高精度检索。'
      : 'Using zero-key Bing CN RSS fallback. Add a free Tavily or Bocha key to upgrade retrieval quality.',
  };
}

const GUARD_PRESETS = [
  { id: 'standard', zh: '标准推荐', en: 'Standard', chars: 28000, sec: 60, tipZh: 'DeepSeek / Claude / GPT 通用' },
  { id: 'strict', zh: '严格防空转', en: 'Strict', chars: 12000, sec: 35, tipZh: 'MiniMax / 豆包等易长思考模型' },
  { id: 'relaxed', zh: '宽松长思考', en: 'Relaxed', chars: 60000, sec: 120, tipZh: '复杂架构深度推理' },
  { id: 'off', zh: '关闭', en: 'Off', chars: 0, sec: 0, tipZh: '不拦截' },
] as const;

export default function CapabilitiesDeck({
  state,
  routes,
  upstreams,
  capabilities,
  onSaveSidecars,
  onSaveUpstreams,
  onTestSearch,
  onProbeSlot,
  onGoUpstreams,
}: Props) {
  const { lang } = useI18n();
  const zh = lang === 'zh';

  // Accordion: collapsed by default so all 4 capabilities fit cleanly at a glance
  const [openKey, setOpenKey] = useState<SectionKey | null>(null);
  const toggle = (k: SectionKey) => setOpenKey(prev => (prev === k ? null : k));

  const [searchMode, setSearchMode] = useState(state?.search.mode ?? 'auto');
  const [tavilyKey, setTavilyKey] = useState(state?.search.tavilyApiKeyMasked ?? '');
  const [bochaKey, setBochaKey] = useState(state?.search.bochaApiKeyMasked ?? '');
  const [braveKey, setBraveKey] = useState(state?.search.braveApiKeyMasked ?? '');
  const [searxngUrl, setSearxngUrl] = useState(state?.search.searxngUrl ?? '');

  const [imageMode, setImageMode] = useState(state?.image.mode ?? 'auto');
  const [imageUpstreamId, setImageUpstreamId] = useState(state?.image.upstreamId ?? '');
  const [imageModel, setImageModel] = useState(state?.image.model ?? '');

  const [saving, setSaving] = useState(false);

  // Web Search Test Modal state
  const [testingSearch, setTestingSearch] = useState(false);
  const [searchModal, setSearchModal] = useState<{ result?: WebSearchTestResult; error?: string } | null>(null);

  // Guard thresholds per upstream
  const [guardDrafts, setGuardDrafts] = useState<Record<string, { maxThoughtChars: number; streamIdleTimeoutSec: number }>>({});

  // Slot capability probe right inside Card 4
  const probeableSlots = routes.slots.filter(s => s.targets.length > 0);
  const [probeSlotId, setProbeSlotId] = useState(routes.defaultSlotId || probeableSlots[0]?.slotId || '');
  const [probingSlot, setProbingSlot] = useState(false);
  const [probeMsg, setProbeMsg] = useState('');

  useEffect(() => {
    if (!state) return;
    setSearchMode(state.search.mode);
    setTavilyKey(state.search.tavilyApiKeyMasked);
    setBochaKey(state.search.bochaApiKeyMasked);
    setBraveKey(state.search.braveApiKeyMasked);
    setSearxngUrl(state.search.searxngUrl ?? '');
    setImageMode(state.image.mode);
    setImageUpstreamId(state.image.upstreamId ?? '');
    setImageModel(state.image.model ?? '');
  }, [state]);

  useEffect(() => {
    const next: Record<string, { maxThoughtChars: number; streamIdleTimeoutSec: number }> = {};
    for (const u of upstreams) {
      next[u.id] = {
        maxThoughtChars: u.maxThoughtChars ?? 28000,
        streamIdleTimeoutSec: Math.round((u.streamIdleTimeoutMs ?? 60000) / 1000),
      };
    }
    setGuardDrafts(next);
  }, [upstreams]);

  useEffect(() => {
    if (!probeSlotId && (routes.defaultSlotId || probeableSlots[0]?.slotId)) {
      setProbeSlotId(routes.defaultSlotId || probeableSlots[0]?.slotId || '');
    }
  }, [probeSlotId, routes.defaultSlotId, probeableSlots]);

  const eff = state?.effective;
  const enabledUpstreams = upstreams.filter(u => u.enabled);

  const handleSaveSidecars = async () => {
    setSaving(true);
    try {
      await onSaveSidecars({
        version: 1,
        search: {
          mode: searchMode,
          tavilyApiKey: tavilyKey,
          bochaApiKey: bochaKey,
          braveApiKey: braveKey,
          searxngUrl,
        },
        image: {
          mode: imageMode,
          upstreamId: imageMode === 'custom' ? imageUpstreamId : undefined,
          model: imageModel || undefined,
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGuards = async (upstreamId: string, override?: { maxThoughtChars?: number; streamIdleTimeoutSec?: number }) => {
    const d = override ?? guardDrafts[upstreamId];
    if (!d) return;
    const next = upstreams.map(u => {
      if (u.id !== upstreamId) return u;
      if (d.maxThoughtChars === undefined && d.streamIdleTimeoutSec === undefined) {
        const { maxThoughtChars: _m, streamIdleTimeoutMs: _s, ...rest } = u;
        return rest;
      }
      return {
        ...u,
        ...(d.maxThoughtChars !== undefined ? { maxThoughtChars: Math.max(0, Math.round(d.maxThoughtChars)) } : {}),
        ...(d.streamIdleTimeoutSec !== undefined ? { streamIdleTimeoutMs: Math.max(0, Math.round(d.streamIdleTimeoutSec * 1000)) } : {}),
      };
    });
    await onSaveUpstreams(next);
  };

  const handleTestSearch = async () => {
    setTestingSearch(true);
    try {
      const res = await onTestSearch(zh ? 'TypeScript 官网' : 'TypeScript official site');
      setSearchModal({ result: res });
    } catch (e) {
      setSearchModal({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      setTestingSearch(false);
    }
  };

  const handleProbeSlot = async () => {
    if (!probeSlotId) return;
    setProbingSlot(true);
    setProbeMsg('');
    try {
      const res = await onProbeSlot(probeSlotId);
      setProbeMsg(
        zh
          ? `实测完成（${Math.round(res.totalMs)}ms），能力档案已更新并持久化。`
          : `Verified in ${Math.round(res.totalMs)}ms; capability profile persisted.`,
      );
    } catch (e) {
      setProbeMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setProbingSlot(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        {zh
          ? '帮 DeepSeek / MiMo / Claude 等第三方主力模型补齐 Antigravity 原生工具能力。默认全自动生效，点击任意条目展开精细配置。'
          : 'Automatically back-fill native Antigravity tool capabilities for any third-party model. Click any row to customize.'}
      </p>

      {/* ── 1. Web Search ── */}
      <section className="cap-accordion">
        <div className="cap-accordion-head" onClick={() => toggle('search')} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggle('search'); }}>
          <div className="cap-icon-box"><Globe size={16} /></div>
          <div className="cap-head-text">
            <strong>{zh ? '联网搜索（Web Search / googleSearch）' : 'Web Search (googleSearch)'}</strong>
            <small>{zh ? '修复非 Gemini 模型调用 search_web 失效，自动合成引用卡片' : 'Fixes search_web on non-Gemini models with synthesized citations'}</small>
          </div>
          <span className={'mini-tag ' + (eff?.search.activeTier === 'off' ? 'amber' : eff?.search.activeTier === 'bing-rss' ? 'amber' : 'green')}>
            {eff ? eff.search.activeLabel : zh ? '自动瀑布流' : 'Auto Cascade'}
          </span>
          <button
            type="button"
            className="secondary-button"
            style={{ padding: '5px 10px', fontSize: 11.5 }}
            disabled={testingSearch}
            onClick={e => { e.stopPropagation(); void handleTestSearch(); }}
          >
            <Zap size={12} />
            <span>{testingSearch ? (zh ? '测试中…' : 'Testing…') : (zh ? '测试连通性' : 'Test')}</span>
          </button>
          <ChevronDown size={15} className={'cap-chevron' + (openKey === 'search' ? ' open' : '')} />
        </div>

        {openKey === 'search' && (
          <div className="cap-accordion-body">
            <div className="form-grid">
              <label className="full">
                {zh ? '搜索策略' : 'Search Strategy'}
                <select value={searchMode} onChange={e => setSearchMode(e.target.value)}>
                  <option value="auto">{zh ? '自动瀑布流（推荐：Gemini → Tavily/博查 → Bing 中文 RSS 兜底）' : 'Auto Cascade (Recommended)'}</option>
                  <option value="gemini">{zh ? '优先复用 Gemini 原生搜索' : 'Prefer Gemini Native'}</option>
                  <option value="tavily">Tavily Search API</option>
                  <option value="bocha">{zh ? '博查 Bocha AI Search（国内直连）' : 'Bocha AI Search (CN Direct)'}</option>
                  <option value="brave">Brave Search API</option>
                  <option value="searxng">SearXNG</option>
                  <option value="bing-rss">{zh ? 'Bing 中文 RSS（免 Key 大陆直连）' : 'Bing CN RSS (Zero-Key)'}</option>
                  <option value="off">{zh ? '关闭' : 'Off'}</option>
                </select>
              </label>
              <label>
                {zh ? 'Tavily API Key（可选）' : 'Tavily API Key (Optional)'}
                <input type="password" placeholder="tvly-..." value={tavilyKey} onChange={e => setTavilyKey(e.target.value)} />
              </label>
              <label>
                {zh ? '博查 Bocha API Key（可选）' : 'Bocha API Key (Optional)'}
                <input type="password" placeholder="sk-..." value={bochaKey} onChange={e => setBochaKey(e.target.value)} />
              </label>
              <label>
                {zh ? 'Brave API Key（可选）' : 'Brave API Key (Optional)'}
                <input type="password" placeholder="BSA..." value={braveKey} onChange={e => setBraveKey(e.target.value)} />
              </label>
              <label>
                {zh ? '自建 SearXNG 地址（可选）' : 'SearXNG URL (Optional)'}
                <input placeholder="https://searx.example.com" value={searxngUrl} onChange={e => setSearxngUrl(e.target.value)} />
              </label>
            </div>

            <div className="cap-footer-bar">
              <div className="cap-links-row">
                <span className="muted" style={{ fontSize: 11.5 }}>{zh ? '获取免费额度：' : 'Get free quota:'}</span>
                <a className="ext-pill" href="https://app.tavily.com" target="_blank" rel="noreferrer">
                  <span>Tavily · 1000次/月免费</span>
                  <ExternalLink size={11} />
                </a>
                <a className="ext-pill" href="https://open.bochaai.com" target="_blank" rel="noreferrer">
                  <span>{zh ? '博查 Bocha · 国内直连' : 'Bocha · CN Direct'}</span>
                  <ExternalLink size={11} />
                </a>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="secondary-button" disabled={testingSearch} onClick={() => void handleTestSearch()}>
                  <Zap size={13} />
                  <span>{testingSearch ? (zh ? '检测中…' : 'Testing…') : (zh ? '测试 Web Search 连通性' : 'Test Web Search')}</span>
                </button>
                <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSaveSidecars()}>
                  {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存配置' : 'Save')}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ── 2. Image Generation ── */}
      <section className="cap-accordion">
        <div className="cap-accordion-head" onClick={() => toggle('image')} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggle('image'); }}>
          <div className="cap-icon-box"><Image size={16} /></div>
          <div className="cap-head-text">
            <strong>{zh ? '图片生成（Image Generation / generate_image）' : 'Image Generation (generate_image)'}</strong>
            <small>{zh ? '自动分流生图请求；无生图渠道时安全软降级，防止纯文本模型报错' : 'Routes image requests or gracefully soft-degrades when unconfigured'}</small>
          </div>
          <span className={'mini-tag ' + (eff?.image.ready ? 'green' : 'amber')}>
            {eff?.image.ready
              ? (zh ? `已就绪 · ${eff.image.resolvedUpstreamName}` : `Ready · ${eff.image.resolvedUpstreamName}`)
              : (zh ? '未配置（安全软降级）' : 'Not configured (Safe fallback)')}
          </span>
          <ChevronDown size={15} className={'cap-chevron' + (openKey === 'image' ? ' open' : '')} />
        </div>

        {openKey === 'image' && (
          <div className="cap-accordion-body">
            {!eff?.image.ready && (
              <div className="cap-guide-box">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <ShieldAlert size={15} style={{ color: '#d97706', flex: 'none', marginTop: 2 }} />
                  <div style={{ fontSize: 12, lineHeight: 1.6 }}>
                    <strong>{zh ? '如何开启图片生成？（任选其一，不配置也不会报错）' : 'How to enable Image Generation?'}</strong>
                    <div className="muted" style={{ marginTop: 3 }}>
                      {zh
                        ? '1. 在左侧「供应商」中添加任意支持生图的渠道（硅基流动免费 FLUX、OpenAI、Gemini、火山或智谱），回到这里会自动识别启用；'
                        : '1. Add any image-capable provider (SiliconFlow free FLUX, OpenAI, Gemini, Volcengine, or Zhipu) in Providers — auto-detected here;'}
                    </div>
                    <div className="muted">
                      {zh
                        ? '2. 或在下方将策略切换为「手动指定」，从已有供应商中绑定一个生图模型后点击保存。'
                        : '2. Or switch mode below to Custom and bind an existing provider + image model.'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="secondary-button" style={{ padding: '5px 10px', fontSize: 11.5 }} onClick={onGoUpstreams}>
                    <span>{zh ? '去「供应商」添加生图渠道' : 'Add Provider'}</span>
                    <ArrowRight size={12} />
                  </button>
                  <a className="ext-pill" href="https://cloud.siliconflow.cn" target="_blank" rel="noreferrer">
                    <span>{zh ? '硅基流动 · 免费 FLUX 生图' : 'SiliconFlow · Free FLUX'}</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>
            )}

            <div className="form-grid">
              <label className={imageMode === 'custom' ? '' : 'full'}>
                {zh ? '生图分流策略' : 'Image Routing Mode'}
                <select value={imageMode} onChange={e => setImageMode(e.target.value)}>
                  <option value="auto">{zh ? '自动复用（推荐：自动识别可用生图供应商；无渠道时软降级提示）' : 'Auto Reuse (Recommended)'}</option>
                  <option value="custom">{zh ? '手动指定供应商与生图模型' : 'Custom Provider & Model'}</option>
                  <option value="off">{zh ? '关闭拦截（直接透传给主模型）' : 'Off'}</option>
                </select>
              </label>
              {imageMode === 'custom' && (
                <>
                  <label>
                    {zh ? '选择已添加的供应商' : 'Select Provider'}
                    <select value={imageUpstreamId} onChange={e => setImageUpstreamId(e.target.value)}>
                      <option value="">{zh ? '请选择供应商' : 'Select provider'}</option>
                      {enabledUpstreams.map(u => <option key={u.id} value={u.id}>{u.name} ({u.protocol})</option>)}
                    </select>
                  </label>
                  <label className="full">
                    {zh ? '生图模型 ID（留空则按供应商自动匹配默认生图模型）' : 'Image Model ID (auto if empty)'}
                    <input placeholder="black-forest-labs/FLUX.1-schnell / gpt-image-1 / gemini-3.1-flash-lite-image" value={imageModel} onChange={e => setImageModel(e.target.value)} />
                  </label>
                </>
              )}
            </div>

            <div className="cap-footer-bar">
              <span className="muted" style={{ fontSize: 11.5 }}>
                {eff?.image.ready
                  ? (zh ? `当前生效：${eff.image.resolvedUpstreamName} · ${eff.image.resolvedModel}` : `Active: ${eff.image.resolvedUpstreamName} · ${eff.image.resolvedModel}`)
                  : (zh ? '未配置时触发 generate_image 将返回友好中文指引，零 400/500 报错。' : 'Gracefully returns guidance when unconfigured.')}
              </span>
              <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSaveSidecars()}>
                {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存生图设置' : 'Save Image Settings')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── 3. Thought Guard & Stream Idle Watchdog ── */}
      <section className="cap-accordion">
        <div className="cap-accordion-head" onClick={() => toggle('guard')} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggle('guard'); }}>
          <div className="cap-icon-box"><Brain size={16} /></div>
          <div className="cap-head-text">
            <strong>{zh ? '思考防空转 & 断流守护（Thought Guard & Watchdog）' : 'Thought Guard & Stream Watchdog'}</strong>
            <small>{zh ? '拦截纯思考超限/复读并触发「思考接续收敛」保智抢救，防止流式假死' : 'Intercepts runaway thinking & stalled streams automatically'}</small>
          </div>
          <span className="mini-tag green">{zh ? `已守护 ${enabledUpstreams.length} 个供应商` : `Guarding ${enabledUpstreams.length}`}</span>
          <ChevronDown size={15} className={'cap-chevron' + (openKey === 'guard' ? ' open' : '')} />
        </div>

        {openKey === 'guard' && (
          <div className="cap-accordion-body">
            <div className="cap-compat-grid">
              <div className="cap-compat-item">
                <Sparkles size={14} style={{ color: '#d97706', flex: 'none', marginTop: 1 }} />
                <div>
                  <strong>{zh ? '高风险长思考模型（自动严格档）' : 'Unbounded-Thinking Models (Auto Strict)'}</strong>
                  <small className="muted">
                    {zh
                      ? '自动识别 MiniMax / 豆包 / DeepSeek R1 / QwQ 等易空转模型：12,000 字刹车 + 35 秒断流看门狗，触发后自动「思考接续收敛」保智抢救。'
                      : 'Auto-detected MiniMax / Doubao / R1 / QwQ: 12K chars + 35s idle watchdog with Thought-to-Answer Continuation.'}
                  </small>
                </div>
              </div>
              <div className="cap-compat-item">
                <CheckCircle2 size={14} style={{ color: '#10b981', flex: 'none', marginTop: 1 }} />
                <div>
                  <strong>{zh ? '通用模型（自动标准档）' : 'General Models (Auto Standard)'}</strong>
                  <small className="muted">
                    {zh
                      ? '其余 DeepSeek / Claude / GPT / MiMo 等模型默认启用标准守护：28,000 字刹车 + 60 秒断流看门狗，零配置开箱即用。'
                      : 'DeepSeek / Claude / GPT / MiMo default to 28K chars + 60s watchdog out of the box.'}
                  </small>
                </div>
              </div>
            </div>

            {enabledUpstreams.length > 0 && (
              <details className="disclosure">
                <summary>
                  <span>{zh ? '高级：按供应商手动覆写阈值（默认跟随内置自动模板）' : 'Advanced: Per-provider threshold overrides'}</span>
                  <small>{zh ? `${enabledUpstreams.length} 个供应商` : `${enabledUpstreams.length} providers`}</small>
                </summary>
                <div className="disclosure-body">
                  {enabledUpstreams.map(u => {
                    const isCustom = u.maxThoughtChars !== undefined || u.streamIdleTimeoutMs !== undefined;
                    const autoStrict = /minimax|volces\.com|doubao/i.test(`${u.name} ${u.baseUrl} ${u.defaultModel ?? ''}`);
                    const defChars = autoStrict ? 12000 : 28000;
                    const defSec = autoStrict ? 35 : 60;
                    const d = guardDrafts[u.id] ?? {
                      maxThoughtChars: u.maxThoughtChars ?? defChars,
                      streamIdleTimeoutSec: Math.round((u.streamIdleTimeoutMs ?? defSec * 1000) / 1000),
                    };
                    const dirty =
                      d.maxThoughtChars !== (u.maxThoughtChars ?? defChars) ||
                      d.streamIdleTimeoutSec !== Math.round((u.streamIdleTimeoutMs ?? defSec * 1000) / 1000);
                    return (
                      <div key={u.id} className="sub-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 12.5 }}>{u.name}</strong>
                            <span className={'mini-tag ' + (isCustom ? '' : autoStrict ? 'amber' : 'green')}>
                              {isCustom
                                ? (zh ? '手动覆写' : 'Custom')
                                : autoStrict
                                  ? (zh ? '自动严格档 (12K/35s)' : 'Auto Strict')
                                  : (zh ? '自动标准档 (28K/60s)' : 'Auto Standard')}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {isCustom && (
                              <button
                                type="button"
                                className="chip"
                                style={{ padding: '3px 8px', fontSize: 11 }}
                                onClick={() => void handleSaveGuards(u.id, { maxThoughtChars: undefined, streamIdleTimeoutSec: undefined })}
                              >
                                {zh ? '恢复自动' : 'Reset Auto'}
                              </button>
                            )}
                            {GUARD_PRESETS.map(p => {
                              const active = isCustom && d.maxThoughtChars === p.chars && d.streamIdleTimeoutSec === p.sec;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  className={'chip' + (active ? ' active' : '')}
                                  data-tooltip={p.tipZh}
                                  style={{ padding: '3px 8px', fontSize: 11 }}
                                  onClick={() => {
                                    const nextVal = { maxThoughtChars: p.chars, streamIdleTimeoutSec: p.sec };
                                    setGuardDrafts(prev => ({ ...prev, [u.id]: nextVal }));
                                    void handleSaveGuards(u.id, nextVal);
                                  }}
                                >
                                  {zh ? p.zh : p.en}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                            <Sparkles size={12} style={{ color: 'var(--muted)' }} />
                            <span>{zh ? '思考上限(字)' : 'Max thought'}</span>
                            <input
                              type="number"
                              min={0}
                              step={2000}
                              style={{ width: 88, padding: '4px 8px', fontSize: 11.5 }}
                              value={d.maxThoughtChars}
                              onChange={e => setGuardDrafts(prev => ({ ...prev, [u.id]: { ...d, maxThoughtChars: Number(e.target.value) } }))}
                            />
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                            <Timer size={12} style={{ color: 'var(--muted)' }} />
                            <span>{zh ? '断流看门狗(秒)' : 'Idle(s)'}</span>
                            <input
                              type="number"
                              min={0}
                              step={5}
                              style={{ width: 68, padding: '4px 8px', fontSize: 11.5 }}
                              value={d.streamIdleTimeoutSec}
                              onChange={e => setGuardDrafts(prev => ({ ...prev, [u.id]: { ...d, streamIdleTimeoutSec: Number(e.target.value) } }))}
                            />
                          </label>
                          {dirty && (
                            <button
                              type="button"
                              className="primary-button"
                              style={{ padding: '4px 10px', fontSize: 11.5, marginLeft: 'auto' }}
                              onClick={() => void handleSaveGuards(u.id)}
                            >
                              {zh ? '保存' : 'Apply'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      {/* ── 4. Multimodal Attachments & Verified Model Capabilities ── */}
      <section className="cap-accordion">
        <div className="cap-accordion-head" onClick={() => toggle('attachments')} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggle('attachments'); }}>
          <div className="cap-icon-box"><FileText size={16} /></div>
          <div className="cap-head-text">
            <strong>{zh ? '多模态附件兼容 & 模型能力实测档案' : 'Attachments & Model Capability Profiles'}</strong>
            <small>{zh ? 'PDF 原生块映射、非图片防 400 降级，以及各模型实测能力持久化记录' : 'PDF native blocks, non-image safety & persisted probe profiles'}</small>
          </div>
          <span className="mini-tag green">
            {zh ? `已记录 ${capabilities.length} 个模型` : `${capabilities.length} verified`}
          </span>
          <ChevronDown size={15} className={'cap-chevron' + (openKey === 'attachments' ? ' open' : '')} />
        </div>

        {openKey === 'attachments' && (
          <div className="cap-accordion-body">
            <div className="cap-compat-grid">
              <div className="cap-compat-item">
                <CheckCircle2 size={14} style={{ color: '#10b981', flex: 'none' }} />
                <div>
                  <strong>{zh ? 'Anthropic PDF 原生文档块' : 'Anthropic Native PDF Document'}</strong>
                  <small className="muted">{zh ? '自动将 PDF inlineData 转为原生 document 块，不再误当图片报 400' : 'Maps PDF inlineData to native Anthropic document blocks'}</small>
                </div>
              </div>
              <div className="cap-compat-item">
                <CheckCircle2 size={14} style={{ color: '#10b981', flex: 'none' }} />
                <div>
                  <strong>{zh ? 'OpenAI 非图片附件安全降级' : 'OpenAI Non-Image Safe Downgrade'}</strong>
                  <small className="muted">{zh ? '自动将 PDF/音视频转为安全文本说明，防止整轮对话 400 中断' : 'Safely downgrades unsupported PDF/audio/video attachments'}</small>
                </div>
              </div>
            </div>

            <div className="cap-probe-toolbar">
              <span style={{ fontSize: 12, fontWeight: 600 }}>{zh ? '模型实测能力档案' : 'Verified Model Profiles'}</span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 'auto', flexWrap: 'wrap' }}>
                {probeableSlots.length > 0 && (
                  <>
                    <select
                      aria-label={zh ? '选择要实测的槽位' : 'Select slot to probe'}
                      value={probeSlotId}
                      onChange={e => setProbeSlotId(e.target.value)}
                      style={{ padding: '5px 26px 5px 10px', fontSize: 11.5 }}
                    >
                      {probeableSlots.map(s => (
                        <option key={s.slotId} value={s.slotId}>{s.displayName}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="secondary-button"
                      style={{ padding: '5px 10px', fontSize: 11.5 }}
                      disabled={probingSlot || !probeSlotId}
                      onClick={() => void handleProbeSlot()}
                    >
                      <Zap size={12} />
                      <span>{probingSlot ? (zh ? '实测中…' : 'Probing…') : (zh ? '一键实测能力' : 'Probe Now')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {probeMsg && (
              <div className="inline-notice" style={{ marginBottom: 8 }}>
                <CheckCircle2 size={14} style={{ color: '#10b981', flex: 'none' }} />
                <span>{probeMsg}</span>
              </div>
            )}

            {capabilities.length === 0 ? (
              <div className="empty compact">
                {zh ? '尚未记录模型实测档案，点击上方「一键实测能力」即可自动探测并持久化视觉/工具/思考/缓存支持情况。' : 'No verified profiles yet. Click Probe Now above.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {capabilities.map(c => (
                  <div key={c.key} className="sub-row">
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <strong style={{ fontSize: 12.5 }}>{c.model}</strong>
                      {c.latencyMs !== undefined && <span className="muted tabular-nums" style={{ fontSize: 11 }}>{c.latencyMs}ms</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {c.supportsImages && <span className="mini-tag green">{zh ? '视觉' : 'Vision'}</span>}
                      {c.supportsTools && <span className="mini-tag green">{zh ? '工具' : 'Tools'}</span>}
                      {c.supportsThinking && <span className="mini-tag green">{zh ? '思考链' : 'Thinking'}</span>}
                      {c.respectsThinkingBudget === false && <span className="mini-tag amber">{zh ? '忽略思考预算' : 'Ignores budget'}</span>}
                      {c.supportsPromptCache && <span className="mini-tag green">{zh ? '缓存' : 'Cache'}</span>}
                      <span className="mini-tag">{c.source === 'manual' ? (zh ? '手动覆盖' : 'Manual') : (zh ? '实测' : 'Probed')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Web Search Connectivity Test Result Modal (Portal to document.body to avoid transform clipping) ── */}
      {searchModal && createPortal(
        <div className="modal-backdrop" onClick={() => setSearchModal(null)}>
          <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {searchModal.result?.ok ? (
                  <CheckCircle2 size={18} style={{ color: '#10b981' }} />
                ) : (
                  <XCircle size={18} style={{ color: '#ef4444' }} />
                )}
                <h3>{zh ? 'Web Search 连通性测试报告' : 'Web Search Connectivity Report'}</h3>
              </div>
              <button className="icon-button" aria-label={zh ? '关闭' : 'Close'} onClick={() => setSearchModal(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'grid', gap: 12 }}>
              {searchModal.error || !searchModal.result?.ok ? (
                <div className="drift-alert" style={{ fontSize: 12.5 }}>
                  <strong>{zh ? '测试未通过：' : 'Test failed: '}</strong>
                  <span>{searchModal.error || searchModal.result?.fallbackNotes.join('; ') || (zh ? '未返回有效检索结果，请检查网络或配置 Tavily / 博查 Key。' : 'No results returned.')}</span>
                </div>
              ) : (() => {
                const res = searchModal.result!;
                const q = searchQualityInfo(res.provider, zh);
                return (
                  <>
                    <div className="cap-report-summary">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ color: '#059669', fontSize: 13 }}>
                          {zh ? `✓ 连通通过 · 命中 ${res.results.length} 条实时结果` : `✓ Connected · ${res.results.length} live results`}
                        </strong>
                        <span className={'mini-tag ' + (q.tone === 'green' ? 'green' : q.tone === 'amber' ? 'amber' : '')}>
                          {q.label}
                        </span>
                      </div>
                      <div className="muted tabular-nums" style={{ fontSize: 11.5, marginTop: 6 }}>
                        {zh ? `当前引擎：${res.provider} · 耗时 ${res.elapsedMs}ms · 查询词「${res.query}」` : `Engine: ${res.provider} · ${res.elapsedMs}ms`}
                      </div>
                      <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>{q.hint}</div>
                    </div>

                    <div style={{ display: 'grid', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                      {res.results.slice(0, 5).map((item, idx) => (
                        <div key={idx} className="cap-result-item">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 12 }}>[{idx + 1}] {item.title}</strong>
                            <a href={item.url} target="_blank" rel="noreferrer" className="ext-pill" style={{ flex: 'none' }}>
                              <span>{zh ? '打开' : 'Open'}</span>
                              <ExternalLink size={10} />
                            </a>
                          </div>
                          <div className="muted" style={{ fontSize: 11, marginTop: 2, wordBreak: 'break-all' }}>{item.url}</div>
                          {item.snippet && <div style={{ fontSize: 11.5, marginTop: 4, lineHeight: 1.5, opacity: 0.9 }}>{item.snippet}</div>}
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="modal-footer">
              <button type="button" className="secondary-button" disabled={testingSearch} onClick={() => void handleTestSearch()}>
                <Zap size={13} />
                <span>{zh ? '再测一次' : 'Re-test'}</span>
              </button>
              <button type="button" className="primary-button" onClick={() => setSearchModal(null)}>
                {zh ? '完成' : 'Done'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
