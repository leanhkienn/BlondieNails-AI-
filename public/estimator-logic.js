/**
 * Pure state helpers for The Blondie Nails interactive Price Estimator.
 * Controls conditional visibility of the finger-count question and dynamic
 * step numbering so UI rendering stays decoupled and unit-testable.
 */

export const DESIGN_ADDON_IDS = Object.freeze(['design5', 'design10']);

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

export function getEstimatorStepNumbers(selectedAddons) {
  const showFingers = hasDesignAddon(selectedAddons);
  return {
    base: 1,
    enhancement: 2,
    addons: 3,
    fingers: showFingers ? 4 : null,
    removal: showFingers ? 5 : 4,
    showFingers,
  };
}

export function reconcileFingersSelection(selectedAddons, fingersId) {
  if (!hasDesignAddon(selectedAddons)) {
    return null;
  }
  return fingersId || null;
}

export function isFingersSelectionRequired(selectedAddons, fingersId) {
  return hasDesignAddon(selectedAddons) && !fingersId;
}

export function getEstimatorTotalDisplay({ selectedAddons, fingersId, total = 0 }) {
  const needsFingers = isFingersSelectionRequired(selectedAddons, fingersId);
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

