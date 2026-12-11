import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Box,
  Check,
  Ellipsis,
  Clock3,
  CornerDownRight,
  GripVertical,
  Image,
  Layers,
  Pencil,
  Radio,
  Shield,
  Trash2,
  Zap,
} from 'lucide-react';
import { useI18n, fill } from '../i18n';
import type { Routes, Slot, Upstream, RecordEntry } from '../api/client';
import { auxiliaryRoles, isGroup } from '../orchestration';
import { Prompt } from './Workspace';

export function recentMedian(records: RecordEntry[], slot: Slot, now: number) {
  const target = slot.targets[0];
  const values = records
    .filter(
      (r) =>
        r.slotId === slot.slotId &&
        r.upstreamId === target?.upstreamId &&
        r.targetModel === target?.model &&
        Date.parse(r.timestamp) <= now &&
        r.statusCode >= 200 &&
        r.statusCode < 300 &&
        r.ttfbMs != null &&
        Date.parse(r.timestamp) >= now - 300000,
    )
    .map((r) => r.ttfbMs!)
    .sort((a, b) => a - b);
  const n = values.length;
  return n ? Math.round((values[Math.floor((n - 1) / 2)]! + values[Math.floor(n / 2)]!) / 2) : null;
}
export function RouteWorkbench({
  routes,
  upstreams,
  records,
  edit,
  remove,
  reorder,
  run,
  setDefault,
  choose,
  testing,
  inspect,
  selectedSlot,
  selectSlot,
  groups,
  probeGroup,
}: {
  routes: Routes;
  upstreams: Upstream[];
  records: RecordEntry[];
  edit: (s: Slot) => void;
  remove: (s: Slot) => void;
  reorder: (from: string, to: string) => void;
  run: (s: Slot) => void;
  setDefault: (s: Slot) => void;
  choose: (slot: Slot, id: string) => Promise<void>;
  testing: boolean;
  inspect: (r: RecordEntry) => void;
  selectedSlot: string;
  groups: boolean;
  probeGroup: (s: Slot) => void;
  selectSlot: (id: string) => void;
}) {
  const { lang, t } = useI18n(),
    zh = lang === 'zh';
  const id = selectedSlot || routes.defaultSlotId,
    pick = selectSlot,
    [drag, start] = useState(''),
    [over, hover] = useState('');
  const [question, ask] = useState<'test' | 'group' | 'remove' | null>(null),
    [saving, setSaving] = useState(false);
  const slots = groups ? routes.slots.filter(isGroup) : routes.slots,
    s = slots.find((v) => v.slotId === id) ?? slots[0];
  const provider = (key?: string) => upstreams.find((u) => u.id === key);
  const [more, setMore] = useState('');
  if (!s)
    return (
      <div className="empty-work">
        <Layers size={32} />
        <h2>{groups ? t.orchestrator.createFirst : zh ? '创建第一条路由' : 'Create your first route'}</h2>
        <p>
          {upstreams.length
            ? zh
              ? '选择供应商和模型，按需添加备援。'
              : 'Choose a provider and model, then add optional backups.'
            : zh
              ? '先连接一个供应商，再选择模型。'
              : 'Connect a provider before choosing a model.'}
        </p>
      </div>
    );
  const target = s.targets[0],
    primary = provider(target?.upstreamId),
    index = slots.indexOf(s);
  const valid = upstreams.filter(
    (u) => u.enabled && (s.targets.some((x) => x.upstreamId === u.id) || u.defaultModel === target?.model),
  );
  const last = records.find(
    (r) => r.slotId === s.slotId && r.upstreamId === primary?.id && r.targetModel === target?.model,
  );
  const shift = (step: number) => reorder(s.slotId, slots[index + step]!.slotId);
  const now = Date.now();
  const medians = slots.map((v) => recentMedian(records, v, now));
  const hasLatency = medians.some((ms) => ms !== null);
  const roles = auxiliaryRoles(s);
  return (
    <div className="work-grid">
      <div className="ordered-list">
        <div className="work-label">
          <span>
            {groups
              ? zh
                ? '每个编排占一个模型槽位'
                : 'Each group uses one model slot'
              : zh
                ? 'Antigravity 显示顺序'
                : 'Antigravity display order'}
          </span>
          {!groups && (
            <div>
              {[-1, 1].map((v) => (
                <button
                  key={v}
                  className="icon-button"
                  disabled={!slots[index + v]}
                  onClick={() => shift(v)}
                  aria-label={v < 0 ? (zh ? '上移' : 'Move up') : zh ? '下移' : 'Move down'}
                >
                  {v < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                </button>
              ))}
            </div>
          )}
        </div>
        {slots.map((v, i) => {
          const a = v.targets[0],
            ms = medians[i] ?? null,
            Icon = isGroup(v) ? Layers : Box;
          return (
            <button
              key={v.slotId}
              data-slot={v.slotId}
              className={'work-row' + (over === v.slotId ? ' over' : '')}
              aria-pressed={v === s}
              onClick={() => pick(v.slotId)}
              title={v.displayName + ' · ' + (a?.model || v.slotId)}
              onDragStart={(e) => {
                start(v.slotId);
                e.dataTransfer.setData('text/plain', v.slotId);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                hover(v.slotId);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) {
                  pick(drag);
                  reorder(drag, v.slotId);
                }
                hover('');
              }}
              onDragEnd={() => {
                start('');
                hover('');
              }}
            >
              {!groups && (
                <span draggable className="gripper">
                  <GripVertical size={15} />
                </span>
              )}
              <span className={'route-tile' + (isGroup(v) ? ' tint2' : '')}>
                <Icon size={19} />
              </span>
              <span className="work-name">
                <span className="slot-title">
                  <strong>{v.displayName}</strong>
                  {routes.defaultSlotId === v.slotId && <em>{zh ? '默认' : 'Default'}</em>}
                </span>
                <small>
                  {a?.model || v.slotId} · {provider(a?.upstreamId)?.name || t.routing.noUpstream}
                </small>
                {groups && auxiliaryRoles(v).length > 0 && (
                  <small className="role-summary">
                    {auxiliaryRoles(v)
                      .map(
                        (r) =>
                          (r.label || t.v23.roleKinds[r.kind]) +
                          ' · ' +
                          (r.target.model || provider(r.target.upstreamId)?.name || '—'),
                      )
                      .join('　')}
                  </small>
                )}
              </span>
              {hasLatency && <span className="latency">{ms === null ? '—' : ms + ' ms'}</span>}
            </button>
          );
        })}
        {hasLatency && (
          <div className="work-note">
            <Clock3 size={14} />
            {zh ? '近 5 分钟首字节延迟中位数' : 'Median time to first byte · last 5 min'}
          </div>
        )}
      </div>
      <section className="route-detail">
        <div className="work-label">
          <h2>{s.displayName}</h2>
          <div className="detail-tools">
            <button className="secondary-button edit-route" onClick={() => edit(s)}>
              <Pencil size={14} />
              {zh ? '编辑' : 'Edit'}
            </button>
            <div
              className="more-actions"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setMore('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setMore('');
                  e.currentTarget.querySelector('button')?.focus();
                }
              }}
            >
              <button
                className="icon-button"
                aria-label={zh ? '更多操作' : 'More actions'}
                aria-expanded={more === s.slotId}
                onClick={() => setMore(more === s.slotId ? '' : s.slotId)}
              >
                <Ellipsis size={16} />
              </button>
              {more === s.slotId && (
                <button
                  className="delete-action"
                  onClick={() => {
                    setMore('');
                    ask('remove');
                  }}
                >
                  <Trash2 size={14} />
                  {isGroup(s) ? t.orchestrator.delete : zh ? '删除槽位' : 'Delete slot'}
                </button>
              )}
            </div>
          </div>
        </div>
        <div>
          <small>{isGroup(s) ? t.orchestrator.roles.orchestrator : zh ? '上游模型' : 'Upstream model'}</small>
          <strong>{target?.model || s.slotId}</strong>
        </div>
        <label>
          <span className="work-label">
            {zh ? '主供应商' : 'Primary provider'}
            <small>{zh ? '切换后下次请求生效' : 'Applies to next request'}</small>
          </span>
          <select
            disabled={saving || !target}
            value={primary?.id ?? ''}
            onChange={async (e) => {
              setSaving(true);
              try {
                await choose(s, e.target.value);
              } finally {
                setSaving(false);
              }
            }}
          >
            {!valid.some((u) => u.id === primary?.id) && (
              <option value={primary?.id ?? ''} disabled>
                {primary?.name || t.routing.noUpstream}
              </option>
            )}
            {valid.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {s.targets.find((x) => x.upstreamId === u.id)?.model &&
                s.targets.find((x) => x.upstreamId === u.id)?.model !== target?.model
                  ? ' · ' + s.targets.find((x) => x.upstreamId === u.id)?.model
                  : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="work-label">
          <small>{zh ? '自动备援' : 'Fallback'}</small>
          <span className="fallback">
            {s.targets.length > 1 ? (
              <>
                <CornerDownRight size={14} />
                {provider(s.targets[1]?.upstreamId)?.name ?? s.targets[1]?.upstreamId}
                {s.targets.length > 2 ? ' +' + (s.targets.length - 2) : ''}
              </>
            ) : zh ? (
              '未设置'
            ) : (
              'None'
            )}
          </span>
        </div>
        {isGroup(s) && (
          <div className="role-map">
            {!roles.length && (
              <small>{zh ? '暂无辅助位，点击编辑添加' : 'Edit to add auxiliary roles'}</small>
            )}
            {roles.map((r) => (
              <div className="work-label" key={r.id}>
                <small>
                  {r.label || t.v23.roleKinds[r.kind]}
                  {r.kind === 'vision' && r.visionMode === 'relay' && (zh ? ' · 接力' : ' · Relay')}
                </small>
                <span title={provider(r.target.upstreamId)?.name}>
                  {r.target.model || provider(r.target.upstreamId)?.name || '—'}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="route-caps">
          {s.supportsImages && (
            <span data-tooltip={t.routing.imagesOn}>
              <Image size={14} />
              {zh ? '视觉' : 'Vision'}
            </span>
          )}
          {s.supportsThinking && (
            <span data-tooltip={fill(t.routing.effortCount, { n: s.effortVariants?.length || 0 })}>
              <Brain size={14} />
              {zh ? '思考' : 'Thinking'}
            </span>
          )}
          {s.targets.length > 1 && (
            <span data-tooltip={fill(t.routing.failoverCount, { n: s.targets.length - 1 })}>
              <Shield size={14} />
              {zh ? '备援' : 'Fallback'}
            </span>
          )}
        </div>
        {last && (
          <button className="text-button inspect-request" onClick={() => inspect(last)}>
            {zh ? '查看请求详情' : 'View request details'} ·{' '}
            {new Date(last.timestamp).toLocaleTimeString(zh ? 'zh-CN' : 'en-US')}
          </button>
        )}
        <div className="work-label latest">
          <span>
            {!primary?.enabled
              ? zh
                ? '供应商不可用'
                : 'Provider unavailable'
              : !last
                ? zh
                  ? '暂无请求记录'
                  : 'No requests yet'
                : (zh ? '上次请求' : 'Last request') + ' · HTTP ' + last.statusCode}
          </span>
        </div>
        <div className="route-actions">
          {isGroup(s) && (
            <button className="secondary-button test-group" disabled={testing} onClick={() => ask('group')}>
              <Zap size={14} />
              {zh ? '测试协同链路' : 'Test group'}
            </button>
          )}
          <button
            className="secondary-button test-route"
            disabled={testing || !primary?.enabled}
            onClick={() => ask('test')}
          >
            <Radio size={15} />
            {zh ? '测试此路由' : 'Test route'}
          </button>
          {routes.defaultSlotId !== s.slotId && (
            <button className="text-button" onClick={() => setDefault(s)}>
              <Check size={14} />
              {zh ? '设为默认' : 'Set as default'}
            </button>
          )}
        </div>
      </section>
      {question && (
        <Prompt title={s.displayName} close={() => ask(null)}>
          <p>
            {question === 'group'
              ? zh
                ? '将逐一测试主脑和各辅助模型，可能产生多次调用费用。'
                : 'Testing every model may incur multiple charges.'
              : question === 'test'
                ? zh
                  ? '将发送实际测试请求，可能产生少量费用。'
                  : 'A live request will be sent and may incur charges.'
                : zh
                  ? '将从模型列表中移除此路由。'
                  : 'Remove this route from the model list?'}
          </p>
          <button
            className="primary-button"
            onClick={() => {
              question === 'group' ? probeGroup(s) : question === 'test' ? run(s) : remove(s);
              ask(null);
            }}
          >
            {question !== 'remove' ? (zh ? '开始测试' : 'Run test') : zh ? '确认删除' : 'Delete route'}
          </button>
        </Prompt>
      )}
    </div>
  );
}
