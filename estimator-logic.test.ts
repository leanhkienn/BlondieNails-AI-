import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGN_ADDON_IDS,
  hasDesignAddon,
  getEstimatorStepNumbers,
  reconcileFingersSelection,
} from './public/estimator-logic.js';

test('hasDesignAddon detects simple or detailed design add-ons only', () => {
  assert.deepEqual(DESIGN_ADDON_IDS, ['design5', 'design10']);
  assert.equal(hasDesignAddon(new Set()), false);
  assert.equal(hasDesignAddon(new Set(['extracolor'])), false);
  assert.equal(hasDesignAddon(['extracolor']), false);
  assert.equal(hasDesignAddon(null), false);

  assert.equal(hasDesignAddon(new Set(['design5'])), true);
  assert.equal(hasDesignAddon(new Set(['design10'])), true);
  assert.equal(hasDesignAddon(new Set(['design5', 'extracolor'])), true);
  assert.equal(hasDesignAddon(['design10']), true);
});

test('getEstimatorStepNumbers hides finger question and renumbers removal to 4 unless design add-on is selected', () => {
  assert.deepEqual(getEstimatorStepNumbers(new Set()), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: null,
    removal: 4,
    showFingers: false,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['extracolor'])), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: null,
    removal: 4,
    showFingers: false,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['design5'])), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: 4,
    removal: 5,
    showFingers: true,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['design10', 'extracolor'])), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: 4,
    removal: 5,
    showFingers: true,
  });
});

test('reconcileFingersSelection clears hidden finger selection when no design add-on is active', () => {
  assert.equal(reconcileFingersSelection(new Set(['design5']), 'fingers1to4'), 'fingers1to4');
  assert.equal(reconcileFingersSelection(new Set(['design10']), 'fingers5to10'), 'fingers5to10');
  assert.equal(reconcileFingersSelection(new Set(['extracolor']), 'fingers1to4'), null);
  assert.equal(reconcileFingersSelection(new Set(), 'fingers5to10'), null);
  assert.equal(reconcileFingersSelection(new Set(['design5']), null), null);
});
