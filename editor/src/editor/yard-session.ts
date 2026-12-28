import type {Yard} from '../core/types.ts';
import type {Editor} from './editor-types.ts';

interface YardSession {
  /** A replacement plan or plot belongs to another edit. */
  current(): boolean;
  save(yard: Yard): void;
  cancel(): void;
  apply(yard?: Yard): void;
}

/** A plot has its own undo steps. Store each completed change through the normal browser and HA
 * stores, but add just one house history step on Apply. The initial rectangle of a new plot is
 * only a suggestion until edited or explicitly accepted. */
export function yardSession(ed: Pick<Editor, 'plan' | 'history' | 'commit'>, initial: Yard): YardSession {
  const plan = ed.plan;
  const original = plan.yard;
  const startingShape = JSON.stringify(initial);
  let published = original;
  const current = (): boolean => plan === ed.plan && plan.yard === published;

  function publish(value: Yard | undefined): void {
    published = value;
    if (value) plan.yard = value;
    else delete plan.yard;
    ed.history.save(plan);
  }
  function cancel(): void {
    if (current() && published !== original) publish(original);
  }
  return {
    current,
    save(yard) {
      if (!current()) return;
      // The next drag may change the draft in place. It must not touch a pending save.
      publish(JSON.stringify(yard) === startingShape ? original : structuredClone(yard));
    },
    cancel,
    apply(value) {
      if (!current()) return;
      // Deleting a plot created in this session must also remove its autosave.
      if (JSON.stringify(original) === JSON.stringify(value)) {
        cancel();
        return;
      }
      if (value) plan.yard = value;
      else delete plan.yard;
      ed.commit();
    },
  };
}
