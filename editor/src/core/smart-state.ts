import type {SwitchPower} from './switches.ts';
import type {HassEntityState} from './types.ts';

export const validSignal = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-z_]+\.[a-z0-9_]+$/.test(id);

export function smartState(entity: HassEntityState | null | undefined): SwitchPower {
  const value = entity?.state?.trim().toLowerCase();
  const ok = !!value && !['unknown', 'unavailable', 'none'].includes(value);
  const numeric = Number(value);
  const on =
    ok &&
    (Number.isFinite(numeric)
      ? numeric > 0
      : [
          'on',
          'active',
          'running',
          'charging',
          'recording',
          'streaming',
          'open',
          'unlocked',
          'mowing',
          'heating',
          'cooling',
          'cleaning',
          'playing',
          'connected',
          'triggered',
          'ringing',
        ].includes(value!));
  const percent = ok && Number.isFinite(numeric) && entity?.attributes?.unit_of_measurement === '%';
  return {
    on,
    ok,
    ...(value === 'mowing' ? {mowing: true} : {}),
    icon: 'power',
    level: percent ? Math.min(1, Math.max(0, numeric / 100)) : on ? 1 : 0,
  };
}
