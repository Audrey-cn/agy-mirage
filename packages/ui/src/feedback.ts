import type { RecordEntry } from './api/client';

export function failureHint(code: number, lang: string) {
  const zh = lang === 'zh';
  switch (code) {
    case 401:
    case 403:
      return zh ? '检查供应商密钥和模型权限' : 'Check provider credentials and model access';
    case 402:
      return zh ? '检查账户余额或切换供应商' : 'Check credit or switch providers';
    case 429:
      return zh ? '请求受限，请稍后重试或切换线路' : 'Rate limited. Retry later or switch providers';
    case 413:
      return zh ? '请缩短上下文或改用更长窗口的模型' : 'Shorten the context or use a larger model window';
    default:
      return zh ? '请查看请求详情，检查模型与网络' : 'Inspect the request and check the model and network';
  }
}

// Resolve only the matching failure. A successful call to another model is not evidence of recovery.
export function nextFailure(previous: RecordEntry | null, event: RecordEntry) {
  if (event.statusCode >= 400 && event.statusCode !== 499) return event;
  if (
    event.statusCode >= 200 &&
    event.statusCode < 300 &&
    previous?.slotId === event.slotId &&
    previous.upstreamId === event.upstreamId &&
    previous.targetModel === event.targetModel
  )
    return null;
  return previous;
}

export function adminFailure(status: number, lang: string) {
  const zh = lang === 'zh';
  const hint =
    status === 401 || status === 403
      ? zh
        ? '请检查管理令牌和操作权限'
        : 'Check the admin token and permissions'
      : status === 409
        ? zh
          ? '配置已变更，请核对最新内容后重试'
          : 'Configuration changed. Review the latest values and retry'
        : status === 400
          ? zh
            ? '请检查必填项、地址和配置格式'
            : 'Check required fields, addresses and configuration format'
          : status === 404
            ? zh
              ? '项目已不存在，请刷新后重试'
              : 'Item no longer exists. Refresh and retry'
            : zh
              ? '请检查网关状态后重试'
              : 'Check the gateway and retry';
  return 'HTTP ' + status + ' · ' + hint;
}

export type RestartReason = 'routes' | 'apply' | 'restore' | 'mcp';
export function addRestartReason(current: RestartReason[], reason: RestartReason): RestartReason[] {
  if (reason === 'restore') return ['restore'];
  if (reason === 'apply') return current.includes('mcp') ? ['apply', 'mcp'] : ['apply'];
  return current.includes(reason) ? current : [...current, reason];
}

export function requestNotice(record: RecordEntry) {
  if (record.statusCode >= 400) return record.statusCode === 499 ? 'none' : 'failure';
  if (record.sanitizations.some((e) => e.rule === 'image_sidecar_unconfigured')) return 'image';
  if (record.sanitizations.some((e) => e.rule === 'thinking_runaway_rescued')) return 'thought';
  return 'none';
}
