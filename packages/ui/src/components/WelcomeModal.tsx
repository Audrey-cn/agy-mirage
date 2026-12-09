import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Circle,
  GitBranch,
  Layers3,
  Minus,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { IconSparkTip } from './MirageIcons';
import { useI18n } from '../i18n';

export type OnboardingMode = 'hidden' | 'modal' | 'floating' | 'minimized';

interface Props {
  mode: OnboardingMode;
  onModeChange: (next: OnboardingMode) => void;
  onDismissForever: () => void;
  onNavigate: (page: 'upstreams' | 'routing' | 'orchestrator' | 'capabilities') => void;
  onEnableBridge: () => void;
  progress: {
    hasUpstreams: boolean;
    hasSlots: boolean;
    visitedFeatures: boolean;
    isBridged: boolean;
  };
}

export default function WelcomeModal({
  mode,
  onModeChange,
  onDismissForever,
  onNavigate,
  onEnableBridge,
  progress,
}: Props) {
  const { lang } = useI18n();
  const zh = lang === 'zh';

  if (mode === 'hidden') return null;

  const steps = [
    {
      id: 'upstreams',
      done: progress.hasUpstreams,
      title: zh ? '添加或导入供应商' : 'Add or Import Providers',
      desc: zh ? '支持 CC Switch / Claude Code / Codex 自动导入或粘贴识别' : 'Import from CC Switch, Claude Code, Codex, or smart-paste',
      cta: zh ? '去添加' : 'Open',
      run: () => {
        onNavigate('upstreams');
        if (mode === 'modal') onModeChange('floating');
      },
    },
    {
      id: 'routing',
      done: progress.hasSlots,
      title: zh ? '配置模型槽位' : 'Configure Model Slots',
      desc: zh ? '将已入库模型绑定到槽位，实时同步到 Antigravity 列表' : 'Map models to slots synced directly to Antigravity',
      cta: zh ? '去配置' : 'Open',
      run: () => {
        onNavigate('routing');
        if (mode === 'modal') onModeChange('floating');
      },
    },
    {
      id: 'capabilities',
      done: progress.visitedFeatures,
      title: zh ? '了解「能力补齐」与「协同编排」' : 'Explore Capabilities & Orchestrator',
      desc: zh ? '解锁 Web Search 联网、生图软降级、思考防空转与直连/代理分流' : 'Unlock Web Search, image fallback, Thought Guard & proxy routing',
      cta: zh ? '去看看' : 'Explore',
      run: () => {
        onNavigate('capabilities');
        if (mode === 'modal') onModeChange('floating');
      },
    },
    {
      id: 'bridge',
      done: progress.isBridged,
      title: zh ? '顶栏一键「开启接管」' : 'Enable One-Click Bridge',
      desc: zh ? '接管前自动完整备份原配置，随时可一键无损「恢复原生」' : 'Auto-backs up config; restore native anytime in one click',
      cta: zh ? '立即接管' : 'Enable',
      run: () => {
        onEnableBridge();
        if (mode === 'modal') onModeChange('floating');
      },
    },
  ];

  const doneCount = steps.filter(s => s.done).length;
  const allDone = doneCount === steps.length;
  const nextIndex = steps.findIndex(s => !s.done);

  // ── Mode 1: Minimized Bottom-Right Pill ──
  if (mode === 'minimized') {
    return createPortal(
      <button
        type="button"
        className="onboard-pill"
        onClick={() => onModeChange('floating')}
        data-tooltip={zh ? '展开新手引导进度清单' : 'Expand setup checklist'}
      >
        <IconSparkTip size={14} style={{ color: 'var(--accent)' }} />
        <span>{allDone ? (zh ? '引导已完成' : 'All Set') : (zh ? `新手进度 ${doneCount}/${steps.length}` : `Setup ${doneCount}/${steps.length}`)}</span>
        <ChevronUp size={13} />
      </button>,
      document.body,
    );
  }

  // ── Mode 2: Docked Bottom-Right Floating Checklist (Non-Blocking, Closed-Loop) ──
  if (mode === 'floating') {
    return createPortal(
      <aside className="onboard-dock" aria-label={zh ? '新手引导进度' : 'Setup Checklist'}>
        <div className="onboard-dock-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <IconSparkTip size={15} style={{ color: allDone ? '#10b981' : 'var(--accent)' }} />
            <strong style={{ fontSize: 12.5 }}>
              {allDone ? (zh ? '全部配置就绪' : 'Ready to Go') : (zh ? `新手引导 (${doneCount}/${steps.length})` : `Quick Setup (${doneCount}/${steps.length})`)}
            </strong>
          </div>
          <div style={{ display: 'flex', gap: 2 }}>
            <button type="button" className="icon-button" style={{ width: 24, height: 24 }} aria-label={zh ? '收起为胶囊' : 'Minimize'} onClick={() => onModeChange('minimized')}>
              <Minus size={13} />
            </button>
            <button type="button" className="icon-button" style={{ width: 24, height: 24 }} aria-label={zh ? '退出引导' : 'Dismiss'} onClick={onDismissForever}>
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="onboard-progress-track">
          <div className="onboard-progress-fill" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>

        <div className="onboard-dock-list">
          {steps.map((s, idx) => {
            const isCurrent = idx === nextIndex;
            return (
              <div key={s.id} className={'onboard-dock-item' + (isCurrent ? ' current' : '') + (s.done ? ' done' : '')}>
                {s.done ? (
                  <CheckCircle2 size={15} style={{ color: '#10b981', flex: 'none', marginTop: 1 }} />
                ) : (
                  <Circle size={15} style={{ color: isCurrent ? 'var(--accent)' : 'var(--muted)', flex: 'none', marginTop: 1 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: 12, textDecoration: s.done ? 'line-through' : 'none', opacity: s.done ? 0.65 : 1 }}>
                    {idx + 1}. {s.title}
                  </strong>
                  {isCurrent && <small className="muted" style={{ fontSize: 11, marginTop: 2 }}>{s.desc}</small>}
                </div>
                {!s.done && (
                  <button
                    type="button"
                    className={isCurrent ? 'primary-button' : 'secondary-button'}
                    style={{ padding: '3px 8px', fontSize: 11, flex: 'none' }}
                    onClick={s.run}
                  >
                    <span>{s.cta}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {allDone && (
          <div className="onboard-dock-foot">
            <button type="button" className="primary-button" style={{ width: '100%', justifyContent: 'center', fontSize: 12 }} onClick={onDismissForever}>
              {zh ? '完成并收起引导' : 'Finish & Close Guide'}
            </button>
          </div>
        )}
      </aside>,
      document.body,
    );
  }

  // ── Mode 3: Initial Centered Welcome Modal (Docks to Floating Checklist on Action) ──
  return createPortal(
    <div className="modal-backdrop" onClick={() => onModeChange('floating')}>
      <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 580 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="cap-icon-box" style={{ width: 30, height: 30 }}>
              <Sparkles size={15} />
            </div>
            <div>
              <h3 style={{ margin: 0 }}>{zh ? '欢迎使用 Mirage · 4 步闭环上手' : 'Welcome to Mirage · 4-Step Setup'}</h3>
              <small className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                {zh ? '点击任意步骤后，导览会自动收拢到右下角并实时同步完成进度' : 'Clicking a step docks this guide to the bottom-right and tracks progress automatically'}
              </small>
            </div>
          </div>
          <button className="icon-button" aria-label={zh ? '关闭' : 'Close'} onClick={onDismissForever}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'grid', gap: 10 }}>
          <div className="welcome-step-card">
            <span className="welcome-step-num">{progress.hasUpstreams ? '✓' : '1'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{zh ? '一键导入供应商 & 配置模型槽位' : 'Import Providers & Model Slots'}</strong>
              <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
                {zh
                  ? '支持从 CC Switch、Claude Code、Codex、Gemini CLI 自动读取，或直接粘贴任意 API 文本智能识别。'
                  : 'Auto-import from CC Switch, Claude Code, Codex, Gemini CLI, or smart-paste any API config.'}
              </p>
            </div>
            <button type="button" className="secondary-button" style={{ padding: '5px 10px', fontSize: 11.5, flex: 'none' }} onClick={steps[0]!.run}>
              <Layers3 size={12} />
              <span>{zh ? '去供应商' : 'Providers'}</span>
              <ArrowRight size={11} />
            </button>
          </div>

          <div className="welcome-step-card highlight">
            <span className="welcome-step-num accent">{progress.visitedFeatures ? '✓' : '2'}</span>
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
                <button type="button" className="primary-button" style={{ padding: '5px 10px', fontSize: 11.5 }} onClick={steps[2]!.run}>
                  <Sparkles size={12} />
                  <span>{zh ? '查看能力补齐' : 'Open Capabilities'}</span>
                </button>
                <button type="button" className="secondary-button" style={{ padding: '5px 10px', fontSize: 11.5 }} onClick={() => { onNavigate('orchestrator'); onModeChange('floating'); }}>
                  <GitBranch size={12} />
                  <span>{zh ? '了解协同编排' : 'Open Orchestrator'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="welcome-step-card">
            <span className="welcome-step-num">{progress.isBridged ? '✓' : '3'}</span>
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
          <button type="button" className="text-button" onClick={onDismissForever}>
            {zh ? '暂不需要，直接跳过' : 'Skip guide'}
          </button>
          <button type="button" className="primary-button" onClick={() => onModeChange('floating')}>
            {zh ? '开始按步骤配置 →' : 'Start Guided Setup →'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
