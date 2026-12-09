import { createPortal } from 'react-dom';
import { ArrowRight, GitBranch, Layers3, Sparkles, Stethoscope, X } from 'lucide-react';
import { useI18n } from '../i18n';

interface Props {
  onClose: () => void;
  onNavigate: (page: 'upstreams' | 'routing' | 'orchestrator' | 'capabilities') => void;
}

export default function WelcomeModal({ onClose, onNavigate }: Props) {
  const { lang } = useI18n();
  const zh = lang === 'zh';

  const jump = (page: 'upstreams' | 'routing' | 'orchestrator' | 'capabilities') => {
    onNavigate(page);
    onClose();
  };

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 580 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="cap-icon-box" style={{ width: 30, height: 30 }}>
              <Sparkles size={15} />
            </div>
            <div>
              <h3 style={{ margin: 0 }}>{zh ? '欢迎使用 Mirage · 3 步解锁全栈能力' : 'Welcome to Mirage · 3-Step Quick Guide'}</h3>
              <small className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                {zh ? '不仅热切模型，更帮第三方纯文本模型补齐 Antigravity 全部原生能力' : 'Hot-switch any model and unlock full native Antigravity capabilities'}
              </small>
            </div>
          </div>
          <button className="icon-button" aria-label={zh ? '关闭' : 'Close'} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'grid', gap: 10 }}>
          <div className="welcome-step-card">
            <span className="welcome-step-num">1</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{zh ? '一键导入或添加供应商' : 'Import or Add Providers'}</strong>
              <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
                {zh
                  ? '支持从 CC Switch、Claude Code、Codex、Gemini CLI 自动读取，或直接粘贴任意 API 文本智能识别。'
                  : 'Auto-import from CC Switch, Claude Code, Codex, Gemini CLI, or smart-paste any API config.'}
              </p>
            </div>
            <button type="button" className="secondary-button" style={{ padding: '5px 10px', fontSize: 11.5, flex: 'none' }} onClick={() => jump('upstreams')}>
              <Layers3 size={12} />
              <span>{zh ? '去供应商' : 'Providers'}</span>
              <ArrowRight size={11} />
            </button>
          </div>

          <div className="welcome-step-card highlight">
            <span className="welcome-step-num accent">2</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong>{zh ? '核心王牌：能力补齐 & 协同编排' : 'Signature Features: Capabilities & Orchestrator'}</strong>
                <span className="mini-tag green">{zh ? '强烈推荐' : 'Recommended'}</span>
              </div>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
                {zh
                  ? '让 DeepSeek / MiMo / Claude 自动具备 Web Search 联网搜索、生图软降级、思考防空转守护、直连/代理分流，以及「纯文本主脑 + 视觉/前端副模型」多脑协同。'
                  : 'Gives DeepSeek/MiMo/Claude automatic Web Search, graceful image handling, runaway-thinking guard, proxy routing, and multi-model visual/frontend synergy.'}
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button type="button" className="primary-button" style={{ padding: '5px 10px', fontSize: 11.5 }} onClick={() => jump('capabilities')}>
                  <Sparkles size={12} />
                  <span>{zh ? '查看能力补齐' : 'Open Capabilities'}</span>
                </button>
                <button type="button" className="secondary-button" style={{ padding: '5px 10px', fontSize: 11.5 }} onClick={() => jump('orchestrator')}>
                  <GitBranch size={12} />
                  <span>{zh ? '了解协同编排' : 'Open Orchestrator'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="welcome-step-card">
            <span className="welcome-step-num">3</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{zh ? '顶栏一键「开启接管」&「全局体检」' : 'One-Click Bridge & Global Health Check'}</strong>
              <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
                {zh
                  ? '接管前自动完整备份原始配置，随时可一键「恢复原生」；遇到报错或慢延迟，点顶栏「全局体检」一键定位并修复。'
                  : 'Automatically backs up original config before bridging; restore native anytime, or run Global Health Check for 1-click troubleshooting.'}
              </p>
            </div>
            <span className="mini-tag" style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Stethoscope size={11} />
              {zh ? '顶栏右上角' : 'Top-Right'}
            </span>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <span className="muted" style={{ fontSize: 11.5 }}>
            {zh ? '以后随时可在「设置」页重新打开此导览。' : 'Re-open anytime from Settings.'}
          </span>
          <button type="button" className="primary-button" onClick={onClose}>
            {zh ? '知道了，开始使用' : 'Got it, let’s go'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
