// The picture's quality (D-143), kept in the browser: realistic (real materials, ambient occlusion: materials.ts, scene.ts)
// or light (flat colours, as before: for a wall tablet too slow for the realistic one). Read when the editor or a dashboard
// card starts, changed by the 3D view's button (app.ts).

/** The two qualities. */
export type Quality = 'realistic' | 'light';

const QUALITY_KEY = 'home-twin-quality';

/** The quality this browser keeps; realistic when it keeps none (or storage is closed to the page). */
export function readQuality(): Quality {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'light' ? 'light' : 'realistic';
  } catch {
    return 'realistic';
  }
}

export function saveQuality(quality: Quality): void {
  try {
    localStorage.setItem(QUALITY_KEY, quality);
  } catch {
    // storage closed to the page (a private window): the choice lasts until the page is closed
  }
}
