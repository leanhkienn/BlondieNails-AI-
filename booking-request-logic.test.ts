import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_THREE_HOUR_SLOTS,
  MAX_PROPOSED_SLOTS,
  BOOKING_SHEET_HEADERS,
  buildCalendarMonthGrid,
  toggleProposedSlot,
  validateAndBuildBookingRequest,
  sanitizeSheetCell,
  formatBookingRequestSheetRow,
  isSafeGoogleSheetUrl,
  buildInstagramBookingMessage,
  buildInstagramDmUrl,
  getInstagramRedirectStrategy,
  formatCooldownDuration,
  readClientBookingCooldown,
  writeClientBookingCooldown,
} from './public/booking-request-logic.js';

test('DAILY_THREE_HOUR_SLOTS covers 9:00 AM to 11:00 PM in 3-hour sessions only', () => {
  assert.equal(DAILY_THREE_HOUR_SLOTS.length, 12);
  assert.equal(DAILY_THREE_HOUR_SLOTS[0].startKey, '09:00');
  assert.equal(DAILY_THREE_HOUR_SLOTS[0].rangeLabel, '9:00 AM – 12:00 PM');
  const last = DAILY_THREE_HOUR_SLOTS[DAILY_THREE_HOUR_SLOTS.length - 1];
  assert.equal(last.startKey, '20:00');
  assert.equal(last.endKey, '23:00');
  assert.equal(last.rangeLabel, '8:00 PM – 11:00 PM');
  for (const slot of DAILY_THREE_HOUR_SLOTS) {
    assert.equal(slot.endHour - slot.startHour, 3);
    assert.ok(slot.startHour >= 9 && slot.endHour <= 23);
  }
});

test('buildCalendarMonthGrid marks past days disabled and identifies today accurately', () => {
  const grid = buildCalendarMonthGrid(2027, 0, '2027-01-10'); // Jan 2027
  assert.equal(grid.monthLabel, 'January 2027');
  const day9 = grid.cells.find((c) => c.isoDate === '2027-01-09');
  const day10 = grid.cells.find((c) => c.isoDate === '2027-01-10');
  const day11 = grid.cells.find((c) => c.isoDate === '2027-01-11');
  assert.equal(day9?.isPast, true);
  assert.equal(day10?.isPast, false);
  assert.equal(day10?.isToday, true);
  assert.equal(day11?.isPast, false);
  assert.equal(day11?.isToday, false);
});

test('toggleProposedSlot adds, removes, sorts, and enforces max 3 preferred slots', () => {
  let state = toggleProposedSlot([], '2027-01-15', '14:00');
  assert.equal(state.action, 'added');
  assert.equal(state.slots.length, 1);

  state = toggleProposedSlot(state.slots, '2027-01-12', '09:00');
  assert.equal(state.action, 'added');
  assert.equal(state.slots[0].isoDate, '2027-01-12'); // chronologically sorted

  state = toggleProposedSlot(state.slots, '2027-01-18', '20:00');
  assert.equal(state.slots.length, MAX_PROPOSED_SLOTS);

  const fourth = toggleProposedSlot(state.slots, '2027-01-19', '10:00');
  assert.equal(fourth.action, 'limit');
  assert.equal(fourth.slots.length, MAX_PROPOSED_SLOTS);

  const removed = toggleProposedSlot(state.slots, '2027-01-15', '14:00');
  assert.equal(removed.action, 'removed');
  assert.equal(removed.slots.length, 2);

  const invalid = toggleProposedSlot([], '2027-01-15', '21:00'); // 9pm+3h = midnight (past 11pm)
  assert.equal(invalid.action, 'invalid');
});

test('validateAndBuildBookingRequest validates inputs and enforces blueprint constraints', () => {
  const missingName = validateAndBuildBookingRequest({
    clientName: ' ',
    contact: '@nailfan',
    slots: [{ isoDate: '2027-01-15', startKey: '09:00' }],
    todayIso: '2027-01-10',
  });
  assert.equal(missingName.ok, false);

  const pastDate = validateAndBuildBookingRequest({
    clientName: 'Maya Lin',
    contact: '@mayalin',
    slots: [{ isoDate: '2027-01-05', startKey: '09:00' }],
    todayIso: '2027-01-10',
  });
  assert.equal(pastDate.ok, false);

  const tooLateSlot = validateAndBuildBookingRequest({
    clientName: 'Maya Lin',
    contact: '@mayalin',
    slots: [{ isoDate: '2027-01-15', startKey: '21:00' }],
    todayIso: '2027-01-10',
  });
  assert.equal(tooLateSlot.ok, false);

  const valid = validateAndBuildBookingRequest({
    clientName: '  Maya   Lin ',
    contact: '@mayalin',
    slots: [
      { isoDate: '2027-01-15', startKey: '09:00' },
      { isoDate: '2027-01-16', startKey: '20:00' },
    ],
    estimateSummary: 'Cat Eye + Gel X — $45',
    notes: 'Soft blush pink chrome',
    todayIso: '2027-01-10',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.payload?.clientName, 'Maya Lin');
  assert.equal(valid.payload?.status, 'pending');
  assert.equal(valid.payload?.syncedToSheet, false);
  assert.equal(valid.payload?.slots.length, 2);
  assert.match(valid.payload?.slots[0] || '', /9:00 AM – 12:00 PM ET/);
  assert.match(valid.payload?.slots[1] || '', /8:00 PM – 11:00 PM ET/);
});

test('Google Sheets formatting sanitizes formula-injection prefixes and validates Sheet URLs', () => {
  assert.equal(sanitizeSheetCell('=HYPERLINK("http://evil.com")'), '\'=HYPERLINK("http://evil.com")');
  assert.equal(sanitizeSheetCell('@theblondie'), '\'@theblondie');
  assert.equal(sanitizeSheetCell('+12345'), '\'+12345');
  assert.equal(sanitizeSheetCell('Maya Lin'), 'Maya Lin');

  const row = formatBookingRequestSheetRow({
    id: 'req_123',
    createdAt: new Date('2027-01-10T15:30:00Z'),
    status: 'pending',
    clientName: 'Maya Lin',
    contact: '@mayalin',
    slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
    estimateSummary: 'Solid Color — $25',
    notes: '=SUM(A1:A2)',
  });
  assert.equal(row.length, BOOKING_SHEET_HEADERS.length);
  assert.equal(row[2], 'Maya Lin');
  assert.equal(row[3], '\'@mayalin');
  assert.equal(row[4], 'Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET');
  assert.equal(row[8], '\'=SUM(A1:A2)');
  assert.equal(row[9], 'req_123');

  assert.equal(isSafeGoogleSheetUrl('https://docs.google.com/spreadsheets/d/abc123/edit'), true);
  assert.equal(isSafeGoogleSheetUrl('javascript:alert(1)'), false);
  assert.equal(isSafeGoogleSheetUrl('https://evil.com/spreadsheets/d/abc'), false);
});

test('buildInstagramBookingMessage formats each slot on a new bullet line and encodes ig.me DM URL', () => {
  const payload = {
    clientName: 'Sarah Nguyen',
    slots: [
      'Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET',
      'Sat, Jan 16, 2027 · 2:00 PM – 5:00 PM ET',
    ],
    estimateSummary: 'Cat Eye + Gel X — $45',
    notes: 'Milky pink base',
  };
  const msg = buildInstagramBookingMessage(payload);
  assert.ok(msg.includes('\n• Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET\n• Sat, Jan 16, 2027 · 2:00 PM – 5:00 PM ET'));
  assert.ok(msg.includes('Name: Sarah Nguyen'));
  assert.ok(msg.includes('Estimate: Cat Eye + Gel X — $45'));
  assert.ok(msg.includes('Notes: Milky pink base'));

  const url = buildInstagramDmUrl(payload);
  assert.equal(url, 'https://ig.me/m/theblondie.nails');
  assert.equal(getInstagramRedirectStrategy({ isEmbedded: false }), 'same-tab');
  assert.equal(getInstagramRedirectStrategy({ isEmbedded: true }), 'manual-button');
});

test('client booking cooldown persists submitted summary, expires cleanly, and formats duration', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const t0 = 1_700_000_000_000;
  writeClientBookingCooldown(
    mockStorage,
    {
      clientName: 'Sarah Nguyen',
      contact: '@sarah.nails',
      slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
      dmMessage: 'Hi!',
      cooldownSec: 1800,
    },
    t0,
  );
  const active = readClientBookingCooldown(mockStorage, t0 + 60_000);
  assert.equal(active?.clientName, 'Sarah Nguyen');
  assert.equal(active?.slots.length, 1);
  assert.equal(formatCooldownDuration(active?.retryAfterSec || 0), '29 minutes');
  assert.equal(formatCooldownDuration(45), 'about a minute');

  const expired = readClientBookingCooldown(mockStorage, t0 + 1801_000);
  assert.equal(expired, null);
  assert.equal(store.size, 0);
});

test('pending-only helpers filter out confirmed and declined requests and partition resolved items for deletion', async () => {
  const {
    isPendingBookingRequest,
    partitionBookingRequests,
    findSheetRowNumberByRequestId,
  } = await import('./public/booking-request-logic.js');

  assert.equal(isPendingBookingRequest({ status: 'pending' }), true);
  assert.equal(isPendingBookingRequest({ status: ' PENDING ' }), true);
  assert.equal(isPendingBookingRequest({}), true);
  assert.equal(isPendingBookingRequest({ status: 'confirmed' }), false);
  assert.equal(isPendingBookingRequest({ status: 'declined' }), false);

  const { pending, resolved } = partitionBookingRequests([
    { id: 'req_1', status: 'pending' },
    { id: 'req_2', status: 'confirmed' },
    { id: 'req_3', status: 'declined' },
    { id: 'req_4' },
  ]);
  assert.deepEqual(
    pending.map((r) => r.id),
    ['req_1', 'req_4'],
  );
  assert.deepEqual(
    resolved.map((r) => r.id),
    ['req_2', 'req_3'],
  );

  const sheetColumnJ = [
    ['Request ID'],
    ['req_alpha'],
    ['req_beta'],
    ['req_gamma'],
  ];
  assert.equal(findSheetRowNumberByRequestId(sheetColumnJ, 'req_beta'), 3);
  assert.equal(findSheetRowNumberByRequestId(sheetColumnJ, 'Request ID'), null);
  assert.equal(findSheetRowNumberByRequestId(sheetColumnJ, 'req_missing'), null);
});

test('getBookingCalendarBounds and validation allow only current month and next month (including year rollover)', async () => {
  const { getBookingCalendarBounds } = await import('./public/booking-request-logic.js');

  const decBounds = getBookingCalendarBounds('2026-12-30');
  assert.deepEqual(decBounds, {
    minYear: 2026,
    minMonth: 11,
    maxYear: 2027,
    maxMonth: 0,
    minIsoDate: '2026-12-30',
    maxIsoDate: '2027-01-31',
  });

  const janLeapBounds = getBookingCalendarBounds('2028-01-15');
  assert.equal(janLeapBounds?.maxIsoDate, '2028-02-29');

  const febGrid = buildCalendarMonthGrid(2027, 1, '2026-12-30', decBounds?.maxIsoDate);
  const feb1 = febGrid.cells.find((c) => c.isoDate === '2027-02-01');
  assert.equal(feb1?.isBeyondMax, true);
  assert.equal(feb1?.isDisabled, true);

  const inNextMonth = validateAndBuildBookingRequest({
    clientName: 'Maya Lin',
    contact: '@mayalin',
    slots: [{ isoDate: '2027-01-31', startKey: '10:00' }],
    todayIso: '2026-12-30',
  });
  assert.equal(inNextMonth.ok, true);

  const twoMonthsAhead = validateAndBuildBookingRequest({
    clientName: 'Maya Lin',
    contact: '@mayalin',
    slots: [{ isoDate: '2027-02-01', startKey: '10:00' }],
    todayIso: '2026-12-30',
  });
  assert.equal(twoMonthsAhead.ok, false);
  assert.match(twoMonthsAhead.error, /current or next month/i);
});
