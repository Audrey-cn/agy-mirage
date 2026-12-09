import { useEffect, useState } from 'react';
import { Brain, CheckCircle2, FileText, Globe, Image, ShieldCheck, Sparkles, Timer, Zap } from 'lucide-react';
import type { CapabilitySidecarsState, ModelCapabilityRecord, Upstream, WebSearchTestResult } from '../api/client';
import { useI18n } from '../i18n';

interface Props {
  state: CapabilitySidecarsState | null;
  upstreams: Upstream[];
  capabilities: ModelCapabilityRecord[];
  onSaveSidecars: (payload: Record<string, unknown>) => Promise<void>;
  onSaveUpstreams: (upstreams: Upstream[]) => Promise<void>;
  onTestSearch: (query?: string) => Promise<WebSearchTestResult>;
}

export default function CapabilitiesDeck({
  state,
  upstreams,
  capabilities,
  onSaveSidecars,
  onSaveUpstreams,
  onTestSearch,
}: Props) {
  const { lang } = useI18n();
  const zh = lang === 'zh';

  const [searchMode, setSearchMode] = useState(state?.search.mode ?? 'auto');
  const [tavilyKey, setTavilyKey] = useState(state?.search.tavilyApiKeyMasked ?? '');
  const [bochaKey, setBochaKey] = useState(state?.search.bochaApiKeyMasked ?? '');
  const [braveKey, setBraveKey] = useState(state?.search.braveApiKeyMasked ?? '');
  const [searxngUrl, setSearxngUrl] = useState(state?.search.searxngUrl ?? '');
  const [imageMode, setImageMode] = useState(state?.image.mode ?? 'auto');
  const [imageUpstreamId, setImageUpstreamId] = useState(state?.image.upstreamId ?? '');
  const [imageModel, setImageModel] = useState(state?.image.model ?? '');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testOut, setTestOut] = useState<WebSearchTestResult | null>(null);
  const [testErr, setTestErr] = useState('');

  // Local editable guard thresholds per upstream
  const [guardDrafts, setGuardDrafts] = useState<Record<string, { maxThoughtChars: number; streamIdleTimeoutSec: number }>>({});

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

  const handleSaveGuards = async (upstreamId: string) => {
    const d = guardDrafts[upstreamId];
    if (!d) return;
    const next = upstreams.map(u =>
      u.id === upstreamId
        ? {
            ...u,
            maxThoughtChars: Math.max(0, Math.round(d.maxThoughtChars)),
            streamIdleTimeoutMs: Math.max(0, Math.round(d.streamIdleTimeoutSec * 1000)),
          }
        : u,
    );
    await onSaveUpstreams(next);
  };

  const handleTestSearch = async () => {
    setTesting(true);
    setTestErr('');
    setTestOut(null);
    try {
      setTestOut(await onTestSearch(zh ? 'TypeScript 官网' : 'TypeScript official site'));
    } catch (e) {
      setTestErr(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <p className="muted" style={{ marginTop: 0 }}>
        {zh
          ? '让 DeepSeek / MiMo / Claude 等任意第三方主力模型，在 Antigravity、Claude Desktop、Codex 中也能完整获得联网搜索、生图软降级、思考防空转守护与 PDF 多模态兼容。'
          : 'Unlock native web search, graceful image handling, runaway-thinking protection, and PDF/attachment compatibility for any third-party model.'}
      </p>

      {/* 1. Web Search 4-Tier Cascade */}
      <section className="card">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Globe size={16} style={{ color: 'var(--accent)' }} />
            <h3>{zh ? '联网搜索承接（4 级自动瀑布流）' : 'Web Search Sidecar (4-Tier Auto Cascade)'}</h3>
          </div>
          <span className={'mini-tag ' + (eff?.search.activeTier === 'off' ? 'amber' : 'green')}>
            {eff ? eff.search.activeLabel : zh ? '自动瀑布流（Bing 中文 RSS 免 Key 兜底）' : 'Auto Cascade'}
          </span>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          {zh
            ? '拦截 Antigravity 的 googleSearch 与 Anthropic 的 web_search_20250305，按「原生 Gemini → 自动复用 Gemini（403/429 自动降级）→ Tavily/博查/Brave/SearXNG → Bing 中文 RSS 免 Key 兜底」自动承接并合成标准引用卡片。'
            : 'Intercepts googleSearch & Anthropic web_search_20250305, cascading automatically through Gemini → Tavily/Bocha/Brave/SearXNG → zero-key Bing CN RSS with synthesized groundingMetadata.'}
        </p>

        <div className="form-grid" style={{ marginTop: 10 }}>
          <label>
            {zh ? '搜索策略' : 'Search Mode'}
            <select value={searchMode} onChange={e => setSearchMode(e.target.value)}>
              <option value="auto">{zh ? '自动瀑布流（推荐：零配置可用）' : 'Auto Cascade (Recommended)'}</option>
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
            {zh ? 'Tavily API Key（可选 · 每月 1000 次免绑卡免费）' : 'Tavily API Key (1000 free/mo)'}
            <input type="password" placeholder="tvly-..." value={tavilyKey} onChange={e => setTavilyKey(e.target.value)} />
          </label>
          <label>
            {zh ? '博查 Bocha API Key（可选 · 国内直连低延迟）' : 'Bocha API Key (CN direct)'}
            <input type="password" placeholder="sk-..." value={bochaKey} onChange={e => setBochaKey(e.target.value)} />
          </label>
          <label>
            {zh ? 'Brave API Key（可选）' : 'Brave API Key (Optional)'}
            <input type="password" placeholder="BSA..." value={braveKey} onChange={e => setBraveKey(e.target.value)} />
          </label>
          <label className="full">
            {zh ? '自建 SearXNG 地址（可选）' : 'Self-hosted SearXNG URL (Optional)'}
            <input placeholder="https://searx.example.com" value={searxngUrl} onChange={e => setSearxngUrl(e.target.value)} />
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>{zh ? '免费额度直达：' : 'Free tiers:'}</span>
            <a href="https://app.tavily.com" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>Tavily (1000次/月免费)</a>
            <a href="https://open.bochaai.com" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>{zh ? '博查搜索' : 'Bocha Search'}</a>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="secondary-button" disabled={testing} onClick={() => void handleTestSearch()}>
              <Zap size={13} />
              <span>{testing ? (zh ? '实时搜索中…' : 'Searching…') : (zh ? '测一下联网搜索' : 'Test Web Search')}</span>
            </button>
            <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSaveSidecars()}>
              {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存配置' : 'Save')}
            </button>
          </div>
        </div>

        {testErr && <div className="drift-alert" style={{ marginTop: 10, fontSize: 12 }}>{testErr}</div>}
        {testOut && (
          <div className="info-banner" style={{ marginTop: 10, fontSize: 12 }}>
            <strong>{testOut.ok ? '✓' : '⚠'} {testOut.provider}</strong> ({testOut.elapsedMs}ms · {testOut.results.length} {zh ? '条结果' : 'results'})
            {testOut.results.slice(0, 3).map((r, i) => (
              <div key={i} style={{ marginTop: 3, color: 'var(--muted)' }}>
                [{i + 1}] {r.title} — <span style={{ opacity: 0.8 }}>{r.url}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Image Generation Sidecar & Graceful Soft-Degradation */}
      <section className="card">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Image size={16} style={{ color: 'var(--accent)' }} />
            <h3>{zh ? '图片生成侧车（自动分流 + 优雅软降级）' : 'Image Generation Sidecar (Auto + Soft-Degrade)'}</h3>
          </div>
          <span className={'mini-tag ' + (eff?.image.ready ? 'green' : 'amber')}>
            {eff ? eff.image.activeLabel : zh ? '未配置（软降级引导）' : 'Soft-degraded'}
          </span>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          {zh
            ? '有可用生图渠道时自动转发并返回标准图片块；未配置时安全拦截并返回中文指引（绝不让纯文本模型报 400/500 炸掉会话）。'
            : 'Automatically routes image requests when a provider is available; gracefully returns guidance instead of 400/500 when unconfigured.'}
        </p>

        <div className="form-grid" style={{ marginTop: 10 }}>
          <label>
            {zh ? '生图策略' : 'Image Mode'}
            <select value={imageMode} onChange={e => setImageMode(e.target.value)}>
              <option value="auto">{zh ? '自动复用（Gemini / OpenAI / 硅基流动 / 火山 / 智谱；无渠道时软降级）' : 'Auto Reuse (Soft-Degrade if none)'}</option>
              <option value="custom">{zh ? '手动指定生图通道' : 'Custom Image Provider'}</option>
              <option value="off">{zh ? '关闭拦截' : 'Off'}</option>
            </select>
          </label>
          {imageMode === 'custom' && (
            <>
              <label>
                {zh ? '生图供应商' : 'Image Provider'}
                <select value={imageUpstreamId} onChange={e => setImageUpstreamId(e.target.value)}>
                  <option value="">{zh ? '请选择已启用的供应商' : 'Select provider'}</option>
                  {enabledUpstreams.map(u => <option key={u.id} value={u.id}>{u.name} ({u.protocol})</option>)}
                </select>
              </label>
              <label>
                {zh ? '生图模型 ID（留空自动匹配）' : 'Image Model ID'}
                <input placeholder="black-forest-labs/FLUX.1-schnell / gpt-image-1" value={imageModel} onChange={e => setImageModel(e.target.value)} />
              </label>
            </>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {zh ? '推荐免费生图渠道：' : 'Free image tier: '}
            <a href="https://cloud.siliconflow.cn" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
              {zh ? '硅基流动 SiliconFlow（FLUX.1-schnell 免费）' : 'SiliconFlow (Free FLUX.1-schnell)'}
            </a>
          </div>
          <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSaveSidecars()}>
            {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存生图设置' : 'Save Image Settings')}
          </button>
        </div>
      </section>

      {/* 3. Glass-Box Thought Guard & Stream Idle Watchdog */}
      <section className="card">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Brain size={16} style={{ color: 'var(--accent)' }} />
            <h3>{zh ? '思考防空转守护 & 流式卡死看门狗' : 'Thought Guard & Stream Idle Watchdog'}</h3>
          </div>
          <span className="mini-tag green">{zh ? '思考接续收敛 · 实时守护' : 'Active Guard'}</span>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          {zh
            ? '当推理模型（如 MiniMax / 豆包 / DeepSeek）纯思考超限或陷入复读且未输出正文时，Mirage 保留前段有效推理并自动触发「思考接续收敛」输出最终答案；流式超过闲置秒数无数据则自动熔断防挂死。（填 0 可关闭单项保护）'
            : 'Intercepts runaway or repetitive thinking without black-box disabling—preserving leading reasoning and converging to a final answer. Set 0 to disable per provider.'}
        </p>

        {enabledUpstreams.length === 0 ? (
          <div className="empty compact">{zh ? '暂无已启用的供应商' : 'No enabled providers'}</div>
        ) : (
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {enabledUpstreams.map(u => {
              const d = guardDrafts[u.id] ?? { maxThoughtChars: u.maxThoughtChars ?? 28000, streamIdleTimeoutSec: Math.round((u.streamIdleTimeoutMs ?? 60000) / 1000) };
              const dirty = d.maxThoughtChars !== (u.maxThoughtChars ?? 28000) || d.streamIdleTimeoutSec !== Math.round((u.streamIdleTimeoutMs ?? 60000) / 1000);
              return (
                <div key={u.id} className="row-card" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                    <strong>{u.name}</strong>
                    <small>{u.protocol}</small>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                    <Sparkles size={12} style={{ color: 'var(--muted)' }} />
                    <span>{zh ? '思考上限(字)' : 'Max thought'}</span>
                    <input
                      type="number"
                      min={0}
                      step={2000}
                      style={{ width: 88, padding: '5px 8px', fontSize: 11.5 }}
                      value={d.maxThoughtChars}
                      onChange={e => setGuardDrafts(prev => ({ ...prev, [u.id]: { ...d, maxThoughtChars: Number(e.target.value) } }))}
                    />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                    <Timer size={12} style={{ color: 'var(--muted)' }} />
                    <span>{zh ? '断流看门狗(秒)' : 'Idle timeout(s)'}</span>
                    <input
                      type="number"
                      min={0}
                      step={5}
                      style={{ width: 68, padding: '5px 8px', fontSize: 11.5 }}
                      value={d.streamIdleTimeoutSec}
                      onChange={e => setGuardDrafts(prev => ({ ...prev, [u.id]: { ...d, streamIdleTimeoutSec: Number(e.target.value) } }))}
                    />
                  </label>
                  <button
                    type="button"
                    className={dirty ? 'primary-button' : 'secondary-button'}
                    style={{ padding: '5px 10px', fontSize: 11.5 }}
                    disabled={!dirty}
                    onClick={() => void handleSaveGuards(u.id)}
                  >
                    {zh ? '应用' : 'Apply'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Attachments & Persisted Model Capabilities */}
      <section className="card">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={16} style={{ color: 'var(--accent)' }} />
            <h3>{zh ? '多模态附件兼容 & 模型实测能力档案' : 'Attachments & Verified Model Capabilities'}</h3>
          </div>
          <span className="mini-tag green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ShieldCheck size={11} />
            {zh ? 'PDF 原生块 + 能力自动持久化' : 'PDF Native + Auto-Persisted'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <span className="mini-tag green"><CheckCircle2 size={11} style={{ display: 'inline', marginRight: 4 }} />{zh ? 'Anthropic PDF → 原生 document 块' : 'Anthropic PDF → native document'}</span>
          <span className="mini-tag green"><CheckCircle2 size={11} style={{ display: 'inline', marginRight: 4 }} />{zh ? 'OpenAI 非图片附件 → 安全文本降级防 400' : 'OpenAI non-image → safe downgrade'}</span>
        </div>
        {capabilities.length === 0 ? (
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>
            {zh ? '在「模型槽位」点击 ⚡ 测试连通后，各模型的视觉/思考/预算遵循/缓存实测档案将自动持久化显示在这里。' : 'Run ⚡ capability tests in Model Slots to persist verified model profiles here.'}
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {capabilities.map(c => (
              <div key={c.key} className="row-card" style={{ padding: '8px 12px', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 12 }}>{c.model}</strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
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
      </section>
    </div>
  );
}
