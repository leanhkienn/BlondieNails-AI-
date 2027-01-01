import test from 'node:test';
import assert from 'node:assert/strict';
import {
  slugifyElementId,
  normalizeRoute,
  getViewportBucket,
  buildTrackedElementPayload,
  classifyDomTarget,
  summarizeAnalytics,
  buildCsvExport,
  ELEMENT_ID_REGEX,
  ROUTE_REGEX,
  MAX_ELEMENT_ID_LEN,
  MAX_LABEL_LEN,
  MAX_ROUTE_LEN,
  OWNER_IGNORE_STORAGE_KEY,
  readIgnoreDeviceFlag,
  writeIgnoreDeviceFlag,
  isPreviewEnvironment,
  shouldSkipClickTracking,
} from './public/click-analytics.js';

function createMockNode({
  tagName = 'BUTTON',
  id = '',
  classes = [],
  dataset = {},
  attrs = {},
  textContent = '',
  parent = null,
}: {
  tagName?: string;
  id?: string;
  classes?: string[];
  dataset?: Record<string, string>;
  attrs?: Record<string, string>;
  textContent?: string;
  parent?: any;
}) {
  const node: any = {
    tagName,
    id,
    dataset,
    textContent,
    classList: {
      contains: (c: string) => classes.includes(c),
    },
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    querySelector: () => null,
    closest(selector: string) {
      const parts = selector.split(',').map((s) => s.trim());
      let cur: any = this;
      while (cur) {
        for (const p of parts) {
          if (p === 'button' && cur.tagName === 'BUTTON') return cur;
          if (p === 'a[href]' && cur.tagName === 'A' && cur.getAttribute('href')) return cur;
          if (p === '[data-track-id]' && cur.dataset?.trackId) return cur;
          if (p === '[data-track-ignore="true"]' && cur.dataset?.trackIgnore === 'true') return cur;
          if (p === '#insights' && cur.id === 'insights') return cur;
          if (p === '#nav-drawer' && cur.id === 'nav-drawer') return cur;
          if (p === '#lightbox' && cur.id === 'lightbox') return cur;
          if (p === 'header.ersa-header' && cur.tagName === 'HEADER' && cur.classList.contains('ersa-header')) return cur;
          if (p === '.ersa-footer-shell' && cur.classList.contains('ersa-footer-shell')) return cur;
          if (p === '[data-page]' && cur.dataset?.page) return cur;
          if (p === 'article' && cur.tagName === 'ARTICLE') return cur;
        }
        cur = cur.parent;
      }
      return null;
    },
    parent,
  };
  return node;
}

test('click-analytics sanitizes IDs, labels, routes, and payloads within blueprint limits', () => {
  const longId = 'Button! With @Special#Chars ' + 'x'.repeat(200);
  const slug = slugifyElementId(longId);
  assert.ok(slug.length <= MAX_ELEMENT_ID_LEN);
  assert.match(slug, ELEMENT_ID_REGEX);

  const safeRoute = normalizeRoute('/WORK/?utm_source=ig#top');
  assert.equal(safeRoute, '/work');
  assert.match(safeRoute, ROUTE_REGEX);
  assert.ok(normalizeRoute('/' + 'a'.repeat(100)).length <= MAX_ROUTE_LEN);

  assert.equal(getViewportBucket(390), 'mobile');
  assert.equal(getViewportBucket(768), 'tablet');
  assert.equal(getViewportBucket(1440), 'desktop');

  const payload = buildTrackedElementPayload({
    elementId: 'Tab / Header / Work!',
    label: 'A'.repeat(200),
    category: 'invalid_cat',
    section: 'invalid_sec',
    route: '/Work?foo=bar',
    viewport: 'desktop',
  });
  assert.match(payload.elementId, ELEMENT_ID_REGEX);
  assert.equal(payload.label.length, MAX_LABEL_LEN);
  assert.equal(payload.category, 'button');
  assert.equal(payload.section, 'home');
  assert.equal(payload.route, '/work');
  assert.equal(payload.viewport, 'desktop');
});

test('classifyDomTarget classifies tabs, buttons, estimator options, parking lots, and ignores Owner Insights', () => {
  const header = createMockNode({ tagName: 'HEADER', classes: ['ersa-header'] });
  const workTab = createMockNode({
    tagName: 'A',
    classes: ['ersa-nav-link'],
    dataset: { route: 'work' },
    attrs: { href: '/work' },
    textContent: 'Work',
    parent: header,
  });
  const tabDesc = classifyDomTarget(workTab, 'home');
  assert.deepEqual(tabDesc, {
    elementId: 'tab_header_work',
    label: 'Top Navigation: Work',
    category: 'tab',
    section: 'header',
  });

  const estPage = createMockNode({ tagName: 'SECTION', dataset: { page: 'estimator' } });
  const gelXBtn = createMockNode({
    tagName: 'BUTTON',
    dataset: { optionId: 'gelx' },
    textContent: 'Gel X +$15',
    parent: estPage,
  });
  const estDesc = classifyDomTarget(gelXBtn, 'estimator');
  assert.equal(estDesc?.elementId, 'btn_est_gelx');
  assert.equal(estDesc?.category, 'button');
  assert.equal(estDesc?.section, 'estimator');

  const insightsPage = createMockNode({ tagName: 'SECTION', id: 'insights', dataset: { trackIgnore: 'true' } });
  const refreshBtn = createMockNode({
    tagName: 'BUTTON',
    id: 'insights-refresh-btn',
    textContent: 'Refresh',
    parent: insightsPage,
  });
  assert.equal(classifyDomTarget(refreshBtn, 'insights'), null);
});

test('summarizeAnalytics ranks tabs, sections, buttons, supports filtering, and exports CSV', () => {
  const counters = [
    { elementId: 'tab_header_work', label: 'Top Navigation: Work', category: 'tab', section: 'header', route: '/', clickCount: 18 },
    { elementId: 'tab_header_estimator', label: 'Top Navigation: Estimator', category: 'tab', section: 'header', route: '/', clickCount: 32 },
    { elementId: 'btn_est_gelx', label: 'Estimator: Gel X', category: 'button', section: 'estimator', route: '/estimator', clickCount: 25 },
    { elementId: 'map_pin_gateway_garage', label: 'Map Pin: Gateway Garage', category: 'map', section: 'parking', route: '/parking', clickCount: 5 },
  ];

  const summary = summarizeAnalytics(counters);
  assert.equal(summary.totalClicks, 80);
  assert.equal(summary.uniqueElements, 4);
  assert.equal(summary.topTab?.elementId, 'tab_header_estimator');
  assert.equal(summary.topTab?.sharePct, 64);
  assert.equal(summary.topSection?.section, 'header');
  assert.equal(summary.topSection?.clickCount, 50);
  assert.equal(summary.topButton?.elementId, 'btn_est_gelx');

  const filtered = summarizeAnalytics(counters, { category: 'map', query: 'gateway' });
  assert.equal(filtered.leaderboard.length, 1);
  assert.equal(filtered.leaderboard[0].elementId, 'map_pin_gateway_garage');

  const csv = buildCsvExport(counters);
  assert.match(csv, /^Rank,Element ID,Label,Category,Section,Route,Clicks,Last Clicked/);
  assert.match(csv, /tab_header_estimator/);
});

test('owner click exclusion skips clicks for signed-in admins and ignored devices', () => {
  assert.equal(shouldSkipClickTracking(), false);
  assert.equal(shouldSkipClickTracking({ isAdmin: false, ignoreDeviceFlag: false }), false);
  assert.equal(shouldSkipClickTracking({ isAdmin: true, ignoreDeviceFlag: false }), true);
  assert.equal(shouldSkipClickTracking({ isAdmin: false, ignoreDeviceFlag: true }), true);
  assert.equal(shouldSkipClickTracking({ isAdmin: true, ignoreDeviceFlag: true }), true);

  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };

  assert.equal(readIgnoreDeviceFlag(mockStorage), false);
  assert.equal(writeIgnoreDeviceFlag(mockStorage, true), true);
  assert.equal(backing.get(OWNER_IGNORE_STORAGE_KEY), 'true');
  assert.equal(readIgnoreDeviceFlag(mockStorage), true);

  assert.equal(writeIgnoreDeviceFlag(mockStorage, false), false);
  assert.equal(backing.has(OWNER_IGNORE_STORAGE_KEY), false);
  assert.equal(readIgnoreDeviceFlag(mockStorage), false);

  const brokenStorage = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(readIgnoreDeviceFlag(null), false);
  assert.equal(readIgnoreDeviceFlag(brokenStorage), false);
  assert.equal(writeIgnoreDeviceFlag(brokenStorage, true), true);

  assert.equal(shouldSkipClickTracking({ isPreview: true }), true);
  assert.equal(
    isPreviewEnvironment({ hostname: 'ais-dev-wuz66adnainb4twiubjs6o-782160457177.us-west2.run.app' }),
    true,
  );
  assert.equal(
    isPreviewEnvironment({ hostname: 'ais-pre-wuz66adnainb4twiubjs6o-782160457177.us-west2.run.app' }),
    true,
  );
  assert.equal(
    isPreviewEnvironment({ hostname: 'ea12aebd.scf.usercontent.goog' }),
    true,
  );
  assert.equal(
    isPreviewEnvironment({ hostname: 'deploy-preview-14--theblondienails.netlify.app' }),
    true,
  );
  assert.equal(
    isPreviewEnvironment({ hostname: 'theblondienails--preview-abc.web.app' }),
    true,
  );
  assert.equal(isPreviewEnvironment({ hostname: 'localhost' }), true);
  assert.equal(isPreviewEnvironment({ hostname: '127.0.0.1' }), true);
  // Any iframe embed (e.g. AI Studio preview on Safari/Firefox without ancestorOrigins or referrer)
  assert.equal(
    isPreviewEnvironment({
      hostname: 'the-blondie-nails.run.app',
      isEmbedded: true,
      ancestorOrigins: [],
      referrer: '',
    }),
    true,
  );
  // Opened directly from AI Studio referrer
  assert.equal(
    isPreviewEnvironment({
      hostname: 'theblondienails.com',
      isEmbedded: false,
      referrer: 'https://aistudio.google.com/',
    }),
    true,
  );
  // Explicit preview query parameter
  assert.equal(
    isPreviewEnvironment({
      hostname: 'theblondienails.com',
      search: '?preview=true',
    }),
    true,
  );
  // Live production traffic stays tracked normally
  assert.equal(
    isPreviewEnvironment({
      hostname: 'theblondienails.com',
      isEmbedded: false,
      ancestorOrigins: [],
      referrer: 'https://l.instagram.com/',
    }),
    false,
  );
  assert.equal(
    isPreviewEnvironment({
      hostname: 'theblondienails.netlify.app',
      isEmbedded: false,
    }),
    false,
  );
  assert.equal(
    isPreviewEnvironment({
      hostname: 'blondie-nails-prod-782160457177.us-west2.run.app',
      isEmbedded: false,
    }),
    false,
  );
});


