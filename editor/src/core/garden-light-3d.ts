import {MathUtils, PointLight, SpotLight, Vector3} from 'three';
import {zOf} from './catalog.ts';
import {GARDEN_WARM} from './garden-lights.ts';
import type {FurnitureItem} from './types.ts';

// Positions follow the lenses in backyard-model.ts. A positive local depth faces south at zero rotation.
export function gardenSources(item: FurnitureItem): (PointLight | SpotLight)[] {
  const angle = MathUtils.degToRad(item.rot || 0);
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const bottom = zOf(item);
  function at(x: number, height: number, depth = 0): Vector3 {
    return new Vector3(item.x + x * cos + depth * sin, bottom + height, -item.y + depth * cos - x * sin);
  }
  function point(position: Vector3, power: number, range: number): PointLight {
    const source = new PointLight(GARDEN_WARM, 0, range);
    source.position.copy(position);
    source.userData.fullIntensity = power;
    return source;
  }
  function spot(position: Vector3, target: Vector3, power: number, range: number, spread: number): SpotLight {
    const source = new SpotLight(GARDEN_WARM, 0, range, spread, 0.78);
    source.position.copy(position);
    source.target.position.copy(target);
    source.userData.fullIntensity = power;
    return source;
  }
  const {w, d, h} = item;
  switch (item.model) {
    case 'lampPost':
      return [point(at(0, 0.84 * h), 32, 4.8)];
    case 'treeSpot': {
      const lens = at(0, 0.855 * h, 0.32 * d);
      return [spot(lens, at(0, 0.855 * h + h / 0.34, 0.32 * d + d / 0.22), 58, 6, 0.49)];
    }
    case 'wallLantern':
      return [-1, 1].map(side =>
        spot(at(0, side === 1 ? h : 0, 0.13 * d), at(0, 0.5 * h + side * 1.4, -0.12), 11, 2.7, 0.52),
      );
    case 'festoon':
      // Cover the span with two overlapping pools instead of a shader light for every bulb.
      return [-1, 1].map(side => point(at(side * 0.24 * w, 0.84 * h), 10, 3.7));
    default:
      return [];
  }
}
