/**
 * Pure state helpers for The Blondie Nails interactive Price Estimator.
 * Controls conditional visibility of the finger-count question and dynamic
 * step numbering so UI rendering stays decoupled and unit-testable.
 */

export const DESIGN_ADDON_IDS = Object.freeze(['design5', 'design10']);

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

