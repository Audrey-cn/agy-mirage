import { expect, it } from 'vitest';
import { adminFailure, failureHint, nextFailure } from '../src/feedback';
import type { RecordEntry } from '../src/api/client';
const denied = { slotId: 'chat', targetModel: 'model', upstreamId: 'a', statusCode: 403 } as RecordEntry;
it('resolves an alert only after a successful call to the affected target', () => {
  expect(nextFailure(null, denied)).toBe(denied);
  const success = { ...denied, statusCode: 200 };
  for (const changed of [
    { upstreamId: 'b' },
    { slotId: 'other' },
    { targetModel: 'new' },
    { statusCode: 499 },
  ])
    expect(nextFailure(denied, { ...success, ...changed })).toBe(denied);
  expect(nextFailure(denied, success)).toBeNull();
});
it.each([401, 402, 403, 413, 429, 503])('offers localized follow-up actions for HTTP %i', (code) => {
  expect(failureHint(code, 'en')).not.toMatch(/[一-龥]/);
  expect(failureHint(code, 'zh')).toMatch(/[一-龥]/);
  expect(adminFailure(code, 'en')).toContain(String(code));
});

import { addRestartReason, requestNotice } from '../src/feedback';
it('keeps a single reason per affected setting and removes superseded changes', () => {
  expect(addRestartReason(['routes', 'mcp'], 'routes')).toEqual(['routes', 'mcp']);
  expect(addRestartReason(['routes', 'mcp'], 'restore')).toEqual(['restore']);
  expect(addRestartReason(['restore', 'mcp'], 'apply')).toEqual(['apply', 'mcp']);
});
it('reports one result for an event with multiple guard markers', () => {
  const combined = {
    ...denied,
    sanitizations: [{ rule: 'image_sidecar_unconfigured' }, { rule: 'thinking_runaway_rescued' }],
  } as RecordEntry;
  expect(requestNotice(combined)).toBe('failure');
  expect(requestNotice({ ...combined, statusCode: 200 })).toBe('image');
  expect(requestNotice({ ...combined, statusCode: 499 })).toBe('none');
});
