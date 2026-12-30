/**
 * Client-side Google Drive & Google Sheets API v4 helper for syncing
 * studio booking requests into the studio owner's linked Google Sheet.
 * Uses strictly in-memory OAuth Bearer tokens from Firebase Auth.
 */

import {
  BOOKING_SHEET_HEADERS,
  formatBookingRequestSheetRow,
  findSheetRowNumberByRequestId,
  sanitizeSheetCell,
  isSafeGoogleSheetUrl,
} from '/booking-request-logic.js';

function quoteSheetTabName(sheetName) {
  const escaped = String(sheetName || 'Booking Requests').replace(/'/g, "''");
  return `'${escaped}'`;
}

async function googleApiFetch(url, accessToken, options = {}) {
  if (!accessToken) {
    const err = new Error('Google Sheets authorization required.');
    err.isAuthExpired = true;
    throw err;
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error('Google Sheets session expired or permission missing. Please reconnect Google Sheets.');
    err.isAuthExpired = res.status === 401;
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`Google Sheets request failed (${res.status}). ${detail.slice(0, 160)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/**
 * Lists up to 25 recent Google Spreadsheets from the signed-in owner's Drive.
 * @param {string} accessToken
 */
export async function listUserSpreadsheets(accessToken) {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    fields: 'files(id,name,webViewLink,modifiedTime)',
  });
  const data = await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
  );
  return Array.isArray(data.files) ? data.files : [];
}

/**
 * Reads live spreadsheet metadata so we never hardcode "Sheet1".
 * @param {string} accessToken
 * @param {string} spreadsheetId
 */
export async function getSpreadsheetMetadata(accessToken, spreadsheetId) {
  const safeId = encodeURIComponent(String(spreadsheetId || '').trim());
  const data = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties.title`,
    accessToken,
  );
  const sheetNames = Array.isArray(data.sheets)
    ? data.sheets.map((s) => s?.properties?.title).filter(Boolean)
    : [];
  const firstSheetName = sheetNames[0] || 'Booking Requests';
  const rawUrl = data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${safeId}/edit`;
  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetTitle: data.properties?.title || 'Untitled Spreadsheet',
    sheetName: firstSheetName,
    sheetNames,
    spreadsheetUrl: isSafeGoogleSheetUrl(rawUrl)
      ? rawUrl
      : `https://docs.google.com/spreadsheets/d/${safeId}/edit`,
  };
}

/**
 * Creates a brand-new formatted Booking Requests spreadsheet in the owner's Drive.
 * @param {string} accessToken
 * @param {string} [title]
 */
export async function createBookingSpreadsheet(
  accessToken,
  title = 'The Blondie Nails — Booking Requests',
) {
  const sheetTabName = 'Booking Requests';
  const created = await googleApiFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title },
        sheets: [
          {
            properties: {
              title: sheetTabName,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        ],
      }),
    },
  );

  const spreadsheetId = created.spreadsheetId;
  const safeId = encodeURIComponent(spreadsheetId);
  const headerRange = encodeURIComponent(`${quoteSheetTabName(sheetTabName)}!A1:J1`);

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${headerRange}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [Array.from(BOOKING_SHEET_HEADERS)],
      }),
    },
  );

  const rawUrl = created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${safeId}/edit`;
  return {
    spreadsheetId,
    spreadsheetTitle: created.properties?.title || title,
    sheetName: sheetTabName,
    spreadsheetUrl: isSafeGoogleSheetUrl(rawUrl)
      ? rawUrl
      : `https://docs.google.com/spreadsheets/d/${safeId}/edit`,
  };
}

/**
 * Ensures row 1 of the chosen tab contains our booking headers if the tab is empty.
 * @param {string} accessToken
 * @param {string} spreadsheetId
 * @param {string} sheetName
 */
export async function ensureSheetHeaders(accessToken, spreadsheetId, sheetName) {
  const safeId = encodeURIComponent(String(spreadsheetId || '').trim());
  const range = encodeURIComponent(`${quoteSheetTabName(sheetName)}!A1:J1`);
  const existing = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`,
    accessToken,
  );
  const hasValues = Array.isArray(existing.values) && existing.values.length > 0 && existing.values[0].length > 0;
  if (!hasValues) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          values: [Array.from(BOOKING_SHEET_HEADERS)],
        }),
      },
    );
  }
}

/**
 * Appends one or more booking request rows to the linked Google Sheet using RAW input mode.
 * @param {string} accessToken
 * @param {{ spreadsheetId: string, sheetName: string, requests: Array<any> }} params
 */
export async function appendBookingRowsToSheet(accessToken, { spreadsheetId, sheetName, requests }) {
  if (!Array.isArray(requests) || requests.length === 0) {
    return { appendedCount: 0 };
  }
  await ensureSheetHeaders(accessToken, spreadsheetId, sheetName);

  const safeId = encodeURIComponent(String(spreadsheetId || '').trim());
  const appendRange = encodeURIComponent(`${quoteSheetTabName(sheetName)}!A:J`);
  const rows = requests.map((req) => formatBookingRequestSheetRow(req));

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${appendRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rows,
      }),
    },
  );

  return { appendedCount: rows.length };
}

/**
 * Updates the Status cell (column B) of an already-synced booking row in Google Sheets,
 * or appends a new row with the final status if the request was not yet in the sheet.
 * @param {string} accessToken
 * @param {{ spreadsheetId: string, sheetName: string, request: any, status: 'confirmed' | 'declined' }} params
 */
export async function syncResolvedBookingStatusToSheet(
  accessToken,
  { spreadsheetId, sheetName, request, status },
) {
  if (!request || !spreadsheetId || !sheetName) {
    return { mode: 'skipped' };
  }
  await ensureSheetHeaders(accessToken, spreadsheetId, sheetName);

  const safeId = encodeURIComponent(String(spreadsheetId).trim());
  const idColRange = encodeURIComponent(`${quoteSheetTabName(sheetName)}!J:J`);
  const idColData = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${idColRange}`,
    accessToken,
  );
  const rowNumber = findSheetRowNumberByRequestId(idColData?.values, request.id);

  if (rowNumber) {
    const statusCellRange = encodeURIComponent(`${quoteSheetTabName(sheetName)}!B${rowNumber}`);
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${statusCellRange}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          values: [[sanitizeSheetCell(status)]],
        }),
      },
    );
    return { mode: 'updated', rowNumber };
  }

  await appendBookingRowsToSheet(accessToken, {
    spreadsheetId,
    sheetName,
    requests: [{ ...request, status }],
  });
  return { mode: 'appended' };
}
