// What a call of the 3D view changes in the picture (scene.ts). The dashboard and the editor tell the view of the home's devices
// again at every state change of any entity, a power meter's every few seconds. Each such call used to work the occlusion's still
// frames and the sun's shadows out again, on a wall tablet too; now it costs what it changes, and nothing when it changes nothing.
import type {Item3d} from './furniture3d.ts';

/**
 * What a call changes: solid things (the occlusion and the shadows are worked out again); only what is drawn over them, one
 * plain frame; nothing, but something else has changed since it was given the same (new walls: the readings find their places
 * on them again), one plain frame; or nothing at all, and no frame is drawn.
 */
export type CallNews = 'solid' | 'over' | 'again' | 'none';

/**
 * Drawn over the occlusion, casting no shadow: the readings on the walls, an open door's label, a switch's icon, airflow, the
 * readings on the solar panels.
 */
const DRAWN_OVER = new Set(['setSensors', 'setClimate', 'setSwitchMarks', 'setContacts', 'setSolarReadings']);
/** These move solid things (a curtain, an appliance's look, a door, a window, a robot). */
const SOLID = new Set(['setYard', 'setFurniture', 'setGarageDoors', 'setDoors', 'setWindows', 'setVacuums']);
/** A reading's frame on its wall: drawn over too, but by hand, so always drawn. */
const PICKED = 'pickReading';

interface Given {
  /** What the call was given. */
  words: string;
  /** What the view was after it. */
  version: string;
}

/**
 * What a call is told apart by. What the user's own things read (Item3d's power.live) is left out: it changes only what they
 * show of it, and they ask for its frame themselves, when it is seen to change (live-places-3d.ts).
 */
function wordsOf(name: string, args: unknown[]): string {
  if (name !== 'setFurniture') return JSON.stringify(args);
  // setFurniture's first argument (SceneView)
  const [items, ...others] = args as [Item3d[], ...unknown[]];
  const still = items.map(item => (item.power?.live ? {...item, power: 'read'} : item));
  return JSON.stringify([still, ...others]);
}

export class CallWatch {
  private readonly given = new Map<string, Given>();
  private changes = 0;
  private readonly sceneVersion: () => number;

  /** sceneVersion: counts the changes of the solid things, those no call made too (a door on its way). */
  constructor(sceneVersion: () => number) {
    this.sceneVersion = sceneVersion;
  }

  private version(): string {
    return `${this.changes}|${this.sceneVersion()}`;
  }

  private newsOf(name: string, args: unknown[]): CallNews {
    if (name === PICKED) return 'over';
    const isDrawnOver = DRAWN_OVER.has(name);
    if (!isDrawnOver && !SOLID.has(name)) return 'solid';
    const changed = isDrawnOver ? 'over' : 'solid';
    let words: string;
    try {
      words = wordsOf(name, args);
    } catch {
      // not plain data: taken as new
      this.given.delete(name);
      return changed;
    }
    const before = this.given.get(name);
    this.given.set(name, {words, version: before?.version ?? ''});
    if (before?.words !== words) return changed;
    return before.version === this.version() ? 'none' : 'again';
  }

  /** A call was made: draw is told what it changes, and draws it. */
  called(name: string, args: unknown[], draw: (news: CallNews) => void): void {
    const news = this.newsOf(name, args);
    if (news === 'solid' || news === 'over') this.changes += 1;
    draw(news);
    const given = this.given.get(name);
    if (given) given.version = this.version();
  }
}
