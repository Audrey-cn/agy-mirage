import { useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Globe, Image, Sparkles, Zap } from 'lucide-react';
import type { CapabilitySidecarsState, Upstream, WebSearchTestResult } from '../api/client';
import { useI18n } from '../i18n';

interface Props {
  state: CapabilitySidecarsState | null;
  upstreams: Upstream[];
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  onTestSearch: (query?: string) => Promise<WebSearchTestResult>;
}

export default function CapabilitySidecarsCard({ state, upstreams, onSave, onTestSearch }: Props) {
  const { lang } = useI18n();
  const zh = lang === 'zh';
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testOut, setTestOut] = useState<WebSearchTestResult | null>(null);
  const [testErr, setTestErr] = useState('');

  const [searchMode, setSearchMode] = useState<string>(state?.search.mode ?? 'auto');
  const [tavilyKey, setTavilyKey] = useState(state?.search.tavilyApiKeyMasked ?? '');
  const [bochaKey, setBochaKey] = useState(state?.search.bochaApiKeyMasked ?? '');
  const [braveKey, setBraveKey] = useState(state?.search.braveApiKeyMasked ?? '');
  const [searxngUrl, setSearxngUrl] = useState(state?.search.searxngUrl ?? '');
  const [imageMode, setImageMode] = useState<string>(state?.image.mode ?? 'auto');
  const [imageUpstreamId, setImageUpstreamId] = useState(state?.image.upstreamId ?? '');
  const [imageModel, setImageModel] = useState(state?.image.model ?? '');

  if (!state) return null;
  const eff = state.effective;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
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

  const handleTest = async () => {
    setTesting(true);
    setTestErr('');
    setTestOut(null);
    try {
      setTestOut(await onTestSearch(zh ? 'Antigravity 最新版本' : 'Antigravity latest release'));
    } catch (e) {
      setTestErr(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const enabledUpstreams = upstreams.filter(u => u.enabled);

  return (
    <section className="card" style={{ marginTop: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={15} style={{ color: 'var(--accent)' }} />
          <strong style={{ fontSize: 13.5 }}>{zh ? '原生能力增强（全自动）' : 'Native Capability Sidecars (Auto)'}</strong>
          <span className="mini-tag green">{zh ? 'Antigravity 全工具解锁' : 'Full Tool Unlock'}</span>
        </div>
        <button type="button" className="secondary-button" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setExpanded(v => !v)}>
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          <span>{expanded ? (zh ? '收起配置' : 'Collapse') : (zh ? '配置 / 测速' : 'Configure / Test')}</span>
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <span className={'mini-tag ' + (eff.search.activeTier === 'off' ? 'amber' : 'green')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Globe size={11} />
          <span>{zh ? '联网搜索' : 'Web Search'}: {eff.search.activeLabel}</span>
        </span>
        <span className={'mini-tag ' + (eff.image.ready ? 'green' : 'amber')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Image size={11} />
          <span>{zh ? '图片生成' : 'Image Gen'}: {eff.image.activeLabel}</span>
        </span>
        <span className="mini-tag green" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <FileText size={11} />
          <span>{zh ? 'PDF / 附件：Anthropic 原生文档 + OpenAI 安全降级' : 'PDF/Attachments: Native + Safe Downgrade'}</span>
        </span>
      </div>

      {expanded && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)', display: 'grid', gap: 14 }}>
          <div className="form-grid">
            <label>
              {zh ? '联网搜索策略' : 'Web Search Strategy'}
              <select value={searchMode} onChange={e => setSearchMode(e.target.value)}>
                <option value="auto">{zh ? '自动瀑布流（推荐：Gemini → Tavily/博查 → Bing 免 Key）' : 'Auto Cascade (Recommended)'}</option>
                <option value="gemini">{zh ? '优先复用 Gemini 原生搜索' : 'Prefer Gemini Native Search'}</option>
                <option value="tavily">Tavily Search API</option>
                <option value="bocha">{zh ? '博查 Bocha AI Search（国内直连）' : 'Bocha AI Search (CN Direct)'}</option>
                <option value="brave">Brave Search API</option>
                <option value="searxng">SearXNG</option>
                <option value="bing-rss">{zh ? 'Bing 中文 RSS（免 Key 大陆直连）' : 'Bing CN RSS (Zero-Key)'}</option>
                <option value="off">{zh ? '关闭' : 'Disabled'}</option>
              </select>
            </label>
            <label>
              {zh ? 'Tavily API Key（可选 · 每月 1000 次免绑卡免费）' : 'Tavily API Key (Optional · 1000 free/mo)'}
              <input type="password" placeholder="tvly-..." value={tavilyKey} onChange={e => setTavilyKey(e.target.value)} />
            </label>
            <label>
              {zh ? '博查 Bocha API Key（可选 · 国内直连低延迟）' : 'Bocha API Key (Optional · CN direct)'}
              <input type="password" placeholder="sk-..." value={bochaKey} onChange={e => setBochaKey(e.target.value)} />
            </label>
            <label>
              {zh ? 'Brave API Key / SearXNG URL（可选）' : 'Brave API Key (Optional)'}
              <input type="password" placeholder="BSA..." value={braveKey} onChange={e => setBraveKey(e.target.value)} />
            </label>
            <label className="full">
              {zh ? '自建 SearXNG 地址（可选）' : 'Self-hosted SearXNG URL (Optional)'}
              <input placeholder="https://searx.example.com" value={searxngUrl} onChange={e => setSearxngUrl(e.target.value)} />
            </label>
          </div>

          <div className="form-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <label>
              {zh ? '图片生成策略（generate_image）' : 'Image Generation Strategy'}
              <select value={imageMode} onChange={e => setImageMode(e.target.value)}>
                <option value="auto">{zh ? '自动复用（Gemini / OpenAI / 硅基流动 / 火山 / 智谱；无通道时软降级提示）' : 'Auto Reuse (Graceful Soft-Degrade if unconfigured)'}</option>
                <option value="custom">{zh ? '手动指定生图通道' : 'Custom Image Provider'}</option>
                <option value="off">{zh ? '关闭拦截' : 'Off'}</option>
              </select>
            </label>
            {imageMode === 'custom' && (
              <>
                <label>
                  {zh ? '生图供应商' : 'Image Provider'}
                  <select value={imageUpstreamId} onChange={e => setImageUpstreamId(e.target.value)}>
                    <option value="">{zh ? '请选择已启用的供应商' : 'Select enabled provider'}</option>
                    {enabledUpstreams.map(u => <option key={u.id} value={u.id}>{u.name} ({u.protocol})</option>)}
                  </select>
                </label>
                <label>
                  {zh ? '生图模型 ID（留空自动匹配）' : 'Image Model ID (auto if empty)'}
                  <input placeholder="black-forest-labs/FLUX.1-schnell / gpt-image-1" value={imageModel} onChange={e => setImageModel(e.target.value)} />
                </label>
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span>{zh ? '免费渠道直达：' : 'Free tiers:'}</span>
              <a href="https://app.tavily.com" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>Tavily (1000次/月免费)</a>
              <a href="https://open.bochaai.com" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>{zh ? '博查搜索' : 'Bocha Search'}</a>
              <a href="https://cloud.siliconflow.cn" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>{zh ? '硅基流动 (免费 FLUX 生图)' : 'SiliconFlow (Free FLUX)'}</a>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="secondary-button" disabled={testing} onClick={() => void handleTest()}>
                <Zap size={13} />
                <span>{testing ? (zh ? '搜索测试中…' : 'Testing…') : (zh ? '测一下联网搜索' : 'Test Web Search')}</span>
              </button>
              <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSave()}>
                {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存能力配置' : 'Save Capabilities')}
              </button>
            </div>
          </div>

          {testErr && <div className="drift-alert" style={{ fontSize: 12 }}>{testErr}</div>}
          {testOut && (
            <div className="info-banner" style={{ fontSize: 12 }}>
              <strong>{testOut.ok ? '✓' : '⚠'} {testOut.provider}</strong> ({testOut.elapsedMs}ms · {testOut.results.length} {zh ? '条结果' : 'results'})
              {testOut.results[0] && (
                <div style={{ marginTop: 4, color: 'var(--muted)' }}>
                  {testOut.results.slice(0, 2).map((r, i) => (
                    <div key={i}>[{i + 1}] {r.title} — <span style={{ opacity: 0.8 }}>{r.url}</span></div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
