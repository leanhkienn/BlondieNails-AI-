import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGN_ADDON_IDS,
  REMOVAL_ONLY_BASE_ID,
  ESTIMATOR_BASE_SERVICES,
  ESTIMATOR_ENHANCEMENTS,
  ESTIMATOR_ADDONS,
  isRemovalOnlyMode,
  formatOptionPriceText,
  formatEstimateCopyItem,
  hasDesignAddon,
  getEstimatorStepNumbers,
  reconcileFingersSelection,
  isFingersSelectionRequired,
  getEstimatorTotalDisplay,
  buildSummaryRowDescriptors,
} from './public/estimator-logic.js';

test('buildSummaryRowDescriptors produces stable keys and swap signatures for full sets and removal-only', () => {
  const fullSetRows = buildSummaryRowDescriptors({
    items: [
      { key: 'base', label: 'Solid Color', price: 25 },
      { key: 'enhancement', label: 'Refill', price: 15 },
      { key: 'addon:design', label: 'Design Add-On (Simple)', price: 0, hidePrice: true },
    ],
    removal: { label: 'Free Removal w/ Full Set (Foreign or Our Set)', originalPrice: 15, price: 0 },
  });

  assert.deepEqual(
    fullSetRows.map((r) => ({ key: r.key, type: r.type, signature: r.signature })),
    [
      { key: 'base', type: 'paid', signature: 'Solid Color|25' },
      { key: 'enhancement', type: 'paid', signature: 'Refill|15' },
      { key: 'addon:design', type: 'paid', signature: 'Design Add-On (Simple)|hidden' },
      {
        key: 'removal:free',
        type: 'removal-free',
        signature: 'Free Removal w/ Full Set (Foreign or Our Set)|15|0',
      },
    ],
  );

  const removalOnlyRows = buildSummaryRowDescriptors({
    items: [{ key: 'base', label: 'Removal Only (No Set)', price: 15 }],
    removal: null,
  });

  assert.deepEqual(
    removalOnlyRows.map((r) => ({ key: r.key, type: r.type })),
    [
      { key: 'base', type: 'paid' },
      { key: 'removal:note', type: 'removal-note' },
    ],
  );
});

test('ESTIMATOR_ENHANCEMENTS includes Refill at $15 and ESTIMATOR_BASE_SERVICES includes Removal Only at $15', () => {
  const refill = ESTIMATOR_ENHANCEMENTS.find((e) => e.id === 'refill');
  const removalOnly = ESTIMATOR_BASE_SERVICES.find((b) => b.id === REMOVAL_ONLY_BASE_ID);

  assert.ok(refill);
  assert.equal(refill.name, 'Refill');
  assert.equal(refill.price, 15);

  assert.ok(removalOnly);
  assert.equal(removalOnly.name, 'Removal Only');
  assert.equal(removalOnly.price, 15);
  assert.equal(isRemovalOnlyMode(REMOVAL_ONLY_BASE_ID), true);
  assert.equal(isRemovalOnlyMode('solid'), false);
});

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

test('getEstimatorStepNumbers hides set steps for Removal Only and handles finger step numbering', () => {
  assert.deepEqual(getEstimatorStepNumbers(new Set()), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: null,
    removal: 4,
    showFingers: false,
    isRemovalOnly: false,
    showSetOptions: true,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['extracolor'])), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: null,
    removal: 4,
    showFingers: false,
    isRemovalOnly: false,
    showSetOptions: true,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['design5'])), {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: 4,
    removal: 5,
    showFingers: true,
    isRemovalOnly: false,
    showSetOptions: true,
  });

  assert.deepEqual(getEstimatorStepNumbers(new Set(['design10', 'extracolor']), REMOVAL_ONLY_BASE_ID), {
    base: 1,
    enhancement: null,
    addons: null,
    fingers: null,
    removal: null,
    showFingers: false,
    isRemovalOnly: true,
    showSetOptions: false,
  });
});

test('reconcileFingersSelection clears hidden finger selection when no design add-on or removal-only is active', () => {
  assert.equal(reconcileFingersSelection(new Set(['design5']), 'fingers1to4'), 'fingers1to4');
  assert.equal(reconcileFingersSelection(new Set(['design10']), 'fingers5to10'), 'fingers5to10');
  assert.equal(reconcileFingersSelection(new Set(['design10']), 'fingers5to10', REMOVAL_ONLY_BASE_ID), null);
  assert.equal(reconcileFingersSelection(new Set(['extracolor']), 'fingers1to4'), null);
  assert.equal(reconcileFingersSelection(new Set(), 'fingers5to10'), null);
  assert.equal(reconcileFingersSelection(new Set(['design5']), null), null);
});

test('mandatory finger selection gates total price until fingers are chosen for design add-ons, except in removal-only mode', () => {
  assert.equal(isFingersSelectionRequired(new Set(), null), false);
  assert.equal(isFingersSelectionRequired(new Set(['extracolor']), null), false);
  assert.equal(isFingersSelectionRequired(new Set(['design5']), null), true);
  assert.equal(isFingersSelectionRequired(new Set(['design10']), null), true);
  assert.equal(isFingersSelectionRequired(new Set(['design5']), 'fingers1to4'), false);
  assert.equal(isFingersSelectionRequired(new Set(['design10']), 'fingers5to10'), false);
  assert.equal(isFingersSelectionRequired(new Set(['design10']), null, REMOVAL_ONLY_BASE_ID), false);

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
    getEstimatorTotalDisplay({ selectedAddons: new Set(['design10']), fingersId: null, total: 15, baseId: REMOVAL_ONLY_BASE_ID }),
    { isReady: true, needsFingers: false, displayText: '$15' },
  );
  assert.deepEqual(
    getEstimatorTotalDisplay({ selectedAddons: new Set(['extracolor']), fingersId: null, total: 35 }),
    { isReady: true, needsFingers: false, displayText: '$35' },
  );
});

