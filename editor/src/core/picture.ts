// The 3D picture's settings at work (quality.ts holds them): applied when the editor or a dashboard card starts, changed from
// the editor's "Picture" popover (editor/picture-panel.ts), stepped down by Auto when the frames come slowly. Shared by the editor
// (boot.ts, app.ts) and the card (card-main.ts).
import {setRealMaterials} from './materials.ts';
import {
  detailsOf,
  levelOf,
  lighterLevel,
  probeSoftwareRendering,
  readPictureSettings,
  savePictureSettings,
} from './quality.ts';
import type {PictureDetails, PictureSettings, QualityChoice, QualityLevel} from './quality.ts';
import type {SceneView} from './scene.ts';

/** What the 3D view is made with: the picture's details when it starts (smoothing cannot change later). */
export interface PictureStart {
  settings: PictureSettings;
  softwareRendering: boolean;
  details: PictureDetails;
}

/** The settings as the page starts: real materials are set at once, smoothing goes to createView. */
export function startPicture(): PictureStart {
  const settings = readPictureSettings();
  const softwareRendering = probeSoftwareRendering();
  const details = detailsOf(settings, softwareRendering);
  setRealMaterials(details.materials);
  return {settings, softwareRendering, details};
}

/** Auto stepped down: from which level to which, and why. */
export interface AutoStep {
  from: QualityLevel;
  to: QualityLevel;
  /** 'slow': the frames came slowly; 'software': the browser draws without a graphics card; 'lost': the GPU gave the view up. */
  reason: 'slow' | 'software' | 'lost';
}

/** The picture of a running view. */
export interface PictureControl {
  settings(): PictureSettings;
  /** The level drawn now ('custom' for the user's own details). */
  level(): QualityLevel | 'custom';
  details(): PictureDetails;
  /** The browser draws without a graphics card. */
  softwareRendering: boolean;
  /** Smoothing differs from the view's: the page has to be reloaded for it. */
  needsReload(): boolean;
  choose(choice: QualityChoice): void;
  /** One detail set by hand: the choice becomes custom, from the details drawn now. */
  setDetail(key: keyof PictureDetails, on: boolean): void;
  /** Undoes Auto's step: the level before it becomes the user's own choice, which Auto leaves alone. */
  undoAutoStep(step: AutoStep): void;
  /** Told after every change, the user's or Auto's. */
  onChange(listener: () => void): void;
}

/**
 * The picture of a view made from start. rebuild draws the home again (its floors and furniture are built anew in the other
 * materials); onAutoStep tells the user that Auto stepped down (a note with Undo).
 */
export function controlPicture(
  view: SceneView,
  start: PictureStart,
  rebuild: () => void,
  onAutoStep: (step: AutoStep) => void,
): PictureControl {
  let settings = start.settings;
  let details = start.details;
  const smoothingOfView = start.details.smoothing;
  const listeners: Array<() => void> = [];
  view.setPicture(details);

  function apply(next: PictureSettings): void {
    settings = next;
    savePictureSettings(settings);
    const nextDetails = detailsOf(settings, start.softwareRendering);
    const materialsChanged = nextDetails.materials !== details.materials;
    details = nextDetails;
    setRealMaterials(details.materials);
    view.setPicture(details);
    if (materialsChanged) rebuild();
    view.redraw();
    for (const listener of listeners) listener();
  }

  // The GPU gave up the view (its process crashed or ran out of memory, as on a weak computer with a heavy home): under Auto the
  // next start is economy. The page cannot draw any more as it is; the note says so and Undo keeps the level it had.
  view.renderer.domElement.addEventListener('webglcontextlost', () => {
    // Removing a dashboard card deliberately releases its context. That is
    // not a GPU failure and must not lower every other view on this device.
    if (!view.renderer.domElement.isConnected) return;
    if (settings.choice !== 'auto' || settings.autoLevel === 'economy') return;
    const from = settings.autoLevel;
    apply({...settings, autoLevel: 'economy'});
    onAutoStep({from, to: 'economy', reason: 'lost'});
  });
  // Auto steps down one level for each window of slow frames, down to economy
  view.onSlowFrames(() => {
    if (settings.choice !== 'auto') return;
    const from = settings.autoLevel;
    const to = lighterLevel(from);
    if (!to || start.softwareRendering) return;
    apply({...settings, autoLevel: to});
    onAutoStep({from, to, reason: 'slow'});
  });

  const control: PictureControl = {
    settings: () => settings,
    level: () => levelOf(settings, start.softwareRendering),
    details: () => ({...details}),
    softwareRendering: start.softwareRendering,
    needsReload: () => details.smoothing !== smoothingOfView,
    choose: choice => apply({...settings, choice}),
    setDetail: (key, on) => apply({...settings, choice: 'custom', custom: {...details, [key]: on}}),
    undoAutoStep: step => apply({...settings, choice: step.from}),
    onChange: listener => {
      listeners.push(listener);
    },
  };
  // a browser without a graphics card starts on economy under Auto: said once a page, after the first frame
  if (settings.choice === 'auto' && start.softwareRendering) {
    setTimeout(() => onAutoStep({from: 'realistic', to: 'economy', reason: 'software'}), 0);
  }
  return control;
}
