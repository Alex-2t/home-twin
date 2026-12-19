// A floor of a home of several (D-145), drawn small: the editor's floor switcher, the floors question and "Add a floor"
// (storeys-ui.ts, flows.ts), and the floor buttons of Preview and the dashboard card (look.ts) all draw it, so a floor looks
// the same wherever it is picked. Its own module: the card's bundle takes it without the editor's icons.

/**
 * A floor of a home of several (D-145), drawn small: the home's floors stacked under a roof, the top one first, the one meant
 * (`at`, its place in that order; 'all': the whole home; 'outside': the home from outside, its roof filled too) filled and
 * the others faint; a line at the ground when the lowest floors are under it (`belowGround` of them), `size` pixels square.
 */
export function floorGlyph(
  count: number,
  at: number | 'all' | 'outside',
  belowGround = 0,
  size = 18,
): string {
  const slabs = Math.max(1, count);
  const gap = slabs > 3 ? 1 : 1.5;
  const top = 10;
  const bottom = belowGround ? 19.5 : 21;
  const height = (bottom - top - gap * (slabs - 1)) / slabs;
  const rects: string[] = [];
  for (let index = 0; index < slabs; index++) {
    // the floors under the ground sit a little lower, under the ground line
    const sunk = index >= slabs - belowGround ? 2 : 0;
    const y = top + index * (height + gap) + sunk;
    const shown = at === 'all' || at === 'outside' || index === at;
    rects.push(
      `<rect x="5" y="${y.toFixed(2)}" width="14" height="${height.toFixed(2)}" rx="1" fill="currentColor" stroke="none" opacity="${shown ? 1 : 0.3}"/>`,
    );
  }
  const groundY = top + (slabs - belowGround) * (height + gap) + 0.25;
  const ground = belowGround
    ? `<path d="M2.5 ${groundY.toFixed(2)}h19" stroke-width="1.4" opacity="0.55"/>`
    : '';
  const roof =
    at === 'outside'
      ? '<path d="M3.5 8.5 12 3l8.5 5.5z" fill="currentColor"/>'
      : '<path d="M3.5 8.5 12 3l8.5 5.5" opacity="0.85"/>';
  return `<svg class="ic floor-glyph" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${roof}${rects.join('')}${ground}</svg>`;
}
