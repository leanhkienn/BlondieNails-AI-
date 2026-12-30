/**
 * Pure, decoupled logic for the interactive 3-hour appointment request form
 * (9:00 AM – 11:00 PM Eastern Time) and Google Sheets row formatting.
 */

export const STUDIO_OPEN_HOUR = 9; // 9:00 AM
export const STUDIO_CLOSE_HOUR = 23; // 11:00 PM
export const SESSION_DURATION_HOURS = 3; // 3-hour session per customer
export const LATEST_START_HOUR = STUDIO_CLOSE_HOUR - SESSION_DURATION_HOURS; // 20 (8:00 PM -> 11:00 PM)
export const MAX_PROPOSED_SLOTS = 3;

export const MAX_CLIENT_NAME_LEN = 80;
export const MAX_CONTACT_LEN = 100;
export const MAX_NOTES_LEN = 500;
export const MAX_ESTIMATE_SUMMARY_LEN = 240;
export const MAX_SLOT_STRING_LEN = 80;

export const VALID_BOOKING_STATUSES = Object.freeze(['pending', 'confirmed', 'declined']);

export const BOOKING_SHEET_HEADERS = Object.freeze([
  'Submitted At (ET)',
  'Status',
  'Client Name',
  'Contact / Instagram',
  'Proposed Slot 1 (3h)',
  'Proposed Slot 2 (3h)',
  'Proposed Slot 3 (3h)',
  'Estimated Set',
  'Notes & Inspo',
  'Request ID',
]);

/**
 * Formats an integer 24-hour value (0..23) into 12-hour clock text (e.g. 9 -> "9:00 AM").
 * @param {number} hour24
 */
export function formatHour12(hour24) {
  const h = Number(hour24);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${period}`;
}

/**
 * Generates all valid 3-hour session slots between 9:00 AM and 11:00 PM.
 * Latest valid start is 8:00 PM (8:00 PM – 11:00 PM).
 */
export function generateDailyThreeHourSlots() {
  const slots = [];
  for (let startHour = STUDIO_OPEN_HOUR; startHour <= LATEST_START_HOUR; startHour += 1) {
    const endHour = startHour + SESSION_DURATION_HOURS;
    const startKey = `${String(startHour).padStart(2, '0')}:00`;
    const endKey = `${String(endHour).padStart(2, '0')}:00`;
    const period = startHour < 12 ? 'morning' : startHour < 17 ? 'afternoon' : 'evening';
    slots.push({
      startHour,
      endHour,
      startKey,
      endKey,
      startLabel: formatHour12(startHour),
      endLabel: formatHour12(endHour),
      rangeLabel: `${formatHour12(startHour)} – ${formatHour12(endHour)}`,
      period,
    });
  }
  return slots;
}

export const DAILY_THREE_HOUR_SLOTS = Object.freeze(generateDailyThreeHourSlots());

const VALID_START_KEYS = new Set(DAILY_THREE_HOUR_SLOTS.map((s) => s.startKey));

/**
 * Formats a year, month (0-11), and day (1-31) to YYYY-MM-DD.
 * @param {number} year
 * @param {number} monthIndex
 * @param {number} day
 */
export function formatIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses a YYYY-MM-DD string strictly into { year, monthIndex, day } or null.
 * @param {string} isoDate
 */
export function parseIsoDate(isoDate) {
  const raw = String(isoDate || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, monthIndex, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== monthIndex ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, monthIndex, day };
}

/**
 * Returns today's YYYY-MM-DD date string in America/New_York (studio Eastern Time).
 * @param {Date} [now]
 */
export function getStudioTodayIso(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to UTC date if Intl timezone unavailable
  }
  return formatIsoDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/**
 * Formats YYYY-MM-DD into a human-friendly studio label (e.g. "Thu, Jan 15, 2027").
 * @param {string} isoDate
 */
export function formatDisplayDate(isoDate) {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return String(isoDate || '');
  const d = new Date(Date.UTC(parsed.year, parsed.monthIndex, parsed.day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

/**
 * Computes the allowed calendar month window: strictly the current month
 * and the immediately following month (including Dec -> Jan year rollover).
 * @param {string} todayIso
 */
export function getBookingCalendarBounds(todayIso) {
  const parsed = parseIsoDate(todayIso);
  if (!parsed) return null;
  const minYear = parsed.year;
  const minMonth = parsed.monthIndex;
  const maxYear = minMonth === 11 ? minYear + 1 : minYear;
  const maxMonth = (minMonth + 1) % 12;
  const lastDayOfMaxMonth = new Date(Date.UTC(maxYear, maxMonth + 1, 0)).getUTCDate();
  const maxIsoDate = formatIsoDate(maxYear, maxMonth, lastDayOfMaxMonth);
  return {
    minYear,
    minMonth,
    maxYear,
    maxMonth,
    minIsoDate: formatIsoDate(parsed.year, parsed.monthIndex, parsed.day),
    maxIsoDate,
  };
}

/**
 * Builds calendar grid cells for a given month (Sunday-first, 6 rows or exact weeks).
 * @param {number} year
 * @param {number} monthIndex
 * @param {string} minIsoDate
 * @param {string | null} [maxIsoDate]
 */
export function buildCalendarMonthGrid(year, monthIndex, minIsoDate, maxIsoDate = null) {
  const firstDayOfWeek = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0)));

  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i += 1) {
    cells.push({ empty: true, isoDate: null, day: null, isPast: true, isBeyondMax: false, isDisabled: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const isoDate = formatIsoDate(year, monthIndex, day);
    const isPast = Boolean(minIsoDate && isoDate < minIsoDate);
    const isBeyondMax = Boolean(maxIsoDate && isoDate > maxIsoDate);
    cells.push({
      empty: false,
      isoDate,
      day,
      isPast,
      isBeyondMax,
      isDisabled: isPast || isBeyondMax,
      isToday: isoDate === minIsoDate,
    });
  }
  return { year, monthIndex, monthLabel, cells };
}

/**
 * Formats a date + startKey into a canonical compact string stored in Firestore & Sheets.
 * @param {string} isoDate
 * @param {string} startKey
 */
export function formatProposedSlotEntry(isoDate, startKey) {
  const parsed = parseIsoDate(isoDate);
  const slot = DAILY_THREE_HOUR_SLOTS.find((s) => s.startKey === startKey);
  if (!parsed || !slot) return null;
  const displayDate = formatDisplayDate(isoDate);
  return `${displayDate} · ${slot.rangeLabel} ET`.slice(0, MAX_SLOT_STRING_LEN);
}

/**
 * Toggles a date+slot selection inside the user's proposed slots list (max 3).
 * @param {Array<{ id: string, isoDate: string, startKey: string, label: string }>} currentSlots
 * @param {string} isoDate
 * @param {string} startKey
 */
export function toggleProposedSlot(currentSlots, isoDate, startKey) {
  const list = Array.isArray(currentSlots) ? [...currentSlots] : [];
  if (!parseIsoDate(isoDate) || !VALID_START_KEYS.has(startKey)) {
    return { slots: list, action: 'invalid', message: 'Please pick a valid date and 3-hour time slot.' };
  }
  const id = `${isoDate}__${startKey}`;
  const existingIdx = list.findIndex((item) => item.id === id);
  if (existingIdx >= 0) {
    list.splice(existingIdx, 1);
    return { slots: list, action: 'removed', message: '' };
  }
  if (list.length >= MAX_PROPOSED_SLOTS) {
    return {
      slots: list,
      action: 'limit',
      message: `You can propose up to ${MAX_PROPOSED_SLOTS} preferred 3-hour slots. Tap a selected slot to swap it.`,
    };
  }
  const label = formatProposedSlotEntry(isoDate, startKey);
  list.push({ id, isoDate, startKey, label });
  list.sort((a, b) => a.id.localeCompare(b.id));
  return { slots: list, action: 'added', message: '' };
}

/**
 * Sanitizes and validates an incoming booking request form submission
 * strictly matching firebase-blueprint.json & firestore.rules.
 * @param {{
 *   clientName?: string,
 *   contact?: string,
 *   slots?: Array<{ isoDate?: string, startKey?: string } | string>,
 *   estimateSummary?: string,
 *   notes?: string,
 *   todayIso?: string,
 * }} input
 */
export function validateAndBuildBookingRequest({
  clientName = '',
  contact = '',
  slots = [],
  estimateSummary = '',
  notes = '',
  todayIso = getStudioTodayIso(),
} = {}) {
  const cleanName = String(clientName || '').replace(/\s+/g, ' ').trim();
  const cleanContact = String(contact || '').replace(/\s+/g, ' ').trim();
  const cleanEstimate = String(estimateSummary || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ESTIMATE_SUMMARY_LEN);
  const cleanNotes = String(notes || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTES_LEN);

  if (cleanName.length < 2) {
    return { ok: false, error: 'Please enter your name so we know who to book.' };
  }
  if (cleanContact.length < 2) {
    return { ok: false, error: 'Please share your Instagram handle or contact info so we can confirm your slot.' };
  }
  if (!Array.isArray(slots) || slots.length === 0) {
    return { ok: false, error: 'Please select at least one preferred date and 3-hour time slot.' };
  }
  if (slots.length > MAX_PROPOSED_SLOTS) {
    return { ok: false, error: `Please select at most ${MAX_PROPOSED_SLOTS} preferred slots.` };
  }

  const bounds = getBookingCalendarBounds(todayIso);
  const normalizedSlots = [];
  const seen = new Set();
  for (const entry of slots) {
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: 'One of the selected time slots is invalid.' };
    }
    const isoDate = String(entry.isoDate || '').trim();
    const startKey = String(entry.startKey || '').trim();
    if (!parseIsoDate(isoDate) || isoDate < todayIso) {
      return { ok: false, error: 'Please choose today or an upcoming date.' };
    }
    if (bounds && isoDate > bounds.maxIsoDate) {
      return { ok: false, error: 'Please choose a date within the current or next month.' };
    }
    if (!VALID_START_KEYS.has(startKey)) {
      return { ok: false, error: 'Please pick a 3-hour session between 9:00 AM and 11:00 PM.' };
    }
    const formatted = formatProposedSlotEntry(isoDate, startKey);
    if (!formatted) {
      return { ok: false, error: 'Invalid date or time selection.' };
    }
    if (!seen.has(formatted)) {
      seen.add(formatted);
      normalizedSlots.push(formatted);
    }
  }

  if (normalizedSlots.length === 0) {
    return { ok: false, error: 'Please select at least one preferred date and 3-hour time slot.' };
  }

  return {
    ok: true,
    error: '',
    payload: {
      clientName: cleanName.slice(0, MAX_CLIENT_NAME_LEN),
      contact: cleanContact.slice(0, MAX_CONTACT_LEN),
      slots: normalizedSlots,
      estimateSummary: cleanEstimate,
      notes: cleanNotes,
      status: 'pending',
      syncedToSheet: false,
    },
  };
}

/**
 * Neutralizes spreadsheet formula injection (leading =, +, -, @, tab, CR)
 * while preserving clean display text when writing untrusted client text to Sheets.
 * @param {unknown} value
 */
export function sanitizeSheetCell(value) {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Formats a Firestore booking request record into an ordered Google Sheets row.
 * @param {{
 *   id?: string,
 *   createdAt?: any,
 *   status?: string,
 *   clientName?: string,
 *   contact?: string,
 *   slots?: string[],
 *   estimateSummary?: string,
 *   notes?: string,
 * }} request
 */
export function formatBookingRequestSheetRow(request) {
  let submittedStr = '';
  const ts = request?.createdAt;
  const dateObj =
    ts && typeof ts.toDate === 'function'
      ? ts.toDate()
      : ts instanceof Date
        ? ts
        : typeof ts === 'string' || typeof ts === 'number'
          ? new Date(ts)
          : null;

  if (dateObj && !Number.isNaN(dateObj.getTime())) {
    submittedStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(dateObj);
  }

  const slots = Array.isArray(request?.slots) ? request.slots : [];
  return [
    sanitizeSheetCell(submittedStr),
    sanitizeSheetCell(request?.status || 'pending'),
    sanitizeSheetCell(request?.clientName || ''),
    sanitizeSheetCell(request?.contact || ''),
    sanitizeSheetCell(slots[0] || ''),
    sanitizeSheetCell(slots[1] || ''),
    sanitizeSheetCell(slots[2] || ''),
    sanitizeSheetCell(request?.estimateSummary || ''),
    sanitizeSheetCell(request?.notes || ''),
    sanitizeSheetCell(request?.id || ''),
  ];
}

/**
 * Returns true only for pending booking requests (missing status defaults to pending).
 * Confirmed and declined requests return false so Owner Insights only shows pending items.
 * @param {{ status?: string } | null | undefined} request
 */
export function isPendingBookingRequest(request) {
  const normalized = String(request?.status ?? 'pending').trim().toLowerCase();
  return normalized === '' || normalized === 'pending';
}

/**
 * Splits booking requests into `{ pending, resolved }` where `resolved` contains
 * confirmed/declined records that should be removed from Owner Insights.
 * @param {Array<{ id?: string, status?: string }>} requests
 */
export function partitionBookingRequests(requests) {
  const pending = [];
  const resolved = [];
  if (!Array.isArray(requests)) {
    return { pending, resolved };
  }
  for (const req of requests) {
    if (!req || typeof req !== 'object') continue;
    if (isPendingBookingRequest(req)) {
      pending.push(req);
    } else {
      resolved.push(req);
    }
  }
  return { pending, resolved };
}

/**
 * Finds the 1-based Google Sheet row number matching `requestId` in column J (`Request ID`),
 * skipping row 1 (header row). Returns `null` if not found.
 * @param {Array<Array<unknown>>} idColumnValues
 * @param {string} requestId
 */
export function findSheetRowNumberByRequestId(idColumnValues, requestId) {
  const target = String(requestId || '').trim();
  if (!target || !Array.isArray(idColumnValues)) return null;
  for (let i = 1; i < idColumnValues.length; i += 1) {
    const cell = String(idColumnValues[i]?.[0] ?? '').trim();
    if (cell === target) {
      return i + 1;
    }
  }
  return null;
}

/**
 * Validates that a Google Sheets URL belongs strictly to docs.google.com/spreadsheets/.
 * @param {string} url
 */
export function isSafeGoogleSheetUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    return parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com' && parsed.pathname.startsWith('/spreadsheets/');
  } catch {
    return false;
  }
}

export const INSTAGRAM_HANDLE = 'theblondie.nails';

/**
 * Formats a booking request into a clean Instagram DM message with each proposed
 * date & 3-hour slot on its own bullet-point line.
 * @param {{
 *   clientName?: string,
 *   contact?: string,
 *   slots?: string[],
 *   estimateSummary?: string,
 *   notes?: string,
 * }} payload
 */
export function buildInstagramBookingMessage(payload = {}) {
  const lines = ["Hi! I'd like to propose these appointment times with The Blondie Nails:"];
  const slots = Array.isArray(payload.slots) ? payload.slots.filter(Boolean) : [];
  if (slots.length > 0) {
    lines.push('');
    for (const slot of slots) {
      lines.push(`• ${String(slot).trim()}`);
    }
  }

  const details = [];
  const cleanName = String(payload.clientName || '').trim();
  if (cleanName) details.push(`Name: ${cleanName}`);
  const cleanEstimate = String(payload.estimateSummary || '').trim();
  if (cleanEstimate) details.push(`Estimate: ${cleanEstimate}`);
  const cleanNotes = String(payload.notes || '').trim();
  if (cleanNotes) details.push(`Notes: ${cleanNotes}`);

  if (details.length > 0) {
    lines.push('');
    lines.push(...details);
  }
  return lines.join('\n');
}

/**
 * Builds the clean Instagram direct-message Universal Link URL (`https://ig.me/m/<handle>`)
 * so iOS Universal Links and Android App Links hand off directly into the native Instagram app
 * without long query parameters falling back to mobile web.
 * @param {{
 *   clientName?: string,
 *   contact?: string,
 *   slots?: string[],
 *   estimateSummary?: string,
 *   notes?: string,
 * }} [_payload]
 * @param {string} [handle]
 */
export function buildInstagramDmUrl(_payload = {}, handle = INSTAGRAM_HANDLE) {
  const safeHandle = String(handle || INSTAGRAM_HANDLE)
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._]/g, '');
  return `https://ig.me/m/${safeHandle || INSTAGRAM_HANDLE}`;
}

/**
 * Determines how to navigate to Instagram DM without triggering mobile popup blockers:
 * - On standalone mobile/desktop pages: same-tab `location.assign` triggers iOS/Android
 *   Universal Links straight into the Instagram app and is never popup-blocked.
 * - Inside embedded preview iframes: avoids blocked async popups and lets the user tap
 *   the direct link button inside the modal.
 * @param {{ isEmbedded?: boolean }} [env]
 * @returns {'same-tab' | 'manual-button'}
 */
export function getInstagramRedirectStrategy({ isEmbedded = false } = {}) {
  return isEmbedded ? 'manual-button' : 'same-tab';
}

export const BOOKING_COOLDOWN_STORAGE_KEY = 'blondie_booking_cooldown_v1';
export const BOOKING_CLIENT_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * Formats a retry-after duration in seconds into a warm human-readable label.
 * @param {number} retryAfterSec
 */
export function formatCooldownDuration(retryAfterSec) {
  const sec = Math.max(0, Math.ceil(Number(retryAfterSec) || 0));
  if (sec <= 90) return 'about a minute';
  const mins = Math.ceil(sec / 60);
  if (mins < 60) return `${mins} minutes`;
  const hrs = Math.ceil(mins / 60);
  return hrs === 1 ? 'about an hour' : `about ${hrs} hours`;
}

/**
 * Reads an active client-side booking cooldown record from Storage (if still within window).
 * @param {Pick<Storage, 'getItem' | 'removeItem'> | null | undefined} storage
 * @param {number} [nowMs]
 */
export function readClientBookingCooldown(storage, nowMs = Date.now()) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(BOOKING_COOLDOWN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const submittedAt = Number(parsed?.submittedAt || 0);
    const expiresAt = Number(parsed?.expiresAt || submittedAt + BOOKING_CLIENT_COOLDOWN_MS);
    if (!Number.isFinite(expiresAt) || nowMs >= expiresAt) {
      storage.removeItem?.(BOOKING_COOLDOWN_STORAGE_KEY);
      return null;
    }
    return {
      clientName: String(parsed?.clientName || '').slice(0, 80),
      contact: String(parsed?.contact || '').slice(0, 100),
      slots: Array.isArray(parsed?.slots) ? parsed.slots.slice(0, 3).map(String) : [],
      dmMessage: String(parsed?.dmMessage || '').slice(0, 1200),
      submittedAt,
      expiresAt,
      retryAfterSec: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)),
    };
  } catch {
    return null;
  }
}

/**
 * Persists a recently submitted booking summary in Storage for the cooldown window
 * so returning visitors see their submitted request instead of a repeat form.
 * @param {Pick<Storage, 'setItem'> | null | undefined} storage
 * @param {{
 *   clientName?: string,
 *   contact?: string,
 *   slots?: string[],
 *   dmMessage?: string,
 *   cooldownSec?: number,
 * }} record
 * @param {number} [nowMs]
 */
export function writeClientBookingCooldown(storage, record = {}, nowMs = Date.now()) {
  if (!storage || typeof storage.setItem !== 'function') return null;
  const cooldownMs = Math.max(
    60 * 1000,
    Number(record.cooldownSec) > 0 ? Number(record.cooldownSec) * 1000 : BOOKING_CLIENT_COOLDOWN_MS
  );
  const saved = {
    clientName: String(record.clientName || '').slice(0, 80),
    contact: String(record.contact || '').slice(0, 100),
    slots: Array.isArray(record.slots) ? record.slots.slice(0, 3).map(String) : [],
    dmMessage: String(record.dmMessage || '').slice(0, 1200),
    submittedAt: nowMs,
    expiresAt: nowMs + cooldownMs,
  };
  try {
    storage.setItem(BOOKING_COOLDOWN_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Ignore private-browsing quota errors
  }
  return saved;
}
