import type { AuxiliaryRole, Routes, Slot } from './api/client';

export const isGroup = (s: Slot) => s.kind === 'orchestrator' || Boolean(s.synergy?.enabled);

// Older files use one target per role. Follow the gateway's precedence, including explicit [].
export function auxiliaryRoles(slot: Slot): AuxiliaryRole[] {
  const config = slot.synergy;
  if (config?.auxiliaryRoles) return config.auxiliaryRoles;
  const roles: AuxiliaryRole[] = [];
  if (config?.visionTarget)
    roles.push({
      id: 'vision',
      kind: 'vision',
      target: config.visionTarget,
      visionScope: config.visionScope ?? 'any',
    });
  if (config?.executorTarget) roles.push({ id: 'executor', kind: 'executor', target: config.executorTarget });
  return roles;
}

export function saveGroupDraft(routes: Routes, origin: string, draft: Slot): Routes {
  const slot: Slot = {
    ...draft,
    kind: 'orchestrator',
    synergy: { enabled: true, auxiliaryRoles: auxiliaryRoles(draft) },
  };
  return {
    ...routes,
    defaultSlotId:
      !routes.defaultSlotId || routes.defaultSlotId === origin ? slot.slotId : routes.defaultSlotId,
    slots: origin ? routes.slots.map((s) => (s.slotId === origin ? slot : s)) : [...routes.slots, slot],
  };
}
