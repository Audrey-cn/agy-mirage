import { useEffect, useRef, type ReactNode } from 'react';
import {
  Activity,
  Blocks,
  Cable,
  ChevronRight,
  Languages,
  Moon,
  Plus,
  Server,
  Settings2,
  Stethoscope,
  Sun,
  Waypoints,
  X,
} from 'lucide-react';
import { MirageLogo } from './MirageLogo';
import { gatewayHost, gatewayLabel } from '../gateway-state';
import { useI18n, type Lang } from '../i18n';
import type { Takeover, Routes } from '../api/client';

const navigation = [
  ['routing', Waypoints, '模型路由', 'Model routing'],
  ['upstreams', Server, '供应商', 'Providers'],
  ['inspector', Activity, '请求记录', 'Requests'],
  ['capabilities', Blocks, '扩展能力', 'Capabilities'],
  ['ecosystem', Cable, '客户端接入', 'Clients'],
  ['settings', Settings2, '设置', 'Settings'],
] as const;
export type Page = (typeof navigation)[number][0] | 'orchestrator';
export function Workspace({
  page,
  setPage,
  port,
  lang,
  setLang,
  theme,
  setTheme,
  issue,
  diagnose,
  children,
  mac,
  notice,
  feedback,
  onTray,
  hasUpdate,
}: {
  page: Page;
  setPage: (p: Page) => void;
  port?: number;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: string;
  setTheme: (s: string) => void;
  issue: boolean;
  diagnose: () => void;
  children: ReactNode;
  mac: boolean;
  notice: ReactNode;
  feedback?: ReactNode;
  onTray?: () => void;
  hasUpdate?: boolean;
}) {
  const zh = lang === 'zh',
    dark = theme === 'dark',
    current = page === 'orchestrator' ? 'routing' : page;
  const item = navigation.find((x) => x[0] === current)!;
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [page]);
  const button = ([id, Icon, cn, en]: (typeof navigation)[number]) => (
    <button
      key={id}
      type="button"
      data-page={id}
      aria-current={current === id ? 'page' : undefined}
      onClick={() => setPage(id)}
    >
      <Icon size={17} />
      {zh ? cn : en}
      {id === 'settings' && hasUpdate && (
        <span
          aria-label={zh ? '有新版本可用' : 'Update available'}
          style={{
            marginLeft: 'auto',
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: 'var(--accent)',
            boxShadow: '0 0 0 2px color-mix(in srgb, var(--accent) 25%, transparent)',
            flex: 'none',
          }}
        />
      )}
    </button>
  );
  return (
    <div className={'workspace' + (mac ? ' mac' : '')}>
      <aside className="rail">
        <div className="rail-brand drag-region">
          <MirageLogo size={37} />
          Mirage
        </div>
        <nav aria-label={zh ? '控制台' : 'Console'}>
          <small>{zh ? '工作区' : 'Workspace'}</small>
          {navigation.slice(0, 3).map(button)}
          <small>{zh ? '集成' : 'Integrations'}</small>
          {navigation.slice(3, 5).map(button)}
          <div className="rail-space" />
          {button(navigation[5])}
        </nav>
        <div className="rail-status">
          <i className={'signal ' + (!port ? 'inactive' : '')} />
          <div>
            {port ? (zh ? '本机网关在线' : 'Gateway online') : zh ? '网关未连接' : 'Disconnected'}
            <small>{port ? '127.0.0.1:' + port : 'Mirage'}</small>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="deskbar drag-region">
          <span>Mirage</span>
          <ChevronRight size={14} />
          <strong>{zh ? item[2] : item[3]}</strong>
          {notice}
          {port && (
            <button className="diag-trigger" onClick={diagnose}>
              <Stethoscope size={16} />
              {zh ? '体检' : 'Health'}
              {issue && <i className="signal caution" />}
            </button>
          )}
          {onTray && (
            <button className="tray-trigger" onClick={onTray}>
              {zh ? '托盘' : 'Tray'}
            </button>
          )}
          <div className="bar-line" />
          <button
            className="language"
            aria-label={zh ? 'Switch to English' : '切换到中文'}
            onClick={() => setLang(zh ? 'en' : 'zh')}
          >
            <Languages size={16} />
            {zh ? 'EN' : '中文'}
          </button>
          <button
            className="appearance"
            aria-label={dark ? (zh ? '切换浅色' : 'Light mode') : zh ? '切换深色' : 'Dark mode'}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </header>
        <div className="workspace-feedback">{feedback}</div>
        <main ref={main}>
          <div className="desk-content">{children}</div>
        </main>
      </div>
    </div>
  );
}

function Wave() {
  return (
    <svg
      className="gateway-wave"
      viewBox="0 0 560 110"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ir">
          <stop stopColor="#3b82ff" />
          <stop offset=".45" stopColor="#78cfff" />
          <stop offset="1" stopColor="#a68cfd" />
        </linearGradient>
      </defs>
      {Array.from({ length: 25 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${60 + i} C155 ${130 - i * 4} 194 ${-65 + i * 4} 314 ${58 + i * 1.8} S440 ${90 - i * 5} 560 ${40 + i * 3}`}
          stroke="url(#ir)"
          opacity={0.16 + i * 0.013}
        />
      ))}
    </svg>
  );
}

export function RouteHeader({
  state,
  busy,
  toggle,
  routes,
  groups,
  change,
  create,
}: {
  state: Takeover | null;
  busy: boolean;
  toggle: () => void;
  routes: Routes;
  groups: boolean;
  change: (v: boolean) => void;
  create: () => void;
}) {
  const { lang } = useI18n(),
    zh = lang === 'zh',
    bridged = state?.status === 'bridged';
  const count = routes.slots.filter((s) => s.kind === 'orchestrator' || s.synergy?.enabled).length;
  return (
    <>
      <div className="routing-heading">
        <h1>{zh ? '模型路由' : 'Model routing'}</h1>
        <button className="primary-button new-route" onClick={create}>
          <Plus size={16} />
          {groups ? (zh ? '新建编排' : 'New group') : zh ? '新建路由' : 'New route'}
        </button>
      </div>
      <div className="gateway-panel">
        <Wave />
        <div className="gateway-info">
          <div
            className={
              'gateway-state' + (state?.configInvalid || state?.status === 'external_drift' ? ' warning' : '')
            }
          >
            <i className="signal" />
            Antigravity · {zh ? '当前配置' : 'Configuration'}
          </div>
          <h2 className="gateway-title">{gatewayLabel(state, lang)}</h2>
          <small>
            {[
              gatewayHost(state),
              zh ? routes.slots.length + ' 个模型槽位' : routes.slots.length + ' model slots',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        <button
          className="secondary-button bridge-action"
          disabled={busy || state?.configInvalid || !state}
          onClick={toggle}
        >
          {bridged ? (zh ? '恢复配置…' : 'Restore…') : zh ? '开启接管…' : 'Enable bridge…'}
        </button>
      </div>
      <div className="route-tabs" role="group" aria-label={zh ? '路由视图' : 'Route views'}>
        <button aria-pressed={!groups} onClick={() => change(false)}>
          {zh ? '模型槽位' : 'Model slots'} <span>{routes.slots.length}</span>
        </button>
        <button aria-pressed={groups} onClick={() => change(true)}>
          {zh ? '协同编排' : 'Orchestration'} <span>{count}</span>
        </button>
      </div>
    </>
  );
}

export function Prompt({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="workspace-dialog"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <div className="routing-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label={t.modal.close} onClick={close}>
            <X size={16} />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
