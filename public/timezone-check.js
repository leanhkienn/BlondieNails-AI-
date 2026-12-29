/**
 * Pure, decoupled studio timezone detection for The Blondie Nails (Malden, MA — Eastern Time).
 * Determines whether a visitor's device timezone differs from America/New_York so the
 * booking page can show a targeted reminder to switch Google Calendar's timezone dropdown.
 */

export const STUDIO_TIMEZONE = 'America/New_York';

export const EASTERN_TIMEZONE_IDS = Object.freeze([
  'America/New_York',
  'US/Eastern',
  'EST5EDT',
  'America/Detroit',
  'America/Toronto',
  'America/Montreal',
  'America/Nipigon',
  'America/Thunder_Bay',
  'America/Iqaluit',
  'America/Nassau',
  'America/Indiana/Indianapolis',
  'America/Indiana/Marengo',
  'America/Indiana/Petersburg',
  'America/Indiana/Vevay',
  'America/Indiana/Vincennes',
  'America/Indiana/Winamac',
  'America/Kentucky/Louisville',
  'America/Kentucky/Monticello',
]);

const EASTERN_SET = new Set(EASTERN_TIMEZONE_IDS.map((tz) => tz.toLowerCase()));

/**
 * Returns the UTC offset in minutes for a valid IANA timezone at a given Date
 * (e.g., America/New_York in winter -> -300, in summer -> -240).
 * Returns null if the timezone identifier is invalid or unsupported.
 */
export function getTimeZoneOffsetMinutes(timeZone, now = new Date()) {
  if (!timeZone || typeof timeZone !== 'string') return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(now);
    const map = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        map[part.type] = Number(part.value);
      }
    }
    if (
      !Number.isFinite(map.year) ||
      !Number.isFinite(map.month) ||
      !Number.isFinite(map.day) ||
      !Number.isFinite(map.hour) ||
      !Number.isFinite(map.minute)
    ) {
      return null;
    }
    const asUtcMs = Date.UTC(
      map.year,
      map.month - 1,
      map.day,
      map.hour,
      map.minute,
      map.second || 0
    );
    const actualUtcMs = now.getTime() - (now.getTime() % 1000);
    return Math.round((asUtcMs - actualUtcMs) / 60000);
  } catch {
    return null;
  }
}

/**
 * Formats a human-readable timezone name (e.g. "Pacific Standard Time")
 * with a clean city fallback (e.g. "Los Angeles").
 */
export function formatFriendlyTimeZoneName(timeZone, now = new Date()) {
  if (!timeZone || typeof timeZone !== 'string') return 'a non-Eastern timezone';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'long',
    }).formatToParts(now);
    const tzPart = parts.find((p) => p.type === 'timeZoneName');
    if (tzPart && tzPart.value && tzPart.value.trim()) {
      return tzPart.value.trim();
    }
  } catch {
    // Fall through to string cleanup
  }
  const segment = timeZone.split('/').pop() || timeZone;
  return segment.replace(/_/g, ' ');
}

/**
 * Formats the studio's current local time in Malden/Boston (America/New_York),
 * e.g. "3:42 PM EST" or "3:42 PM EDT".
 */
export function formatStudioTime(now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: STUDIO_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(now);
  } catch {
    return 'Eastern Time';
  }
}

/**
 * Evaluates whether the visitor's timezone matches Malden, MA (America/New_York).
 */
export function checkEasternTimeZone(visitorTimeZone, now = new Date()) {
  const safeZone = typeof visitorTimeZone === 'string' ? visitorTimeZone.trim() : '';
  const studioTimeLabel = formatStudioTime(now);

  if (!safeZone) {
    return {
      isEastern: true,
      visitorTimeZone: STUDIO_TIMEZONE,
      friendlyZoneName: 'Eastern Time',
      studioTimeLabel,
      offsetDiffMinutes: 0,
    };
  }

  if (EASTERN_SET.has(safeZone.toLowerCase())) {
    return {
      isEastern: true,
      visitorTimeZone: safeZone,
      friendlyZoneName: formatFriendlyTimeZoneName(safeZone, now),
      studioTimeLabel,
      offsetDiffMinutes: 0,
    };
  }

  const studioOffset = getTimeZoneOffsetMinutes(STUDIO_TIMEZONE, now);
  const visitorOffset = getTimeZoneOffsetMinutes(safeZone, now);

  if (studioOffset === null || visitorOffset === null) {
    return {
      isEastern: true,
      visitorTimeZone: safeZone,
      friendlyZoneName: formatFriendlyTimeZoneName(safeZone, now),
      studioTimeLabel,
      offsetDiffMinutes: 0,
    };
  }

  const offsetDiffMinutes = visitorOffset - studioOffset;
  return {
    isEastern: offsetDiffMinutes === 0,
    visitorTimeZone: safeZone,
    friendlyZoneName: formatFriendlyTimeZoneName(safeZone, now),
    studioTimeLabel,
    offsetDiffMinutes,
  };
}
