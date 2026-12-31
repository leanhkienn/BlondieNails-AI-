import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGN_ADDON_IDS,
  ESTIMATOR_ADDONS,
  formatOptionPriceText,
  formatEstimateCopyItem,
  hasDesignAddon,
  getEstimatorStepNumbers,
  reconcileFingersSelection,
  isFingersSelectionRequired,
  getEstimatorTotalDisplay,
} from './public/estimator-logic.js';

test('ESTIMATOR_ADDONS sets Simple design to $0 with no displayed price and Detailed design to $5', () => {
  const simple = ESTIMATOR_ADDONS.find((a) => a.id === 'design5');
  const detailed = ESTIMATOR_ADDONS.find((a) => a.id === 'design10');
  const extraColor = ESTIMATOR_ADDONS.find((a) => a.id === 'extracolor');

  assert.ok(simple);
  assert.equal(simple.price, 0);
  assert.equal(simple.hidePrice, true);
  assert.equal(formatOptionPriceText({ price: simple.price, prefix: '+$', hidePrice: simple.hidePrice }), '');
  assert.equal(formatEstimateCopyItem({ label: simple.name, price: simple.price, hidePrice: simple.hidePrice }), 'Design Add-On (Simple)');

  assert.ok(detailed);
  assert.equal(detailed.price, 5);
  assert.equal(detailed.hidePrice, false);
  assert.equal(formatOptionPriceText({ price: detailed.price, prefix: '+$', hidePrice: detailed.hidePrice }), '+$5');
  assert.equal(formatEstimateCopyItem({ label: detailed.name, price: detailed.price, hidePrice: detailed.hidePrice }), 'Design Add-On (Detailed) ($5)');

  assert.ok(extraColor);
  assert.equal(extraColor.price, 10);
  assert.equal(extraColor.hidePrice, false);
});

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

test('mandatory finger selection gates total price until fingers are chosen for design add-ons', () => {
  assert.equal(isFingersSelectionRequired(new Set(), null), false);
  assert.equal(isFingersSelectionRequired(new Set(['extracolor']), null), false);
  assert.equal(isFingersSelectionRequired(new Set(['design5']), null), true);
  assert.equal(isFingersSelectionRequired(new Set(['design10']), null), true);
  assert.equal(isFingersSelectionRequired(new Set(['design5']), 'fingers1to4'), false);
  assert.equal(isFingersSelectionRequired(new Set(['design10']), 'fingers5to10'), false);

  assert.deepEqual(
    getEstimatorTotalDisplay({ selectedAddons: new Set(['design5']), fingersId: null, total: 25 }),
    { isReady: false, needsFingers: true, displayText: '—' },
  );
  assert.deepEqual(
    getEstimatorTotalDisplay({ selectedAddons: new Set(['design5']), fingersId: 'fingers1to4', total: 30 }),
    { isReady: true, needsFingers: false, displayText: '$30' },
  );
  assert.deepEqual(
    getEstimatorTotalDisplay({ selectedAddons: new Set(['design10']), fingersId: 'fingers1to4', total: 35 }),
    { isReady: true, needsFingers: false, displayText: '$35' },
  );
  assert.deepEqual(
    getEstimatorTotalDisplay({ selectedAddons: new Set(['extracolor']), fingersId: null, total: 35 }),
    { isReady: true, needsFingers: false, displayText: '$35' },
  );
});

