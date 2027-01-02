// A length in a field of a panel: a window's sill, an item's width, a wall's thickness. It is shown and typed in the editor's units
// (core/units.ts) and handed on in metres. A field left as it was changes nothing, though what it shows is rounded; what is no
// length puts the field back and says how one is typed, and never becomes a zero or the least size.
import {lengthHint, shownLength, units} from '../core/units.ts';
import type {LengthOptions} from '../core/units.ts';
import {say, selectOnFocus} from './ui.ts';

export interface LengthField extends LengthOptions {
  /** The length now, metres. */
  metres: number;
  /** Another length was typed, metres: kept within its limits by the caller. */
  set(metres: number): void;
}

/** Makes an input of the panel's markup the field of a length. */
export function bindLength(input: HTMLInputElement, {metres, set, ...options}: LengthField): void {
  const shown = shownLength(metres, options);
  if (units() === 'ft') {
    // letters and marks: a number field takes neither, a phone's number pad has neither
    input.type = 'text';
    input.inputMode = 'text';
    input.classList.add('feet');
  }
  input.autocomplete = 'off';
  input.value = shown.text;
  selectOnFocus(input);
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') input.value = shown.text;
    if (e.key === 'Enter' || e.key === 'Escape') input.blur();
  };
  input.onchange = () => {
    if (input.value.trim() === shown.text) return;
    const typed = shown.read(input.value);
    if (typed !== null) {
      set(typed);
      return;
    }
    input.value = shown.text;
    say(input, lengthHint());
  };
}
