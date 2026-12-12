import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { expandSlotToAntigravityModels } from '../../core/src/sanitizer/effort';
import { I18nContext } from '../src/i18n';
import type { Slot } from '../src/api/client';
import EcosystemDeck, {
  clientModelIds,
  CC_SWITCH_TARGETS,
  ccSwitchLink,
} from '../src/components/EcosystemDeck';

const single: Slot = {
  slotId: 'neon',
  displayName: 'neon',
  maxTokens: 8192,
  maxOutputTokens: 2048,
  supportsImages: false,
  targets: [{ upstreamId: 'provider', model: 'private-upstream-id' }],
};
const group: Slot = {
  ...single,
  slotId: 'team',
  displayName: 'My team',
  kind: 'orchestrator',
  effortVariants: [{ effort: 'low' }, { effort: 'xhigh' }, { effort: 'max', label: 'Full' }],
};

function view(slots: Slot[], lang: 'zh' | 'en' = 'zh') {
  return renderToStaticMarkup(
    h(
      I18nContext.Provider,
      { value: lang },
      h(EcosystemDeck, {
        status: { host: '127.0.0.1', port: 23765 },
        routes: { version: 1, defaultSlotId: slots[0]?.slotId || '', slots },
        getKey: async () => {
          throw Error('Do not read the key during rendering');
        },
        ccSwitchDetected: true,
      }),
    ),
  );
}

it.each(['zh', 'en'] as const)(
  'shows every gateway ID in route order, with no global selector (%s)',
  (lang) => {
    for (const slots of [
      [group, single],
      [single, group],
      [{ ...group, slotId: 'new', effortVariants: [] }],
      [],
    ]) {
      const markup = view(slots, lang);
      expect(markup).not.toContain('<select');
      expect(markup).not.toContain('private-upstream-id');
      expect(markup).not.toContain('deepseek-flash');
      expect(markup.match(/eco-deeplink-btn/g)).toHaveLength(8);
      const expected = slots.flatMap(expandSlotToAntigravityModels).map((model) => model.modelId);
      expect(slots.flatMap(clientModelIds)).toEqual(expected);
      expect(Array.from(markup.matchAll(/data-model-id="([^"]+)"/g), (m) => m[1])).toEqual(expected);
      expect(markup).toContain('http://127.0.0.1:23765/v1');
      expect(markup).toContain('ANTHROPIC_AUTH_TOKEN');
      expect(markup).toContain('OPENAI_API_KEY');
    }
  },
);
it('keeps CC Switch endpoint formats and restricts the model parameter to Pi', () => {
  const base = 'http://127.0.0.1:23765';
  expect(CC_SWITCH_TARGETS.map((t) => t.app)).toEqual([
    'claude',
    'claude-desktop',
    'codex',
    'gemini',
    'opencode',
    'pi',
    'grokbuild',
    'hermes',
  ]);
  for (const target of CC_SWITCH_TARGETS) {
    const id = 'my-team@effort-high';
    const link = new URL(ccSwitchLink(target, base, id));
    expect(link.protocol).toBe('ccswitch:');
    expect(link.host + link.pathname).toBe('v1/import');
    const params = link.searchParams;
    expect(params.get('app')).toBe(target.app);
    expect(params.get('resource')).toBe('provider');
    expect(params.get('name')).toBe('Mirage Local');
    expect(params.get('apiKey')).toBe('replace-with-local-key');
    expect(params.get('endpoint')).toBe(
      ['claude', 'claude-desktop', 'gemini'].includes(target.app) ? base : base + '/v1',
    );
    expect(params.get('apiFormat')).toBe(target.app === 'claude-desktop' ? 'anthropic' : null);
    expect(params.get('model')).toBe(target.app === 'pi' ? id : null);
    if (target.app === 'pi') expect(() => ccSwitchLink(target, base)).toThrow();
  }
});

it('labels both counts and hides colliding IDs in legacy configurations', () => {
  expect(view([single, group])).toContain('2 个槽位 · 4 ID');
  const markup = view([group, { ...single, slotId: 'team@effort-low' }]);
  expect(markup).toContain('保留的档位后缀');
  expect(markup).not.toContain('data-model-id="team@effort-low"');
  expect(markup).toContain('data-model-id="team@effort-max"');
});
