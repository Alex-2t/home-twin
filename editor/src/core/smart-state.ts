import type {SwitchPower} from './switches.ts';
import type {HassEntityState} from './types.ts';

export const validSignal = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-z_]+\.[a-z0-9_]+$/.test(id);

/** States that mean a device is at work: the indicator lights, a fan turns. */
const ACTIVE_STATES = [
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
];

// What a climate entity is doing now (its hvac_action) that is work: a heat pump's fans turn. Its state is only its mode
// ("heat", "cool", "auto"), which it keeps while it stands idle at the set temperature.
const WORKING_HVAC_ACTIONS = ['heating', 'cooling', 'drying', 'fan', 'preheating', 'defrosting'];

/** Whether the entity is at work, for one whose state is known (ok). */
function isActive(entity: HassEntityState | null | undefined, value: string): boolean {
  const action = entity?.attributes?.hvac_action;
  // a climate entity, the heat pump's own: off is off, whatever its last action says (some keep "heating" once
  // turned off); otherwise what it is doing now when it says, else any mode
  const climate = typeof action === 'string' || Array.isArray(entity?.attributes?.hvac_modes);
  if (climate && value === 'off') return false;
  if (typeof action === 'string') return WORKING_HVAC_ACTIONS.includes(action.toLowerCase());
  if (climate) return true;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric > 0;
  return ACTIVE_STATES.includes(value);
}

export function smartState(entity: HassEntityState | null | undefined): SwitchPower {
  const value = entity?.state?.trim().toLowerCase();
  const ok = !!value && !['unknown', 'unavailable', 'none'].includes(value);
  const numeric = Number(value);
  const on = ok && isActive(entity, value!);
  const percent = ok && Number.isFinite(numeric) && entity?.attributes?.unit_of_measurement === '%';
  return {
    on,
    ok,
    ...(value === 'mowing' ? {mowing: true} : {}),
    icon: 'power',
    level: percent ? Math.min(1, Math.max(0, numeric / 100)) : on ? 1 : 0,
  };
}
