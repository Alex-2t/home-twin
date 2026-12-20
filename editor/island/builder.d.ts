import type {SceneView, Landscape} from '../src/core/scene.ts';
export function makeIsland(
  view: SceneView,
  getPlan: () => import('../src/core/types.ts').Plan,
  currentSky: () => ReturnType<typeof import('../src/editor/island-weather.ts').islandSky>,
  budget: () => ReturnType<typeof import('../src/editor/island.ts').sceneryBudget>,
): Landscape;
