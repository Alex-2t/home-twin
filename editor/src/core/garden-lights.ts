import {facadeSignal} from './facade-spec.ts';
import {gardenLightIds} from './accessories.ts';
import {pointIn} from './geometry.ts';
import {validSignal} from './smart-state.ts';
import type {SwitchPower} from './switches.ts';
import type {FurnitureItem, HassEntityState, Plan, PlanLight, Room} from './types.ts';

export const GARDEN_WARM = '#ffe5ad';

export function lightEntity(id: unknown): id is string {
  return validSignal(id) && id.startsWith('light.') && id !== 'light.all';
}

// A status sensor on an older model remains read-only. Only a particular HA lamp can receive a command.
export function gardenEntity(item: FurnitureItem): string | undefined {
  if (item.model === 'facadeLamp' && 'facade' in item && facadeSignal(item.displayEntity))
    return item.displayEntity;
  return gardenLightIds.has(item.model) && lightEntity(item.displayEntity) ? item.displayEntity : undefined;
}

export function gardenRoom(item: FurnitureItem, rooms: Room[]): Room | undefined {
  return rooms.find(room => !room.solid && pointIn([item.x, item.y], room.polygon));
}

export function mountedInGarden(plan: Pick<Plan, 'furniture' | 'facadeLights'>, light: PlanLight): boolean {
  return (
    !light.placed &&
    !!light.entity &&
    (plan.facadeLights?.some(item => item.entity === light.entity) ||
      plan.furniture.some(item => gardenEntity(item) === light.entity))
  );
}

// Only these changes require rebuilding the sources and their room mask. Live state travels with the furniture.
export function gardenGeometry(plan: Pick<Plan, 'furniture'>): (string | number | undefined)[][] {
  return plan.furniture
    .filter(f => gardenLightIds.has(f.model))
    .map(f => [f.id, f.model, f.x, f.y, f.rot, f.w, f.d, f.h, f.z]);
}

// The dashboard has one switch per entity in a room, even for a whole row of posts. Never save a second fitting.
export function dashboardLights(plan: Pick<Plan, 'furniture' | 'lights' | 'rooms'>): PlanLight[] {
  const fixtures = plan.furniture.filter(item => gardenEntity(item));
  if (!fixtures.length) return plan.lights;
  const mounted = new Set(fixtures.map(gardenEntity));
  const lights = plan.lights.filter(light => light.placed || !light.entity || !mounted.has(light.entity));
  for (const item of fixtures) {
    const entity = gardenEntity(item);
    if (!entity) continue;
    const owner = gardenRoom(item, plan.rooms);
    const room = owner?.name || owner?.area ? owner.id : undefined;
    if (
      lights.some(l => l.entity === entity && l.room === room && l.placed && !l.skip && !l.with && !l.draft)
    )
      continue;
    const name = item.name || plan.lights.find(l => l.entity === entity)?.name || entity;
    lights.push({
      id: 'garden:' + item.id,
      entity,
      name,
      room,
      placed: true,
      form: 'lamp',
      points: [],
      segments: [],
    });
  }
  return lights;
}

function hex(rgb: number[]): string {
  return (
    '#' +
    rgb
      .map(c =>
        Math.round(Math.max(0, Math.min(255, c)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

// Approximate a black body's sRGB colour when the lamp reports only its white temperature.
function white(kelvin: number): string {
  const t = Math.max(1000, Math.min(40000, kelvin)) / 100;
  return hex([
    t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332,
    t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755,
    t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04,
  ]);
}

export function gardenPower(state: HassEntityState | null | undefined): SwitchPower {
  const on = state?.state === 'on';
  const {brightness, rgb_color: rgb, color_temp_kelvin: kelvin, color_mode: mode} = state?.attributes ?? {};
  const hasWhite = typeof kelvin === 'number' && Number.isFinite(kelvin) && kelvin > 0;
  const hasRgb = Array.isArray(rgb) && rgb.length === 3 && rgb.every(Number.isFinite);
  const lightColor =
    hasWhite && (mode === 'color_temp' || !hasRgb) ? white(kelvin) : hasRgb ? hex(rgb) : GARDEN_WARM;
  const level =
    typeof brightness === 'number' && Number.isFinite(brightness)
      ? Math.max(0, Math.min(1, brightness / 255))
      : 1;
  return {on, ok: on || state?.state === 'off', level: on ? level : 0, icon: 'power', lightColor};
}

interface GardenControls {
  color: boolean;
  temperature: boolean;
  brightness: boolean;
  min: number;
  max: number;
}

export function gardenControls(state: HassEntityState | null | undefined): GardenControls {
  const a = state?.attributes;
  const modes = Array.isArray(a?.supported_color_modes) ? a.supported_color_modes : [];
  const color = modes.some(m => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m));
  const min = Math.ceil(a?.min_color_temp_kelvin ?? 2000);
  const max = Math.floor(a?.max_color_temp_kelvin ?? 6500);
  const temperature = modes.includes('color_temp') && min > 0 && min < max && Number.isFinite(max);
  return {
    color,
    temperature,
    min,
    max,
    brightness: color || temperature || modes.includes('brightness') || modes.includes('white'),
  };
}

export function gardenSetting(
  entity: string,
  state: HassEntityState | null | undefined,
  setting: string,
  value: string,
): Record<string, unknown> | null {
  if (!lightEntity(entity) || !gardenPower(state).ok) return null;
  const controls = gardenControls(state);
  const data = {entity_id: entity};
  if (setting === 'color' && controls.color && /^#[a-f0-9]{6}$/i.test(value))
    return {...data, rgb_color: [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16))};
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || !value.trim()) return null;
  if (setting === 'temperature' && controls.temperature)
    return {...data, color_temp_kelvin: Math.max(controls.min, Math.min(controls.max, n))};
  if (setting === 'brightness' && controls.brightness)
    return {...data, brightness_pct: Math.max(1, Math.min(100, n))};
  return null;
}
