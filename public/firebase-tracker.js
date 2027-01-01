import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  increment,
  serverTimestamp,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

import {
  buildTrackedElementPayload,
  getViewportBucket,
  readIgnoreDeviceFlag,
  writeIgnoreDeviceFlag,
  isPreviewEnvironment,
  shouldSkipClickTracking,
} from '/click-analytics.js';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export const WORKSPACE_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
]);

const CLICK_DEDUPE_MS = 150;

let firebaseApp = null;
let auth = null;
let db = null;
let googleProvider = null;
let initPromise = null;
let lastClickStamp = new Map();
let cachedAdminUid = null;
let cachedIsAdmin = false;
let cachedWorkspaceAccessToken = null;

export function getWorkspaceAccessToken() {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken() {
  cachedWorkspaceAccessToken = null;
}

function isPermissionDeniedError(error) {
  const code = String(error?.code || '').toLowerCase();
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    msg.includes('missing or insufficient permissions')
  );
}

function getBrowserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function isDeviceIgnored() {
  return readIgnoreDeviceFlag(getBrowserStorage());
}

export function setDeviceIgnored(enabled) {
  return writeIgnoreDeviceFlag(getBrowserStorage(), enabled);
}

export function isPreviewMode() {
  if (typeof window === 'undefined') return false;
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }
  const ancestorOrigins = window.location?.ancestorOrigins
    ? Array.from(window.location.ancestorOrigins)
    : [];
  return isPreviewEnvironment({
    hostname: window.location?.hostname || '',
    protocol: window.location?.protocol || '',
    search: window.location?.search || '',
    isEmbedded,
    ancestorOrigins,
    referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
  });
}

export function handleFirestoreError(error, operationType, path) {
  const currentUser = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providers: currentUser?.providerData?.map((provider) => provider.providerId) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const res = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Unable to load Firebase configuration.');
    }
    const cfg = await res.json();
    firebaseApp = initializeApp(cfg);
    auth = getAuth(firebaseApp);
    db = getFirestore(firebaseApp, cfg.firestoreDatabaseId);
    googleProvider = new GoogleAuthProvider();
    WORKSPACE_SCOPES.forEach((scope) => {
      googleProvider.addScope(scope);
    });
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        cachedWorkspaceAccessToken = null;
      }
      await resolveAdminStatus(user);
    });
    void testConnection();
    return { app: firebaseApp, auth, db, config: cfg };
  })();
  return initPromise;
}

/**
 * Verifies studio owner privileges strictly via Firebase server-side security rules.
 * Never embeds personal admin emails in client-side code.
 */
export async function isCurrentUserAdmin(user) {
  if (!user || !user.emailVerified) return false;
  try {
    await initFirebase();
    // Server-side firestore.rules enforces `allow list: if isAdmin()` on /admins,
    // which verifies both the bootstrapped studio owner and any /admins/{uid} entry.
    await getDocs(query(collection(db, 'admins'), limit(1)));
    return true;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return false;
    }
    try {
      handleFirestoreError(error, OperationType.LIST, 'admins');
    } catch {
      return false;
    }
  }
  return false;
}

async function resolveAdminStatus(user) {
  if (!user) {
    cachedAdminUid = null;
    cachedIsAdmin = false;
    cachedWorkspaceAccessToken = null;
    return false;
  }
  if (cachedAdminUid === user.uid) {
    return cachedIsAdmin;
  }
  const admin = await isCurrentUserAdmin(user);
  cachedAdminUid = user.uid;
  cachedIsAdmin = admin;
  return admin;
}

export async function signInWithGoogle() {
  await initFirebase();
  cachedAdminUid = null;
  cachedIsAdmin = false;
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedWorkspaceAccessToken = credential?.accessToken || null;
  return result;
}

export async function signOutOwner() {
  await initFirebase();
  cachedAdminUid = null;
  cachedIsAdmin = false;
  cachedWorkspaceAccessToken = null;
  return signOut(auth);
}

export async function subscribeAuthState(callback) {
  await initFirebase();
  return onAuthStateChanged(auth, async (user) => {
    const admin = await resolveAdminStatus(user);
    callback({
      user,
      isAdmin: admin,
      authReady: true,
      hasWorkspaceToken: Boolean(cachedWorkspaceAccessToken),
    });
  });
}

/**
 * Records a click on any tab, section, button, card, link, or map pin.
 * Updates the atomic counter in /clickCounters/{elementId} and appends
 * an immutable telemetry record to /clickEvents.
 */
export async function recordClick({ elementId, label, category, section, route }) {
  try {
    if (shouldSkipClickTracking({ ignoreDeviceFlag: isDeviceIgnored(), isPreview: isPreviewMode() })) {
      return null;
    }

    await initFirebase();
    if (typeof auth?.authStateReady === 'function') {
      await auth.authStateReady();
    }
    const isAdmin = await resolveAdminStatus(auth?.currentUser);
    if (shouldSkipClickTracking({ isAdmin, ignoreDeviceFlag: isDeviceIgnored(), isPreview: isPreviewMode() })) {
      return null;
    }

    const payload = buildTrackedElementPayload({
      elementId,
      label,
      category,
      section,
      route: route || (typeof window !== 'undefined' ? window.location.pathname : '/'),
      viewport: getViewportBucket(typeof window !== 'undefined' ? window.innerWidth : 1280),
    });

    const now = Date.now();
    const prev = lastClickStamp.get(payload.elementId) || 0;
    if (now - prev < CLICK_DEDUPE_MS) return null;
    lastClickStamp.set(payload.elementId, now);

    const counterPath = `clickCounters/${payload.elementId}`;
    const counterRef = doc(db, 'clickCounters', payload.elementId);

    // 1. Atomic increment on existing counter; create if first click ever.
    // Note: Firestore evaluates `allow update` before `not-found` and returns
    // `permission-denied` when `resource` is null on a non-existent document.
    let counterSaved = false;
    try {
      await updateDoc(counterRef, {
        clickCount: increment(1),
        lastClickedAt: serverTimestamp(),
      });
      counterSaved = true;
    } catch (updateErr) {
      const code = updateErr?.code || '';
      const msg = String(updateErr?.message || '');
      const mayNotExist =
        code === 'not-found' ||
        code === 'permission-denied' ||
        msg.includes('No document to update') ||
        msg.includes('Missing or insufficient permissions');

      if (mayNotExist) {
        try {
          await setDoc(counterRef, {
            elementId: payload.elementId,
            label: payload.label,
            category: payload.category,
            section: payload.section,
            route: payload.route,
            clickCount: 1,
            createdAt: serverTimestamp(),
            lastClickedAt: serverTimestamp(),
          });
          counterSaved = true;
        } catch (createErr) {
          // Handle rare simultaneous first-click race by retrying atomic increment once
          if (createErr?.code === 'permission-denied') {
            try {
              await updateDoc(counterRef, {
                clickCount: increment(1),
                lastClickedAt: serverTimestamp(),
              });
              counterSaved = true;
            } catch (retryErr) {
              handleFirestoreError(retryErr, OperationType.UPDATE, counterPath);
            }
          } else {
            handleFirestoreError(createErr, OperationType.CREATE, counterPath);
          }
        }
      } else {
        handleFirestoreError(updateErr, OperationType.UPDATE, counterPath);
      }
    }

    // 2. Append immutable event to /clickEvents
    try {
      await addDoc(collection(db, 'clickEvents'), {
        elementId: payload.elementId,
        label: payload.label,
        category: payload.category,
        section: payload.section,
        route: payload.route,
        viewport: payload.viewport,
        clickedAt: serverTimestamp(),
      });
    } catch (eventErr) {
      handleFirestoreError(eventErr, OperationType.CREATE, 'clickEvents');
    }

    return counterSaved ? payload : null;
  } catch {
    // Structured error already logged by handleFirestoreError; never disrupt visitor UX
    return null;
  }
}

/**
 * One-time bounded read of click counters and recent click events for verified admin.
 */
export async function fetchAnalyticsSnapshot() {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return { counters: [], events: [] };

  let counters = [];
  let events = [];

  try {
    const countersQuery = query(
      collection(db, 'clickCounters'),
      orderBy('clickCount', 'desc'),
      limit(200),
    );
    const countersSnap = await getDocs(countersQuery);
    counters = countersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clickCounters');
  }

  try {
    const eventsQuery = query(
      collection(db, 'clickEvents'),
      orderBy('clickedAt', 'desc'),
      limit(30),
    );
    const eventsSnap = await getDocs(eventsQuery);
    events = eventsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clickEvents');
  }

  return { counters, events };
}

/**
 * Optional real-time subscription for the Owner Insights view (bounded & cleanly unsubscribed).
 */
export async function subscribeLiveAnalytics(onUpdate, onError) {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return () => {};

  let latestCounters = [];
  let latestEvents = [];

  const countersQuery = query(
    collection(db, 'clickCounters'),
    orderBy('clickCount', 'desc'),
    limit(200),
  );
  const eventsQuery = query(
    collection(db, 'clickEvents'),
    orderBy('clickedAt', 'desc'),
    limit(30),
  );

  const unsubCounters = onSnapshot(
    countersQuery,
    (snap) => {
      latestCounters = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate({ counters: latestCounters, events: latestEvents });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'clickCounters');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    },
  );

  const unsubEvents = onSnapshot(
    eventsQuery,
    (snap) => {
      latestEvents = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate({ counters: latestCounters, events: latestEvents });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'clickEvents');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    },
  );

  return () => {
    unsubCounters();
    unsubEvents();
  };
}

/**
 * Admin-only reset of tracked analytics records (chunked batches).
 */
export async function resetAllAnalytics() {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return 0;

  let deletedCount = 0;

  for (const colName of ['clickCounters', 'clickEvents']) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(250)));
      if (snap.empty) continue;
      const batch = writeBatch(db);
      snap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
        deletedCount += 1;
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
  }

  return deletedCount;
}

/**
 * Anonymous visitor submission of a validated appointment time request (no login required).
 */
export async function submitBookingRequest(payload) {
  if (isPreviewMode()) {
    return { id: 'preview-local', previewSkipped: true, ...payload };
  }
  await initFirebase();
  try {
    const docRef = await addDoc(collection(db, 'bookingRequests'), {
      clientName: payload.clientName,
      contact: payload.contact,
      slots: payload.slots,
      estimateSummary: payload.estimateSummary || '',
      notes: payload.notes || '',
      status: 'pending',
      syncedToSheet: false,
      createdAt: serverTimestamp(),
    });
    return { id: docRef.id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'bookingRequests');
  }
}

/**
 * Owner-only bounded read of recent booking requests.
 */
export async function fetchBookingRequests() {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return [];
  try {
    const q = query(collection(db, 'bookingRequests'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'bookingRequests');
  }
}

/**
 * Owner-only live subscription to booking requests so new submissions arrive
 * immediately and can auto-sync to Google Sheets when connected.
 */
export async function subscribeBookingRequests(onUpdate, onError) {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return () => {};
  const q = query(collection(db, 'bookingRequests'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'bookingRequests');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    },
  );
}

/**
 * Owner-only targeted update of a booking request's status or Google Sheets sync state.
 */
export async function updateBookingRequestRecord(requestId, { status, syncedToSheet }) {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return null;
  const patch = { updatedAt: serverTimestamp() };
  if (typeof status === 'string') patch.status = status;
  if (typeof syncedToSheet === 'boolean') patch.syncedToSheet = syncedToSheet;
  try {
    await updateDoc(doc(db, 'bookingRequests', requestId), patch);
    return patch;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookingRequests/${requestId}`);
  }
}

/**
 * Owner-only permanent deletion of a resolved (confirmed or declined) booking request
 * so Owner Insights stays focused strictly on pending requests.
 */
export async function deleteBookingRequestRecord(requestId) {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user || !requestId) return false;
  try {
    await deleteDoc(doc(db, 'bookingRequests', requestId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `bookingRequests/${requestId}`);
  }
}

/**
 * Owner-only read of saved Google Sheets link settings.
 */
export async function fetchStudioSheetsConfig() {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    const snap = await getDoc(doc(db, 'studioSettings', 'googleSheets'));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    if (isPermissionDeniedError(error)) return null;
    handleFirestoreError(error, OperationType.GET, 'studioSettings/googleSheets');
  }
}

/**
 * Owner-only save of linked Google Sheet configuration.
 */
export async function saveStudioSheetsConfig({
  spreadsheetId,
  spreadsheetTitle,
  sheetName,
  spreadsheetUrl,
  autoSync = true,
}) {
  await initFirebase();
  const user = auth?.currentUser;
  if (!user) return null;
  const record = {
    spreadsheetId: String(spreadsheetId || '').trim(),
    spreadsheetTitle: String(spreadsheetTitle || '').trim().slice(0, 160),
    sheetName: String(sheetName || '').trim().slice(0, 120),
    spreadsheetUrl: String(spreadsheetUrl || '').trim().slice(0, 300),
    autoSync: Boolean(autoSync),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'studioSettings', 'googleSheets'), record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'studioSettings/googleSheets');
  }
}
