import { useState, useEffect } from 'react';
import type { UpdateState } from './api/client';

// Keep the active operation alive while the user visits other workspace pages.
export function useSoftwareUpdate(available: UpdateState | null) {
  const desktop = typeof window === 'undefined' ? undefined : window.mirageDesktop;
  const [update, setUpdate] = useState<UpdateState>();
  const [failure, setFailure] = useState('check');
  const [phase, setPhase] = useState<
    | 'idle'
    | 'checking'
    | 'downloading'
    | 'saved'
    | 'failed'
    | 'ready'
    | 'busy'
    | 'installing'
    | 'installFailed'
  >('idle');
  useEffect(() => {
    if (!available) return;
    if (phase === 'downloading' || phase === 'installing' || phase === 'checking') return;
    setUpdate(available);
    if (available.ready) setPhase('ready');
    else if (update?.latest !== available.latest || !available.available) setPhase('idle');
  }, [available]);
  const busyUpdate = phase === 'checking' || phase === 'downloading' || phase === 'installing';
  const canInstall = phase === 'ready' || phase === 'busy';
  async function checkUpdate() {
    setPhase('checking');
    setUpdate(undefined);
    try {
      const info = await desktop!.checkUpdate!();
      if ('error' in info) {
        setFailure(info.error);
        setPhase('failed');
        return;
      }
      setUpdate(info);
      setPhase(info.ready ? 'ready' : 'idle');
    } catch {
      setFailure('check');
      setPhase('failed');
    }
  }
  async function getUpdate() {
    if (!update?.available) return;
    try {
      if (!canInstall) {
        setPhase('downloading');
        const result = await desktop!.downloadUpdate!(update.latest);
        if (typeof result === 'object') {
          setFailure(result.error);
          setUpdate(undefined);
          setPhase('failed');
          return;
        }
        if (result !== 'ready') {
          setPhase('saved');
          return;
        }
      }
      setPhase('installing');
      setPhase(await desktop!.installUpdate!(update.latest));
    } catch {
      setFailure('download');
      setUpdate(undefined);
      setPhase('failed');
    }
  }
  return { update, phase, failure, busyUpdate, canInstall, checkUpdate, getUpdate };
}
