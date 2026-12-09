import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Brain,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Code2,
  CornerDownRight,
  GripVertical,
  Image,
  Layers,
  MessageCircle,
  Pencil,
  Radio,
  Shield,
  Trash2,
  Zap,
} from 'lucide-react';
import { useI18n, fill } from '../i18n';
import type { Routes, Slot, Upstream, RecordEntry } from '../api/client';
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
  create,
  addProvider,
  inspect,
  selectedSlot,
  selectSlot,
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
  create: () => void;
  addProvider: () => void;
  inspect: (r: RecordEntry) => void;
  selectedSlot: string;
  selectSlot: (id: string) => void;
}) {
  const { lang, t } = useI18n(),
    zh = lang === 'zh';
  const id = selectedSlot || routes.defaultSlotId,
    pick = selectSlot,
    [drag, start] = useState(''),
    [over, hover] = useState('');
  const [question, ask] = useState<'test' | 'remove' | null>(null),
    [saving, setSaving] = useState(false);
  const slots = routes.slots,
    s = slots.find((v) => v.slotId === id) ?? slots[0];
  const provider = (key?: string) => upstreams.find((u) => u.id === key);
  const group = (v: Slot) => v.kind === 'orchestrator' || v.synergy?.enabled;
  if (!s)
    return (
      <div className="empty-work">
        <Layers size={32} />
        <h2>{zh ? '创建第一条路由' : 'Create your first route'}</h2>
        <p>
          {upstreams.length
            ? zh
              ? '选择供应商和模型，按需添加备援。'
              : 'Choose a provider and model, then add optional backups.'
            : zh
              ? '先连接一个供应商，再选择模型。'
              : 'Connect a provider before choosing a model.'}
        </p>
        <button className="secondary-button" onClick={upstreams.length ? create : addProvider}>
          {upstreams.length ? (zh ? '选择模型' : 'Choose model') : zh ? '添加供应商' : 'Add provider'}
        </button>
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
  return (
    <div className="work-grid">
      <div className="ordered-list">
        <div className="work-label">
          <span>{zh ? 'Antigravity 显示顺序' : 'Antigravity display order'}</span>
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
        </div>
        {slots.map((v, i) => {
          const a = v.targets[0],
            ms = recentMedian(records, v, now),
            Icon = group(v) ? Layers : [MessageCircle, Code2, BookOpen, Zap][i % 4]!;
          return (
            <button
              key={v.slotId}
              data-slot={v.slotId}
              className={'work-row' + (over === v.slotId ? ' over' : '')}
              aria-pressed={v === s}
              onClick={() => pick(v.slotId)}
              draggable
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
              <GripVertical className="gripper" size={15} />
              <span className={'route-tile tint' + (i % 4)}>
                <Icon size={19} />
              </span>
              <span className="work-name">
                <strong>{v.displayName}</strong>
                {routes.defaultSlotId === v.slotId && <em>{zh ? '默认' : 'Default'}</em>}
                <small>
                  {a?.model || v.slotId} · {provider(a?.upstreamId)?.name || t.routing.noUpstream}
                </small>
              </span>
              <span className="latency">{ms === null ? '—' : ms + ' ms'}</span>
              <ChevronRight size={15} />
            </button>
          );
        })}
        <div className="work-note">
          <Clock3 size={14} />
          {zh ? '近 5 分钟首字节延迟中位数' : 'Median time to first byte · last 5 min'}
        </div>
      </div>
      <section className="route-detail">
        <div className="work-label">
          <h2>{s.displayName}</h2>
          <button className="secondary-button edit-route" onClick={() => edit(s)}>
            <Pencil size={14} />
            {zh ? '编辑' : 'Edit'}
          </button>
        </div>
        <div>
          <small>{zh ? '上游模型' : 'Upstream model'}</small>
          <strong>{target?.model || s.slotId}</strong>
        </div>
        <label>
          {zh ? '主供应商' : 'Primary provider'}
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
          <button
            className="icon-button danger"
            aria-label={zh ? '删除槽位' : 'Delete slot'}
            onClick={() => ask('remove')}
          >
            <Trash2 size={15} />
          </button>
        </div>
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
      </section>
      {question && (
        <Prompt title={s.displayName} close={() => ask(null)}>
          <p>
            {question === 'test'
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
              question === 'test' ? run(s) : remove(s);
              ask(null);
            }}
          >
            {question === 'test' ? (zh ? '开始测试' : 'Run test') : zh ? '确认删除' : 'Delete route'}
          </button>
        </Prompt>
      )}
    </div>
  );
}
