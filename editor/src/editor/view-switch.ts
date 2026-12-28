import {siteRoof} from '../core/buildings.ts';
import {t} from '../i18n/i18n.ts';
import {loadSkeleton, onSkeletonsCome} from '../core/roof-skeleton.ts';
import type {LookEditor} from './editor-types.ts';

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

// Roof outlines and the island load independently. If an optional asset is slow
// the furnished home is still usable, and the asset will draw when it arrives.
export async function firstFrame(ed: LookEditor): Promise<void> {
  const island = ed.island?.ready;
  const roof = siteRoof(ed.plan) && ed.view.outsideViewOn();
  if (island || roof) {
    const outlines =
      roof &&
      loadSkeleton().then(async () => {
        // The editor queues the roof build for the next frame.
        await frame();
        await new Promise<void>(onSkeletonsCome);
      });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled([island, outlines]),
        new Promise(resolve => {
          timer = setTimeout(resolve, 2000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  await frame();
  await ed.view.nextFrame();
}

// With a queued change, give the label a paint before any synchronous geometry work.
// Preview and Environment already queue their own redraw when changing modes.
export async function switchWithFeedback(
  ed: LookEditor,
  wait: HTMLElement,
  label: string,
  change?: () => void,
): Promise<void> {
  if (!wait.hidden) return;
  wait.querySelector('b')!.textContent = label ? t('Opening {0}…', label) : t('Loading…');
  wait.hidden = false;
  try {
    if (change) {
      await frame();
      await frame();
      if (!wait.isConnected || wait.closest('[hidden]')) return;
      change();
    }
    await firstFrame(ed);
  } finally {
    wait.hidden = true;
  }
}
