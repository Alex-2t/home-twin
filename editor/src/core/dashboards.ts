// The original dashboard uses Plan.environment and the original HA address.
// Named dashboards reference this same home by stable id, never by list index.
import type {IslandHolidays, Dashboard, Environment, IslandTime, IslandCondition, Plan} from './types.ts';

export const islandConditions: readonly IslandCondition[] = ['sunny', 'cloudy', 'rainy', 'snowy', 'fog'];

export function isIslandCondition(value: unknown): value is IslandCondition {
  return islandConditions.some(condition => condition === value);
}

export function isIslandTime(value: unknown): value is IslandTime {
  return (
    value === 'day' ||
    value === 'night' ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1440)
  );
}

// Leap year so a schedule may include February 29.
export function daysInMonth(month: number): number {
  return new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

function isMonthDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{2}-\d{2}$/.test(value)) return false;
  const [month, day] = value.split('-').map(Number);
  return month >= 1 && month <= 12 && day > 0 && day <= daysInMonth(month);
}

export function isIslandHolidays(value: unknown): value is IslandHolidays {
  return (
    !!value &&
    typeof value === 'object' &&
    'enabled' in value &&
    typeof value.enabled === 'boolean' &&
    'from' in value &&
    isMonthDay(value.from) &&
    'to' in value &&
    isMonthDay(value.to)
  );
}

export function isEnvironment(value: unknown): value is Environment {
  return value === 'standard' || value === 'island' || value === 'island-stars';
}

export function isDashboardId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id);
}

export function isDashboards(value: unknown): value is Dashboard[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const entry of value) {
    if (!entry || !isDashboardId(entry.id) || ids.has(entry.id)) return false;
    if (typeof entry.name !== 'string' || !entry.name.trim() || !isEnvironment(entry.environment))
      return false;
    if (entry.islandWeather !== undefined && typeof entry.islandWeather !== 'boolean') return false;
    if (entry.islandTime !== undefined && !isIslandTime(entry.islandTime)) return false;
    if (entry.islandCondition !== undefined && !isIslandCondition(entry.islandCondition)) return false;
    if (entry.islandHolidays !== undefined && !isIslandHolidays(entry.islandHolidays)) return false;
    if (entry.islandSleigh !== undefined && typeof entry.islandSleigh !== 'boolean') return false;
    ids.add(entry.id);
  }
  return true;
}

export function dashboardPath(id?: string): string {
  return isDashboardId(id) ? 'home-twin-3d-' + id : 'home-twin-3d';
}

export function dashboardOf(plan: Pick<Plan, 'dashboards'>, id?: string): Dashboard | undefined {
  return id && Array.isArray(plan.dashboards) ? plan.dashboards.find(d => d?.id === id) : undefined;
}

export function environmentOf(
  plan: Pick<Plan, 'dashboards' | 'environment'>,
  id?: string,
  fallback: Environment = 'standard',
): Environment {
  // Older plans can still store the former stars-only island on any dashboard.
  const mode = dashboardOf(plan, id)?.environment ?? plan.environment ?? fallback;
  return mode === 'island-stars' ? 'island' : mode;
}

/** A copy starts with a unique, editable name. Keep emoji intact at the input limit. */
export function dashboardCopyName(original: string, limit: number, taken: (name: string) => boolean): string {
  for (let i = 2; ; i++) {
    const suffix = ' (' + i + ')';
    const base = original
      .slice(0, limit - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trimEnd();
    const candidate = base + suffix;
    if (!taken(candidate)) return candidate;
  }
}
