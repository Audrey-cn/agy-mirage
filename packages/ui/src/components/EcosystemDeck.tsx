import {useState} from 'react';
import {Check, Copy, ExternalLink, Layers, Sparkles} from 'lucide-react';
import type {Routes} from '../api/client';
import {useI18n} from '../i18n.js';

export interface EcosystemDeckProps {
  status: {host: string; port: number} | null;
  routes: Routes;
  ccSwitchDetected?: boolean;
}

interface DeepLinkTarget {
  app: string;
  labelZh: string;
  labelEn: string;
  endpointType: 'openai' | 'anthropic' | 'google';
  apiFormat?: string;
  requiresModel?: boolean;
}

const CC_SWITCH_TARGETS: DeepLinkTarget[] = [
  {app: 'claude', labelZh: 'Claude Code', labelEn: 'Claude Code', endpointType: 'anthropic'},
  {app: 'claude-desktop', labelZh: 'Claude Desktop', labelEn: 'Claude Desktop', endpointType: 'anthropic', apiFormat: 'anthropic'},
  {app: 'codex', labelZh: 'Codex (Desktop / CLI)', labelEn: 'Codex (Desktop / CLI)', endpointType: 'openai'},
  {app: 'gemini', labelZh: 'Gemini CLI', labelEn: 'Gemini CLI', endpointType: 'google'},
  {app: 'opencode', labelZh: 'OpenCode', labelEn: 'OpenCode', endpointType: 'openai'},
  {app: 'pi', labelZh: 'Pi / Pi Desktop', labelEn: 'Pi / Pi Desktop', endpointType: 'openai', requiresModel: true},
  {app: 'grokbuild', labelZh: 'Grok Build', labelEn: 'Grok Build', endpointType: 'openai'},
  {app: 'hermes', labelZh: 'Hermes', labelEn: 'Hermes', endpointType: 'openai'},
];

export default function EcosystemDeck({status, routes, ccSwitchDetected}: EcosystemDeckProps) {
  const {lang} = useI18n();
  const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const [copied, setCopied] = useState('');

  const host = status?.host ?? '127.0.0.1';
  const port = status?.port ?? 18765;
  const openaiUrl = `http://${host}:${port}/v1`;
  const rootUrl = `http://${host}:${port}`;
  const fallbackModel = routes.defaultSlotId || routes.slots[0]?.slotId || 'deepseek-flash';

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(c => (c === id ? '' : c)), 1800);
  };

  const buildDeepLink = (target: DeepLinkTarget) => {
    const endpoint = target.endpointType === 'openai' ? openaiUrl : rootUrl;
    const params = new URLSearchParams({
      resource: 'provider',
      app: target.app,
      name: 'Mirage Local',
      endpoint,
      apiKey: 'mirage-local',
    });
    if (target.apiFormat) params.set('apiFormat', target.apiFormat);
    // CC Switch enforces a non-empty model parameter on Pi deep links.
    if (target.requiresModel) params.set('model', fallbackModel);
    return `ccswitch://v1/import?${params.toString()}`;
  };

  const launchDeepLink = (target: DeepLinkTarget) => {
    window.location.href = buildDeepLink(target);
  };

  const envSnippet = `# Anthropic (Claude Code)\nexport ANTHROPIC_BASE_URL="${rootUrl}"\nexport ANTHROPIC_AUTH_TOKEN="mirage-local"\n\n# OpenAI Compatible\nexport OPENAI_BASE_URL="${openaiUrl}"\nexport OPENAI_API_KEY="mirage-local"`;

  const paramRows: Array<{id: string; label: string; hint?: string; value: string}> = [
    {id: 'oai', label: L('OpenAI / Responses 入口', 'OpenAI / Responses'), hint: L('同时支持 /v1/chat/completions 与 Codex /v1/responses', 'Supports both /v1/chat/completions & Codex /v1/responses'), value: openaiUrl},
    {id: 'root', label: L('Anthropic / Google 原生入口', 'Anthropic / Google Native'), hint: L('支持 Claude Code (/v1/messages + count_tokens) 与 Gemini CLI', 'Supports Claude Code (/v1/messages + count_tokens) & Gemini CLI'), value: rootUrl},
    {id: 'key', label: L('API Key（占位符）', 'API Key (Placeholder)'), hint: L('真实密钥留在本机保险库，客户端填任意非空字符即可', 'Real keys stay in your local vault'), value: 'mirage-local'},
    ...routes.slots.map(s => ({
      id: `slot-${s.slotId}`,
      label: L('Model ID', 'Model ID'),
      hint: s.displayName && s.displayName !== s.slotId ? s.displayName : L('已开放 /v1/models 自动抓取', 'Auto-fetched via /v1/models'),
      value: s.slotId,
    })),
  ];

  return (
    <div style={{display: 'grid', gap: 14}}>
      <div className="view-heading">
        <div>
          <h2>{L('多端转发', 'Multi-Client Forwarding')}</h2>
          <p style={{margin: '4px 0 0', fontSize: 12}}>
            {L(
              '无需开启顶部 Antigravity 接管，本机网关随时独立运行；任意客户端填入下方参数即可共享防断流、多 Key 池与自动缓存。',
              'Runs standalone without Antigravity takeover. Point any local client to these loopback parameters to share Anti-Drop retries, Multi-Key Pool, and Prompt Caching.',
            )}
          </p>
        </div>
      </div>

      {/* Card 1: Clean aligned parameter table */}
      <div className="panel" style={{display: 'grid', gap: 10}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
          <strong style={{fontSize: 13.5}}>{L('本机通用接入参数', 'Universal Local Parameters')}</strong>
          <span className="mini-tag green">{L('仅限 127.0.0.1 回环 · 零污染', '127.0.0.1 Loopback Only')}</span>
        </div>

        <div className="eco-param-table">
          {paramRows.map(row => (
            <div className="eco-param-row" key={row.id}>
              <div className="eco-param-label">
                <strong>{row.label}</strong>
                {row.hint && <small className="muted">{row.hint}</small>}
              </div>
              <code className="eco-param-value">{row.value}</code>
              <button
                type="button"
                className="secondary-button eco-param-copy"
                onClick={() => copyText(row.id, row.value)}
              >
                {copied === row.id ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied === row.id ? L('已复制', 'Copied') : L('复制', 'Copy')}</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Card 2: One-click CC Switch Deep Link Bridge */}
      <div className="panel" style={{display: 'grid', gap: 12}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
          <Layers size={15} style={{color: 'var(--accent)'}} />
          <strong style={{fontSize: 13.5}}>{L('一键无感联动 CC Switch', '1-Click Bridge to CC Switch')}</strong>
          {ccSwitchDetected && <span className="mini-tag green">{L('已检测到本机 CC Switch', 'CC Switch Detected')}</span>}
        </div>

        <p style={{margin: 0, fontSize: 12}}>
          {L(
            '点击下方任意客户端，将通过 CC Switch 原生深链接（ccswitch://）直接跳转并自动预填 Mirage 入口与占位 Key，模型列表可在 CC Switch 内按需拉取或自由指定。',
            'Click any client below to open CC Switch via native deep link (ccswitch://) with Mirage URL and placeholder key pre-filled. Configure or fetch models freely inside CC Switch.',
          )}
        </p>

        <div className="eco-deeplink-grid">
          {CC_SWITCH_TARGETS.map(target => (
            <button
              key={target.app}
              type="button"
              className="secondary-button eco-deeplink-btn"
              onClick={() => launchDeepLink(target)}
            >
              <Sparkles size={13} style={{color: 'var(--accent)', flexShrink: 0}} />
              <span>{lang === 'zh' ? target.labelZh : target.labelEn}</span>
              <ExternalLink size={12} style={{marginLeft: 'auto', opacity: 0.55}} />
            </button>
          ))}
        </div>

        <details className="disclosure" style={{marginTop: 2}}>
          <summary>{L('未安装 CC Switch？查看终端环境变量速查', 'No CC Switch? View CLI environment variables')}</summary>
          <div className="disclosure-body">
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
              <small className="muted">{L('复制到终端或 ~/.zshrc 即可直接走 Mirage 本地网关', 'Paste into your terminal or ~/.zshrc')}</small>
              <button type="button" className="secondary-button" style={{padding: '4px 10px', fontSize: 11.5}} onClick={() => copyText('env', envSnippet)}>
                {copied === 'env' ? <Check size={12} /> : <Copy size={12} />} {copied === 'env' ? L('已复制', 'Copied') : L('复制全部', 'Copy all')}
              </button>
            </div>
            <pre className="eco-snippet" style={{paddingRight: 12}}>{envSnippet}</pre>
          </div>
        </details>
      </div>
    </div>
  );
}
