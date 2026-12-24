// The dimensions include the wall plate and the reach of the bracket. Angles are measured from horizontal.
import {N} from '../i18n/i18n.ts';
import type {FacadeLight} from './types.ts';

export interface FacadeSpec {
  name: string;
  w: number;
  d: number;
  h: number;
  range: number;
  spread: number;
  power: number;
  heads: number;
  tilt: number;
}

function fitting(
  name: string,
  w: number,
  d: number,
  h: number,
  range: number,
  spread: number,
  power: number,
  heads = 0,
  tilt = 0,
): FacadeSpec {
  return {name, w, d, h, range, spread, power, heads, tilt};
}

export const FACADES: Record<string, FacadeSpec> = {
  cylinder: fitting(N('Cylinder up/down light'), 0.14, 0.18, 0.32, 3, 58, 10),
  cube: fitting(N('Square wall light'), 0.17, 0.14, 0.17, 3, 82, 9),
  blade: fitting(N('Vertical light bar'), 0.068, 0.085, 0.64, 2.7, 0, 4),
  coach: fitting(N('Classic wall lantern'), 0.23, 0.34, 0.48, 4.5, 0, 22),
  spot: fitting(N('Directional wall spot'), 0.14, 0.35, 0.24, 7, 34, 56, 1, -38),
  flood: fitting(N('LED floodlight'), 0.32, 0.38, 0.32, 10, 82, 78, 1, -35),
  pir: fitting(N('Motion floodlight'), 0.28, 0.36, 0.38, 9, 90, 65, 1, -32),
  twin: fitting(N('Twin floodlight'), 0.52, 0.34, 0.3, 8, 56, 47, 2, -35),
  wash: fitting(N('Wall uplight'), 0.32, 0.4, 0.18, 5, 48, 20),
  eaves: fitting(N('Under-eave LED strip'), 2, 0.07, 0.05, 3.5, 0, 7),
};

export function facadeRelay(id: unknown): id is string {
  return typeof id === 'string' && /^switch\.[a-z0-9_]+$/.test(id) && id !== 'switch.all';
}
export function facadeSignal(id: unknown): id is string {
  return (typeof id === 'string' && /^light\.[a-z0-9_]+$/.test(id) && id !== 'light.all') || facadeRelay(id);
}
export function motionSignal(id: unknown): id is string {
  return typeof id === 'string' && /^binary_sensor\.[a-z0-9_]+$/.test(id);
}

export function validFacadeLights(value: unknown): value is FacadeLight[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return false;
    const light = entry as Record<string, unknown>;
    if (typeof light.id !== 'string' || !light.id || ids.has(light.id)) return false;
    ids.add(light.id);
    if (!['kind', 'floor', 'room'].every(key => typeof light[key] === 'string' && light[key])) return false;
    if (
      !Number.isInteger(light.edge) ||
      Number(light.edge) < 0 ||
      !Number.isFinite(light.at) ||
      Number(light.at) < 0 ||
      Number(light.at) > 1 ||
      !Number.isFinite(light.height)
    )
      return false;
    if (
      !['span', 'yaw', 'tilt', 'yaw2', 'tilt2', 'spread', 'range', 'intensity', 'brightness', 'kelvin'].every(
        key => light[key] === undefined || Number.isFinite(light[key]),
      )
    )
      return false;
    if (
      !['body', 'tint'].every(
        key =>
          light[key] === undefined || (typeof light[key] === 'string' && /^#[0-9a-f]{6}$/i.test(light[key])),
      )
    )
      return false;
    return (
      (light.entity === undefined || facadeSignal(light.entity)) &&
      (light.motion === undefined || motionSignal(light.motion))
    );
  });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function headAngles(light: FacadeLight, second = false): {yaw: number; tilt: number} {
  const spec = FACADES[light.kind];
  const yaw = second ? light.yaw2 : light.yaw;
  const tilt = second ? light.tilt2 : light.tilt;
  return {
    yaw: clamp(yaw ?? (spec.heads === 2 ? (second ? 32 : -32) : 0), -85, 85),
    tilt: clamp(tilt ?? spec.tilt, -88, 88),
  };
}
