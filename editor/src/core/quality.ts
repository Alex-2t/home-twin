// The 3D picture's settings (D-143), kept in this browser: each device has its own (a wall tablet a light picture, the computer a
// realistic one), the editor and the dashboard cards of the browser share them. Read when the editor or a card starts (boot.ts,
// card-main.ts), changed in the 3D view's "Picture" popover (picture-panel.ts).
//
// Three levels and Auto. A level is a set of details: real materials (photo-scanned surfaces, the soft shade in corners, the sun
// through the windows: materials.ts, scene.ts), the lamps lighting the rooms (or only glowing), smoothed edges and a sharp
// picture (the screen's own pixel ratio, or one CSS pixel each). A detail changed by hand makes the choice "custom".
// Auto starts at realistic and steps down by itself on a weak device: at once where the browser draws without a graphics card
// (probeSoftwareRendering), one level at a time where the frames keep coming slowly (SlowFrameWatch, render-budget.ts).
// A level picked by hand is never changed by Auto.

/** The levels, from the richest picture to the lightest. */
export type QualityLevel = 'realistic' | 'light' | 'economy';
export const QUALITY_LEVELS: QualityLevel[] = ['realistic', 'light', 'economy'];

/** What the user chose: Auto, a level, or their own details. */
export type QualityChoice = 'auto' | QualityLevel | 'custom';

/** What the picture is drawn with. */
export interface PictureDetails {
  /** Photo-scanned surfaces, the soft shade in corners, the sun through the windows; off: flat colours. */
  materials: boolean;
  /** The lamps light the rooms; off: they only glow. Real lights are the heaviest part on a weak device. */
  lampLight: boolean;
  /** Smoothed edges (the GPU's multisampling). Set when the 3D starts: a change shows after a reload. */
  smoothing: boolean;
  /** The screen's own pixel ratio (up to the cap); off: one pixel per CSS pixel. */
  sharp: boolean;
}

export const LEVEL_DETAILS: Record<QualityLevel, PictureDetails> = {
  realistic: {materials: true, lampLight: true, smoothing: true, sharp: true},
  // the light picture as it was before the levels: flat colours, everything else as the realistic one
  light: {materials: false, lampLight: true, smoothing: true, sharp: true},
  // for a weak tablet or a browser without a graphics card: without a GPU a frame took 1.2–2.1 s realistic, 0.17 s economy
  economy: {materials: false, lampLight: false, smoothing: false, sharp: false},
};

/** What this browser keeps. */
export interface PictureSettings {
  choice: QualityChoice;
  /** The details of the custom choice (the last ones set by hand). */
  custom: PictureDetails;
  /** Where Auto has stepped down to on this device after slow frames; realistic until then. */
  autoLevel: QualityLevel;
}

const PICTURE_KEY = 'home-twin-picture';
// the earlier setting, realistic or light (a button toggled them): read once, when there are no settings yet
const OLD_QUALITY_KEY = 'home-twin-quality';

const isLevel = (value: unknown): value is QualityLevel => QUALITY_LEVELS.includes(value as QualityLevel);
const isChoice = (value: unknown): value is QualityChoice =>
  value === 'auto' || value === 'custom' || isLevel(value);

/** The settings from what storage holds (its text, or null); anything unreadable gives the defaults. */
export function parsePictureSettings(stored: string | null, oldQuality: string | null): PictureSettings {
  const defaults: PictureSettings = {
    choice: 'auto',
    custom: {...LEVEL_DETAILS.realistic},
    autoLevel: 'realistic',
  };
  if (stored === null) {
    // the old button's choice was picked by hand: it stays the choice
    if (oldQuality === 'light' || oldQuality === 'realistic') return {...defaults, choice: oldQuality};
    return defaults;
  }
  try {
    const parsed = JSON.parse(stored) as Partial<PictureSettings>;
    const custom = {...defaults.custom};
    for (const key of Object.keys(custom) as Array<keyof PictureDetails>) {
      if (typeof parsed.custom?.[key] === 'boolean') custom[key] = parsed.custom[key];
    }
    return {
      choice: isChoice(parsed.choice) ? parsed.choice : 'auto',
      custom,
      autoLevel: isLevel(parsed.autoLevel) ? parsed.autoLevel : 'realistic',
    };
  } catch {
    return defaults;
  }
}

export function readPictureSettings(): PictureSettings {
  try {
    return parsePictureSettings(localStorage.getItem(PICTURE_KEY), localStorage.getItem(OLD_QUALITY_KEY));
  } catch {
    // storage closed to the page (a private window)
    return parsePictureSettings(null, null);
  }
}

export function savePictureSettings(settings: PictureSettings): void {
  try {
    localStorage.setItem(PICTURE_KEY, JSON.stringify(settings));
  } catch {
    // storage closed to the page: the choice lasts until the page is closed
  }
}

/** The level Auto draws with: economy without a graphics card, otherwise where slow frames have brought it. */
export function autoLevelOf(settings: PictureSettings, softwareRendering: boolean): QualityLevel {
  if (softwareRendering) return 'economy';
  return settings.autoLevel;
}

/** The level drawn now; 'custom' for the user's own details. */
export function levelOf(settings: PictureSettings, softwareRendering: boolean): QualityLevel | 'custom' {
  if (settings.choice === 'auto') return autoLevelOf(settings, softwareRendering);
  return settings.choice;
}

/** The details the picture is drawn with now. */
export function detailsOf(settings: PictureSettings, softwareRendering: boolean): PictureDetails {
  const level = levelOf(settings, softwareRendering);
  if (level === 'custom') return {...settings.custom};
  return {...LEVEL_DETAILS[level]};
}

/** The next lighter level; null below economy. */
export function lighterLevel(level: QualityLevel): QualityLevel | null {
  const index = QUALITY_LEVELS.indexOf(level);
  return QUALITY_LEVELS[index + 1] ?? null;
}

/** The level whose details these are; 'custom' when they match none. */
export function levelWithDetails(details: PictureDetails): QualityLevel | 'custom' {
  for (const level of QUALITY_LEVELS) {
    const preset = LEVEL_DETAILS[level];
    const same = (Object.keys(preset) as Array<keyof PictureDetails>).every(
      key => preset[key] === details[key],
    );
    if (same) return level;
  }
  return 'custom';
}

// A renderer that draws on the CPU: Chrome's SwiftShader (no usable GPU, or hardware acceleration off), Windows' Basic Render
// Driver (WARP), Mesa's llvmpipe and softpipe.
const SOFTWARE_RENDERER = /swiftshader|basic render|llvmpipe|softpipe|software/i;

let softwareRendering: boolean | null = null;
/**
 * Whether this browser draws WebGL without a graphics card. Asked once, on a throwaway canvas before the 3D starts (its
 * smoothing is set when it is made). A browser that hides the renderer's name, or has no WebGL, counts as having a GPU.
 */
export function probeSoftwareRendering(): boolean {
  if (softwareRendering !== null) return softwareRendering;
  softwareRendering = false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return softwareRendering;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    softwareRendering = SOFTWARE_RENDERER.test(name);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // no canvas here (tests): a GPU is assumed
  }
  return softwareRendering;
}
