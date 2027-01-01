/**
 * Pure, decoupled click-tracking classification, payload sanitization
 * (synchronized with firebase-blueprint.json), and analytics aggregation.
 */

export const VALID_CATEGORIES = Object.freeze(['tab', 'section', 'button', 'link', 'card', 'map']);

export const VALID_SECTIONS = Object.freeze([
  'header',
  'drawer',
  'home',
  'work',
  'estimator',
  'menu',
  'parking',
  'book',
  'footer',
  'lightbox',
]);

export const VALID_VIEWPORTS = Object.freeze(['mobile', 'tablet', 'desktop']);

export const MAX_ELEMENT_ID_LEN = 128;
export const MAX_LABEL_LEN = 120;
export const MAX_ROUTE_LEN = 40;
export const ELEMENT_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const ROUTE_REGEX = /^\/[a-z0-9-/]*$/;

export const SECTION_LABELS = Object.freeze({
  header: 'Top Navigation',
  drawer: 'Slide-Out Menu',
  home: 'Home Page',
  work: 'Recent Sets',
  estimator: 'Price Estimator',
  menu: 'Service Menu',
  parking: 'Parking Info',
  book: 'Book & Contact',
  footer: 'Footer',
  lightbox: 'Photo Lightbox',
});

export const CATEGORY_LABELS = Object.freeze({
  tab: 'Tab',
  section: 'Section',
  button: 'Button',
  link: 'Link',
  card: 'Card',
  map: 'Map Pin',
});

export function slugifyElementId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, MAX_ELEMENT_ID_LEN);

  if (!cleaned || !ELEMENT_ID_REGEX.test(cleaned)) {
    return 'unknown_element';
  }
  return cleaned;
}

export function sanitizeLabel(raw, fallback = 'Unnamed Control') {
  const collapsed = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL_LEN);
  return collapsed || fallback;
}

export function normalizeRoute(pathname) {
  const rawPath = String(pathname || '/').split('?')[0].split('#')[0].trim().toLowerCase();
  const prefixed = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const trimmed = prefixed.length > 1 ? prefixed.replace(/\/+$/, '') : '/';
  const safe = trimmed.replace(/[^a-z0-9-/]/g, '').slice(0, MAX_ROUTE_LEN) || '/';
  return ROUTE_REGEX.test(safe) ? safe : '/';
}

export function getViewportBucket(width) {
  const w = Number(width) || 0;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

export function sanitizeSection(section) {
  const normalized = String(section || '').trim().toLowerCase();
  return VALID_SECTIONS.includes(normalized) ? normalized : 'home';
}

export function sanitizeCategory(category) {
  const normalized = String(category || '').trim().toLowerCase();
  return VALID_CATEGORIES.includes(normalized) ? normalized : 'button';
}

/**
 * Produces validated payloads strictly conforming to firebase-blueprint.json
 * and firestore.rules before any Firestore mutation.
 */
export function buildTrackedElementPayload({
  elementId,
  label,
  category,
  section,
  route,
  viewport = 'desktop',
}) {
  const safeId = slugifyElementId(elementId);
  const safeLabel = sanitizeLabel(label, safeId);
  const safeCategory = sanitizeCategory(category);
  const safeSection = sanitizeSection(section);
  const safeRoute = normalizeRoute(route);
  const safeViewport = VALID_VIEWPORTS.includes(viewport) ? viewport : 'desktop';

  return {
    elementId: safeId,
    label: safeLabel,
    category: safeCategory,
    section: safeSection,
    route: safeRoute,
    viewport: safeViewport,
  };
}

/**
 * Determines which section a DOM node belongs to based on ancestors or active page.
 */
export function detectSectionFromElement(el, activePageId = 'home') {
  if (!el || typeof el.closest !== 'function') {
    return sanitizeSection(activePageId);
  }
  if (el.dataset?.trackSection) {
    return sanitizeSection(el.dataset.trackSection);
  }
  if (el.closest('#nav-drawer')) return 'drawer';
  if (el.closest('#lightbox')) return 'lightbox';
  if (el.closest('header.ersa-header')) return 'header';
  if (el.closest('.ersa-footer-shell')) return 'footer';

  const pageSection = el.closest('[data-page]');
  if (pageSection && pageSection.dataset?.page) {
    const pageId = pageSection.dataset.page;
    if (VALID_SECTIONS.includes(pageId)) {
      return pageId;
    }
  }
  return sanitizeSection(activePageId);
}

/**
 * Classifies any clicked interactive DOM element into a stable tracking descriptor.
 * Returns null for ignored containers (such as the Owner Insights dashboard).
 */
export function classifyDomTarget(rawTarget, activePageId = 'home') {
  if (!rawTarget || typeof rawTarget.closest !== 'function') return null;

  // Never track clicks inside the Owner Insights page or explicitly ignored controls
  if (rawTarget.closest('[data-track-ignore="true"]') || rawTarget.closest('#insights')) {
    return null;
  }

  const interactive = rawTarget.closest(
    '[data-track-id], button, a[href], [role="tab"], .ersa-map-pin',
  );
  if (!interactive) return null;
  if (interactive.closest('[data-track-ignore="true"]') || interactive.closest('#insights')) {
    return null;
  }

  const section = detectSectionFromElement(interactive, activePageId);

  // 1. Explicit data-track-id takes highest precedence
  if (interactive.dataset?.trackId) {
    const label =
      interactive.dataset.trackLabel ||
      interactive.getAttribute('aria-label') ||
      interactive.textContent ||
      interactive.dataset.trackId;
    const category = interactive.dataset.trackCategory || 'button';
    return {
      elementId: slugifyElementId(interactive.dataset.trackId),
      label: sanitizeLabel(label),
      category: sanitizeCategory(category),
      section,
    };
  }

  // 2. Portfolio photo zoom or estimate preset buttons
  if (interactive.classList.contains('open-lightbox')) {
    const cardTitle =
      interactive.closest('article')?.querySelector('h3')?.textContent?.trim() ||
      interactive.getAttribute('aria-label') ||
      'Set Photo';
    const cleanTitle = cardTitle.replace(/^Zoom\s+/i, '').trim();
    return {
      elementId: slugifyElementId(`card_zoom_${section}_${cleanTitle}`),
      label: sanitizeLabel(`Zoom Photo: ${cleanTitle}`),
      category: 'card',
      section,
    };
  }

  if (interactive.classList.contains('estimate-preset')) {
    const cardTitle =
      interactive.closest('article')?.querySelector('h3')?.textContent?.trim() || 'Set';
    return {
      elementId: slugifyElementId(`btn_estimate_similar_${section}_${cardTitle}`),
      label: sanitizeLabel(`Estimate Similar: ${cardTitle}`),
      category: 'button',
      section,
    };
  }

  // 3. Estimator option pills/cards
  if (interactive.dataset?.optionId) {
    const optName =
      interactive.querySelector('.font-semibold')?.textContent?.trim() ||
      interactive.dataset.optionId;
    return {
      elementId: slugifyElementId(`btn_est_${interactive.dataset.optionId}`),
      label: sanitizeLabel(`Estimator: ${optName}`),
      category: 'button',
      section: 'estimator',
    };
  }

  // 4. Parking selector pills
  if (interactive.dataset?.parkingId) {
    const lotName =
      interactive.querySelector('.parking-btn-label')?.textContent?.trim() ||
      interactive.dataset.parkingId;
    return {
      elementId: slugifyElementId(`btn_parking_${interactive.dataset.parkingId}`),
      label: sanitizeLabel(`Parking: ${lotName}`),
      category: 'button',
      section: 'parking',
    };
  }

  // 5. Hero carousel dots
  if (interactive.dataset?.heroDot !== undefined) {
    const slideNum = Number(interactive.dataset.heroDot) + 1;
    return {
      elementId: slugifyElementId(`btn_hero_dot_${slideNum}`),
      label: sanitizeLabel(`Hero Carousel Slide ${slideNum}`),
      category: 'button',
      section: 'home',
    };
  }

  // 6. Explore The Studio category tiles (section tiles)
  if (interactive.classList.contains('ersa-category-tile')) {
    const tileLabel = interactive.textContent?.trim() || interactive.dataset?.route || 'Section';
    return {
      elementId: slugifyElementId(`section_tile_${interactive.dataset?.route || tileLabel}`),
      label: sanitizeLabel(`Explore Tile: ${tileLabel}`),
      category: 'section',
      section,
    };
  }

  // 7. Navigation tabs (header desktop nav, header Book CTA, drawer nav, footer nav)
  if (interactive.dataset?.route) {
    const targetRoute = interactive.dataset.route;
    if (targetRoute === 'insights') return null;

    const text =
      interactive.getAttribute('aria-label') ||
      interactive.textContent?.trim() ||
      targetRoute;
    const isNavTab =
      section === 'header' || section === 'drawer' || interactive.classList.contains('ersa-nav-link');
    const prefix = isNavTab ? 'tab' : 'btn_nav';
    const placement =
      section === 'header'
        ? interactive.classList.contains('ersa-wordmark')
          ? 'logo'
          : interactive.classList.contains('ersa-header-icon-btn')
            ? 'icon'
            : 'header'
        : section;

    return {
      elementId: slugifyElementId(`${prefix}_${placement}_${targetRoute}`),
      label: sanitizeLabel(
        isNavTab
          ? `${SECTION_LABELS[section] || section}: ${text}`
          : `${text} (${SECTION_LABELS[section] || section})`,
      ),
      category: isNavTab ? 'tab' : 'button',
      section,
    };
  }

  // 8. Generic buttons and links (every single remaining button/link)
  const rawLabel =
    interactive.getAttribute('aria-label') ||
    interactive.textContent?.trim() ||
    interactive.id ||
    interactive.getAttribute('href') ||
    'Control';
  const isAnchor = interactive.tagName === 'A';
  const isExternalBtn =
    isAnchor &&
    (interactive.classList.contains('ersa-btn-black') ||
      interactive.classList.contains('ersa-btn-outline') ||
      interactive.classList.contains('ersa-btn-hero-frosted') ||
      interactive.classList.contains('ersa-btn-hero-outline'));
  const category = isAnchor && !isExternalBtn ? 'link' : 'button';
  const idSeed = interactive.id
    ? `${category}_${interactive.id}`
    : `${category}_${section}_${rawLabel}`;

  return {
    elementId: slugifyElementId(idSeed),
    label: sanitizeLabel(rawLabel),
    category,
    section,
  };
}

/**
 * Pure analytics summarizer for the Owner Insights Dashboard.
 */
export function summarizeAnalytics(counters = [], filters = {}) {
  const safeCounters = Array.isArray(counters)
    ? counters
        .filter((item) => item && typeof item.clickCount === 'number' && item.clickCount > 0)
        .map((item) => ({
          ...item,
          clickCount: Math.max(0, Math.floor(item.clickCount)),
        }))
    : [];

  const totalClicks = safeCounters.reduce((sum, item) => sum + item.clickCount, 0);
  const uniqueElements = safeCounters.length;

  // Roll up most clicked tabs (category === 'tab')
  const tabRows = safeCounters
    .filter((item) => item.category === 'tab')
    .sort((a, b) => b.clickCount - a.clickCount || a.label.localeCompare(b.label));
  const totalTabClicks = tabRows.reduce((sum, item) => sum + item.clickCount, 0);
  const tabBreakdown = tabRows.map((item) => ({
    ...item,
    sharePct: totalTabClicks > 0 ? Math.round((item.clickCount / totalTabClicks) * 1000) / 10 : 0,
  }));

  // Roll up most clicked sections across all elements
  const sectionMap = new Map();
  for (const item of safeCounters) {
    const key = sanitizeSection(item.section);
    const prev = sectionMap.get(key) || {
      section: key,
      label: SECTION_LABELS[key] || key,
      clickCount: 0,
      elementCount: 0,
    };
    prev.clickCount += item.clickCount;
    prev.elementCount += 1;
    sectionMap.set(key, prev);
  }
  const sectionBreakdown = Array.from(sectionMap.values())
    .sort((a, b) => b.clickCount - a.clickCount || a.label.localeCompare(b.label))
    .map((item) => ({
      ...item,
      sharePct: totalClicks > 0 ? Math.round((item.clickCount / totalClicks) * 1000) / 10 : 0,
    }));

  // Top non-tab button/action
  const actionRows = safeCounters
    .filter((item) => item.category !== 'tab')
    .sort((a, b) => b.clickCount - a.clickCount || a.label.localeCompare(b.label));

  // Filter full element leaderboard
  const filterCat = filters.category && filters.category !== 'all' ? filters.category : null;
  const filterSec = filters.section && filters.section !== 'all' ? filters.section : null;
  const queryText = String(filters.query || '').trim().toLowerCase();

  const filtered = safeCounters
    .filter((item) => {
      if (filterCat && item.category !== filterCat) return false;
      if (filterSec && item.section !== filterSec) return false;
      if (queryText) {
        const hay = `${item.label} ${item.elementId} ${item.section} ${item.category} ${item.route}`.toLowerCase();
        if (!hay.includes(queryText)) return false;
      }
      return true;
    })
    .sort((a, b) => b.clickCount - a.clickCount || a.label.localeCompare(b.label))
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
      sharePct: totalClicks > 0 ? Math.round((item.clickCount / totalClicks) * 1000) / 10 : 0,
    }));

  return {
    totalClicks,
    uniqueElements,
    totalTabClicks,
    topTab: tabBreakdown[0] || null,
    topSection: sectionBreakdown[0] || null,
    topButton: actionRows[0] || null,
    tabBreakdown,
    sectionBreakdown,
    leaderboard: filtered,
  };
}

export function buildCsvExport(counters = []) {
  const header = ['Rank', 'Element ID', 'Label', 'Category', 'Section', 'Route', 'Clicks', 'Last Clicked'];
  const sorted = [...counters].sort((a, b) => (b.clickCount || 0) - (a.clickCount || 0));
  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = sorted.map((item, idx) => {
    const ts =
      item.lastClickedAt && typeof item.lastClickedAt.toDate === 'function'
        ? item.lastClickedAt.toDate().toISOString()
        : item.lastClickedAt
          ? String(item.lastClickedAt)
          : '';
    return [
      idx + 1,
      item.elementId,
      item.label,
      item.category,
      item.section,
      item.route,
      item.clickCount,
      ts,
    ]
      .map(escapeCsv)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

export const OWNER_IGNORE_STORAGE_KEY = 'blondie_ignore_owner_clicks';

export function readIgnoreDeviceFlag(storage) {
  try {
    return storage?.getItem?.(OWNER_IGNORE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeIgnoreDeviceFlag(storage, enabled) {
  const next = Boolean(enabled);
  try {
    if (next) {
      storage?.setItem?.(OWNER_IGNORE_STORAGE_KEY, 'true');
    } else {
      storage?.removeItem?.(OWNER_IGNORE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return next;
}

/**
 * Detects any preview, local development, or AI Studio preview environment
 * so testing interactions never pollute live Owner Insights analytics.
 * @param {{
 *   hostname?: string,
 *   protocol?: string,
 *   search?: string,
 *   isEmbedded?: boolean,
 *   ancestorOrigins?: Iterable<string> | ArrayLike<string>,
 *   referrer?: string,
 * }} [env]
 */
export function isPreviewEnvironment({
  hostname = '',
  protocol = '',
  search = '',
  isEmbedded = false,
  ancestorOrigins = [],
  referrer = '',
} = {}) {
  // Standalone storefront never legitimately runs inside an iframe;
  // any embedded frame (such as AI Studio Preview in Chrome/Safari/Firefox) is preview mode.
  if (isEmbedded) {
    return true;
  }

  const proto = String(protocol || '').trim().toLowerCase();
  if (proto === 'file:') {
    return true;
  }

  const host = String(hostname || '').trim().toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-') ||
    host.includes('aistudio') ||
    host.endsWith('.scf.usercontent.goog') ||
    host.endsWith('.usercontent.goog') ||
    host.endsWith('.googleusercontent.com') ||
    host.endsWith('.cloudworkstations.dev') ||
    host.endsWith('.idx.google.com') ||
    host.endsWith('.webcontainer.io') ||
    host.endsWith('.stackblitz.io') ||
    host.endsWith('.csb.app') ||
    host.startsWith('preview.') ||
    host.startsWith('staging.') ||
    host.startsWith('dev.') ||
    host.startsWith('deploy-preview-') ||
    (host.includes('--') && host.endsWith('.netlify.app')) ||
    (host.includes('--') && (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com'))) ||
    (host.includes('---') && host.endsWith('.run.app'))
  ) {
    return true;
  }

  const searchStr = String(search || '').trim().toLowerCase();
  if (/[?&](preview|no_track|notrack)=(1|true)(&|$)/.test(searchStr)) {
    return true;
  }

  const origins = Array.isArray(ancestorOrigins) ? ancestorOrigins : Array.from(ancestorOrigins || []);
  const candidates = [...origins, String(referrer || '')].map((s) => String(s || '').toLowerCase());
  if (
    candidates.some(
      (entry) =>
        entry.includes('aistudio.google.com') ||
        entry.includes('ais-dev-') ||
        entry.includes('ais-pre-') ||
        entry.includes('scf.usercontent.goog') ||
        entry.includes('usercontent.goog'),
    )
  ) {
    return true;
  }

  return false;
}

export function shouldSkipClickTracking({
  isAdmin = false,
  ignoreDeviceFlag = false,
  isPreview = false,
} = {}) {
  return Boolean(isAdmin || ignoreDeviceFlag || isPreview);
}


