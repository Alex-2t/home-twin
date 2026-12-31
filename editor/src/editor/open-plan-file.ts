import {FloorIdError, readPlan} from '../core/plan-file.ts';
import {NewerPlanError, newerPlanText} from '../core/plan-format.ts';
import type {Plan} from '../core/types.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor, EditorFlows} from './editor-types.ts';

/** Keep a rejection until the user dismisses it or a replacement actually opens. */
export function planFileOpener(
  banner: Editor['banner'],
  takePlan: EditorFlows['takePlan'],
): (file?: File) => Promise<void> {
  let dismissError: (() => void) | undefined;
  return async file => {
    if (!file) return;
    const previous = dismissError;
    let plan: Plan;
    try {
      plan = readPlan(await file.text());
    } catch (error) {
      const text =
        error instanceof FloorIdError
          ? t('Check the floor IDs. The current plan is unchanged.')
          : error instanceof NewerPlanError
            ? newerPlanText()
            : t("This isn't a plan file.");
      dismissError = banner(text, [[t('Got it'), () => banner()]], null, {look: true});
      return;
    }
    await takePlan(plan, 'file');
    previous?.();
    if (dismissError === previous) dismissError = undefined;
  };
}
