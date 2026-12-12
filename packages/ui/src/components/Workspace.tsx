import { useEffect, useRef, type ReactNode } from 'react';
import { Activity, TriangleAlert, Blocks, Cable, Plus, Server, Settings2, Stethoscope, Waypoints, X } from 'lucide-react';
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
  issue,
  diagnose,
  children,
  mac,
  notice,
  feedback,
  hasUpdate,
}: {
  page: Page;
  setPage: (p: Page) => void;
  port?: number;
  lang: Lang;
  issue: boolean;
  diagnose: () => void;
  children: ReactNode;
  mac: boolean;
  notice: ReactNode;
  feedback?: ReactNode;
  hasUpdate?: boolean;
}) {
  const zh = lang === 'zh',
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
          <h1>{zh ? item[2] : item[3]}</h1>
          {notice}
          {port && (
            <button className="diag-trigger" onClick={diagnose}>
              <Stethoscope size={16} />
              {zh ? '体检' : 'Health'}
              {issue && <i className="signal caution" />}
            </button>
          )}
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
  hasProviders = true,
  change,
  create,
}: {
  state: Takeover | null;
  busy: boolean;
  toggle: () => void;
  routes: Routes;
  groups: boolean;
  hasProviders?: boolean;
  change: (v: boolean) => void;
  create: () => void;
}) {
  const { lang } = useI18n(),
    zh = lang === 'zh',
    bridged = state?.status === 'bridged',
    attention = state?.configInvalid || state?.status === 'external_drift';
  const count = routes.slots.filter((s) => s.kind === 'orchestrator' || s.synergy?.enabled).length;
  return (
    <>
      <div className="gateway-panel">
        <Wave />
        <div className="gateway-info" data-attention={attention || undefined}>
          <h2 className="gateway-title">
            {attention && <TriangleAlert size={18} aria-hidden="true" />}
            {gatewayLabel(state, lang)}
          </h2>
          <small>
            {gatewayHost(state) ||
              (state?.configInvalid
                ? zh
                  ? '请检查配置或恢复备份'
                  : 'Check the configuration or restore a backup'
                : !routes.slots.length
                  ? zh
                    ? '请先创建模型槽位'
                    : 'Create a model slot first'
                  : !state
                    ? zh
                      ? '正在读取 Antigravity 配置'
                      : 'Reading Antigravity configuration'
                    : bridged
                      ? zh
                        ? 'Antigravity 通过本机网关连接'
                        : 'Antigravity uses the local gateway'
                      : zh
                        ? 'Antigravity 暂未使用 Mirage 路由'
                        : 'Antigravity is not using Mirage routes')}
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
      <div className="route-toolbar">
        <div className="route-tabs" role="group" aria-label={zh ? '路由视图' : 'Route views'}>
          <button aria-pressed={!groups} onClick={() => change(false)}>
            {zh ? '模型槽位' : 'Model slots'} <span>{routes.slots.length}</span>
          </button>
          <button aria-pressed={groups} onClick={() => change(true)}>
            {zh ? '协同编排' : 'Orchestration'} <span>{count}</span>
          </button>
        </div>
        <button className="primary-button new-route" onClick={create}>
          <Plus size={16} />
          {!hasProviders
            ? zh
              ? '添加供应商'
              : 'Add provider'
            : groups
              ? zh
                ? '新建编排'
                : 'New group'
              : zh
                ? '新建路由'
                : 'New route'}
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
