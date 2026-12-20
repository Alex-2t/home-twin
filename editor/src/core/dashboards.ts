// The original dashboard uses Plan.environment and the original HA address.
// Named dashboards reference this same home by stable id, never by list index.
import type {Dashboard, Environment, Plan} from './types.ts';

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
  return dashboardOf(plan, id)?.environment ?? plan.environment ?? fallback;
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
