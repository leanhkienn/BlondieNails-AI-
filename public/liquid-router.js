export const PAGE_ROUTES = [
  { id: 'home', path: '/', label: 'Home', title: 'The Blondie Nails — Modern Nail Studio in Malden, MA' },
  { id: 'work', path: '/work', label: 'Work', title: 'Recent Sets — The Blondie Nails' },
  { id: 'estimator', path: '/estimator', label: 'Estimator', title: 'Price Estimator — The Blondie Nails' },
  { id: 'menu', path: '/menu', label: 'Menu', title: 'Service Menu — The Blondie Nails' },
  { id: 'parking', path: '/parking', label: 'Parking', title: 'Parking Info — The Blondie Nails' },
  { id: 'book', path: '/book', label: 'Book', title: 'Book & Contact — The Blondie Nails' },
  { id: 'insights', path: '/insights', label: 'Insights', title: 'Click Insights — The Blondie Nails' }
];

const HASH_ALIASES = {
  '': 'home',
  top: 'home',
  home: 'home',
  work: 'work',
  estimator: 'estimator',
  menu: 'menu',
  'price-list': 'menu',
  parking: 'parking',
  book: 'book',
  insights: 'insights'
};

export function resolvePageFromLocation(pathname = '/', hash = '') {
  const cleanHash = String(hash || '').replace(/^#/, '').trim().toLowerCase();
  if (cleanHash && Object.prototype.hasOwnProperty.call(HASH_ALIASES, cleanHash)) {
    return HASH_ALIASES[cleanHash];
  }

  const normalizedPath = String(pathname || '/')
    .replace(/\/+$/, '')
    .toLowerCase() || '/';

  const matched = PAGE_ROUTES.find((route) => route.path === normalizedPath);
  return matched ? matched.id : 'home';
}

export function getRouteConfig(pageId) {
  return PAGE_ROUTES.find((route) => route.id === pageId) || PAGE_ROUTES[0];
}

export function getRoutePath(pageId) {
  return getRouteConfig(pageId).path;
}

export function getPageIndex(pageId) {
  const idx = PAGE_ROUTES.findIndex((route) => route.id === pageId);
  return idx === -1 ? 0 : idx;
}

export function getTransitionDirection(fromPageId, toPageId) {
  const fromIdx = getPageIndex(fromPageId);
  const toIdx = getPageIndex(toPageId);
  if (toIdx === fromIdx) return 0;
  return toIdx > fromIdx ? 1 : -1;
}

/**
 * Computes water-droplet bridge & squash-and-stretch geometry for the sliding
 * navbar droplet tracer as it travels between two button rects inside the nav track.
 */
export function computeDropletFlight(fromRect, toRect) {
  const startLeft = Number(fromRect?.left ?? toRect.left);
  const startWidth = Number(fromRect?.width ?? toRect.width);
  const endLeft = Number(toRect.left);
  const endWidth = Number(toRect.width);

  const deltaX = endLeft - startLeft;
  const distance = Math.abs(deltaX);
  const direction = deltaX === 0 ? 0 : deltaX > 0 ? 1 : -1;

  // Stretch horizontally like a sliding water bead proportional to travel distance
  const bridgeSpread = Math.min(distance * 0.42, 74);
  const midLeft = direction >= 0
    ? startLeft + deltaX * 0.34
    : endLeft + Math.abs(deltaX) * 0.22;
  const midWidth = Math.max(startWidth, endWidth) + bridgeSpread;

  // Subtle vertical thinning mid-flight, then plump rebound on landing
  const midScaleY = distance > 8 ? 0.86 : 0.94;
  const overshootX = direction * Math.min(distance * 0.055, 7);

  return {
    startLeft,
    startWidth,
    midLeft,
    midWidth,
    midScaleY,
    endLeft,
    endWidth,
    overshootX,
    direction,
    distance
  };
}
