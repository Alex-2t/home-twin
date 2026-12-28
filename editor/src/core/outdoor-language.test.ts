import test from 'node:test';
import assert from 'node:assert/strict';
import {setLang} from '../i18n/i18n.ts';

// The catalog translates its categories at module load, as in the browser.
test('a translated catalog still permits a car beside the house', async () => {
  setLang('ru');
  try {
    const {furnitureConflicts, isBesideHome} = await import('./layout.ts');
    const {readPlan} = await import('./plan-file.ts');
    const {default: house} = await import('../../demo/homes/house.ts');
    const plan = readPlan(JSON.stringify((await house()).DEMO));
    const car = plan.furniture.find(item => item.model === 'car')!;
    assert.equal(isBesideHome(plan, car), false);
    assert.equal(isBesideHome(plan, {...car, x: -10, y: -10}), true);
    assert.deepEqual([...furnitureConflicts(plan)], []);
  } finally {
    setLang('en');
  }
});
