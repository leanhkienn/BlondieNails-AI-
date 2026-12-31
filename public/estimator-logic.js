/**
 * Pure state helpers for The Blondie Nails interactive Price Estimator.
 * Controls conditional visibility of the finger-count question and dynamic
 * step numbering so UI rendering stays decoupled and unit-testable.
 */

export const DESIGN_ADDON_IDS = Object.freeze(['design5', 'design10']);
export const REMOVAL_ONLY_BASE_ID = 'removal-only';

export const ESTIMATOR_BASE_SERVICES = Object.freeze([
  Object.freeze({
    id: 'solid',
    name: 'Solid Color',
    price: 25,
    desc: 'Classic single-color gel set',
  }),
  Object.freeze({
    id: 'cateye',
    name: 'Cat Eye Color',
    price: 30,
    desc: 'Magnetic velvet shimmer (+$5)',
  }),
  Object.freeze({
    id: 'presson',
    name: 'Press-On Set',
    price: 25,
    desc: 'Custom sized press-on nails',
  }),
  Object.freeze({
    id: REMOVAL_ONLY_BASE_ID,
    name: 'Removal Only',
    label: 'Removal Only (No Set)',
    price: 15,
    desc: 'Soak-off only, without a full set',
  }),
]);

export const ESTIMATOR_ENHANCEMENTS = Object.freeze([
  Object.freeze({
    id: 'gelx',
    name: 'Gel X',
    price: 15,
    desc: 'Soft gel extensions',
  }),
  Object.freeze({
    id: 'builder',
    name: 'Builder Gel',
    price: 15,
    desc: 'Added strength & structure',
  }),
  Object.freeze({
    id: 'refill',
    name: 'Refill',
    price: 15,
    desc: 'Fill & rebalance existing set',
  }),
]);

export const ESTIMATOR_ADDONS = Object.freeze([
  Object.freeze({
    id: 'design5',
    name: 'Design Add-On (Simple)',
    price: 0,
    hidePrice: true,
    desc: 'Minimalist art or accent nails',
    group: 'design',
  }),
  Object.freeze({
    id: 'design10',
    name: 'Design Add-On (Detailed)',
    price: 5,
    hidePrice: false,
    desc: 'Intricate art, charms, or 3D',
    group: 'design',
  }),
  Object.freeze({
    id: 'extracolor',
    name: 'Extra Color (>1)',
    price: 10,
    hidePrice: false,
    desc: 'Multi-color, French, ombré, or chrome',
    group: 'color',
  }),
]);

export function isRemovalOnlyMode(baseId) {
  return baseId === REMOVAL_ONLY_BASE_ID;
}

export function formatOptionPriceText({ price = 0, prefix = '$', hidePrice = false } = {}) {
  if (hidePrice) return '';
  return `${prefix}${price}`;
}

export function formatEstimateCopyItem(item) {
  if (!item) return '';
  if (item.hidePrice) return item.label;
  return `${item.label} ($${item.price})`;
}

export function hasDesignAddon(selectedAddons) {
  if (!selectedAddons) return false;
  if (typeof selectedAddons.has === 'function') {
    return DESIGN_ADDON_IDS.some((id) => selectedAddons.has(id));
  }
  if (Array.isArray(selectedAddons)) {
    return DESIGN_ADDON_IDS.some((id) => selectedAddons.includes(id));
  }
  return false;
}

export function getEstimatorStepNumbers(selectedAddons, baseId = 'solid') {
  const removalOnly = isRemovalOnlyMode(baseId);
  const showFingers = !removalOnly && hasDesignAddon(selectedAddons);
  return {
    base: 1,
    enhancement: removalOnly ? null : 2,
    addons: removalOnly ? null : 3,
    fingers: showFingers ? 4 : null,
    removal: removalOnly ? null : showFingers ? 5 : 4,
    showFingers,
    isRemovalOnly: removalOnly,
    showSetOptions: !removalOnly,
  };
}

export function reconcileFingersSelection(selectedAddons, fingersId, baseId = 'solid') {
  if (isRemovalOnlyMode(baseId) || !hasDesignAddon(selectedAddons)) {
    return null;
  }
  return fingersId || null;
}

export function isFingersSelectionRequired(selectedAddons, fingersId, baseId = 'solid') {
  if (isRemovalOnlyMode(baseId)) return false;
  return hasDesignAddon(selectedAddons) && !fingersId;
}

export function getEstimatorTotalDisplay({ selectedAddons, fingersId, total = 0, baseId = 'solid' }) {
  const needsFingers = isFingersSelectionRequired(selectedAddons, fingersId, baseId);
  if (needsFingers) {
    return {
      isReady: false,
      needsFingers: true,
      displayText: '—',
    };
  }
  return {
    isReady: true,
    needsFingers: false,
    displayText: `$${total}`,
  };
}

/**
 * Builds keyed row descriptors for the Estimator Live Summary so DOM updates can
 * smoothly fade/glide added, removed, and swapped rows without resetting the list.
 * @param {{
 *   items?: Array<{ key?: string, label: string, price: number, hidePrice?: boolean }>,
 *   removal?: { label: string, originalPrice: number, price: number } | null
 * }} params
 */
export function buildSummaryRowDescriptors({ items = [], removal = null } = {}) {
  const rows = items.map((item, idx) => {
    const key = item.key || `item:${idx}`;
    const hidePrice = Boolean(item.hidePrice);
    return {
      key,
      type: 'paid',
      label: item.label,
      price: item.price,
      hidePrice,
      signature: `${item.label}|${hidePrice ? 'hidden' : item.price}`,
    };
  });

  if (removal) {
    rows.push({
      key: 'removal:free',
      type: 'removal-free',
      label: removal.label,
      originalPrice: removal.originalPrice,
      price: removal.price,
      signature: `${removal.label}|${removal.originalPrice}|${removal.price}`,
    });
  } else {
    rows.push({
      key: 'removal:note',
      type: 'removal-note',
      label: 'Removal is only free ($0) when booked with a full set.',
      signature: 'removal-note',
    });
  }

  return rows;
}

