import {Activity, ExternalLink} from 'lucide-react';
import type {RecordEntry, Routes, Takeover, Upstream} from '../api/client';
import {getDict, useLang, type Lang} from '../i18n';

const trayZeroGLogo = (
  <svg viewBox="0 0 64 64" width="28" height="28" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="tray-sq" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0b1d2e" />
        <stop offset="100%" stopColor="#0a0d14" />
      </linearGradient>
      <radialGradient id="tray-orb" cx="38%" cy="32%" r="65%">
        <stop offset="0%" stopColor="#E0F2FE" />
        <stop offset="45%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#0284C7" />
      </radialGradient>
      <linearGradient id="tray-arc" x1="10" y1="44" x2="54" y2="44" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" stopOpacity=".18" />
        <stop offset="50%" stopColor="#67E8F9" />
        <stop offset="100%" stopColor="#34D399" stopOpacity=".22" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#tray-sq)" stroke="rgba(56,189,248,.38)" strokeWidth="1.5" />
    <circle cx="32" cy="25" r="11" fill="url(#tray-orb)" />
    <circle cx="46" cy="18" r="3.2" fill="#34D399" />
    <path d="M11 45C19 37.5 45 37.5 53 45" stroke="url(#tray-arc)" strokeWidth="3.2" strokeLinecap="round" />
    <path d="M17 50C24 45.2 40 45.2 47 50" stroke="url(#tray-arc)" strokeWidth="1.8" strokeLinecap="round" opacity=".6" />
  </svg>
);

export interface TrayPopoverProps {
  routes: Routes;
  upstreams: Upstream[];
  records: RecordEntry[];
  takeover: Takeover | null;
  port?: number;
  save: (r: Routes) => Promise<void>;
  restore?: () => void;
  onToggleTakeover?: () => void;
  switching?: boolean;
  lang?: Lang;
}

export default function TrayPopover({
  routes,
  upstreams,
  records,
  takeover,
  port,
  save,
  restore,
  onToggleTakeover,
  switching,
  lang,
}: TrayPopoverProps) {
  const contextLang = useLang();
  const activeLang = lang ?? contextLang;
  const t = getDict(activeLang);
  const L = (zh: string, en: string) => (activeLang === 'zh' ? zh : en);
  const bridged = takeover?.status === 'bridged';
  const recent = records.filter(r => Date.now() - new Date(r.timestamp).getTime() < 300_000);
  const tt = recent.filter(r => r.ttfbMs !== undefined);
  const toggleAction = onToggleTakeover ?? restore;

  return (
    <div className="tray">
      <header className="tray-header drag-region">
        <div className="brand-mark brand-mark-raw" style={{width: 28, height: 28}}>
          {bridged ? trayZeroGLogo : <img className="official-emblem-img" src="./assets/antigravity-icon.png" alt="Antigravity" width="26" height="26" style={{width: 26, height: 26}} />}
        </div>
        <div>
          <strong>
            {bridged ? 'Mirage' : 'Antigravity'} <span className="success">● {t.tray.running}</span>
          </strong>
          <small className="brand-tag">{bridged ? L('幻影网关已接管', 'Mirage gateway active') : L('官方原生态', 'Official direct')}</small>
        </div>
        <span className="tray-port">:{port || '—'}</span>
      </header>
      <div className="tray-body">
        <div className="section-heading">
          <h3>{t.tray.slots}</h3>
          <span className="mini-tag green">{t.tray.instant}</span>
        </div>
        <div className="tray-slots">
          {routes.slots.map(s => (
            <div className="tray-slot" key={s.slotId}>
              <div>
                <strong>{s.displayName}</strong>
                <small>{s.targets[0]?.model || s.slotId}</small>
              </div>
              <select
                aria-label={`${s.displayName} ${t.tray.primaryUpstream}`}
                value={s.targets[0]?.upstreamId || ''}
                onChange={e => {
                  const nextId = e.target.value;
                  const upstream = upstreams.find(u => u.id === nextId);
                  const existing = s.targets.find(x => x.upstreamId === nextId);
                  const target = existing || {
                    upstreamId: nextId,
                    model: upstream?.defaultModel || s.targets[0]?.model || s.slotId,
                  };
                  void save({
                    ...routes,
                    slots: routes.slots.map(x =>
                      x === s ? {...s, targets: [target, ...s.targets.filter(y => y.upstreamId !== target.upstreamId)]} : x,
                    ),
                  });
                }}
              >
                <option value="" disabled>
                  {t.tray.selectUpstream}
                </option>
                {upstreams
                  .filter(u => u.enabled)
                  .map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </div>
          ))}
          {!routes.slots.length && <p className="muted">{t.tray.noSlots}</p>}
        </div>
      </div>
      <div className="tray-footer">
        <div className="tray-metrics">
          <span>
            <Activity size={13} /> {t.tray.last5min}
          </span>
          <strong>
            {recent.length} <small>{t.tray.requests}</small>
          </strong>
          <strong>
            {tt.length ? Math.round(tt.reduce((a, r) => a + (r.ttfbMs || 0), 0) / tt.length) : '—'}{' '}
            <small>{t.tray.ttft}</small>
          </strong>
          <strong>
            {recent.reduce((a, r) => a + r.sanitizations.length, 0)} <small>{t.tray.sanitizations}</small>
          </strong>
        </div>
        <div className="tray-actions" style={{alignItems: 'center'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0}}>
            <button
              type="button"
              role="switch"
              aria-checked={bridged}
              aria-label={t.v23.takeoverTitle}
              className={'pill-switch ' + (bridged ? 'on' : '')}
              disabled={switching || !toggleAction}
              onClick={() => toggleAction?.()}
            />
            <span style={{fontSize: 11, fontWeight: 600, color: bridged ? 'var(--text)' : 'var(--muted)'}}>
              {bridged ? L('已接管', 'Bridged') : L('未接管', 'Official')}
            </span>
          </div>
          <button
            className="primary-button"
            style={{flex: 'none'}}
            onClick={() => window.mirageDesktop?.openDeck() ?? window.open(location.pathname, '_blank')}
          >
            <ExternalLink size={14} /> {t.tray.openDeck}
          </button>
        </div>
      </div>
    </div>
  );
}
