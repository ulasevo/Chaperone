/*
 * Shared Firebase Web SDK client for Chaperone (GSI).
 * Works identically on static GitHub Pages and the local Node runtime.
 * Loads public web config from ../data/firebase-config.json (generated from firebase-applet-config.json).
 */
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  collection,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

export const OperationType = Object.freeze({
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
});

let cachedServicesPromise = null;

function sanitizeString(value, maxLen) {
  return String(value ?? "").trim().slice(0, maxLen);
}

export function isValidSlug(slug) {
  return typeof slug === "string" && slug.length >= 1 && slug.length <= 120 && /^[a-z0-9-]+$/.test(slug);
}

export function isValidVisitorToken(token) {
  return typeof token === "string" && token.length >= 12 && token.length <= 48 && /^[a-zA-Z0-9_-]{12,48}$/.test(token);
}

export function isValidHeartId(id) {
  return typeof id === "string" && id.length >= 15 && id.length <= 170 && /^[a-z0-9-]+__[a-zA-Z0-9_-]{12,48}$/.test(id);
}

export function isValidRecId(id) {
  return typeof id === "string" && id.length >= 16 && id.length <= 52 && /^rec_[a-zA-Z0-9_-]{12,48}$/.test(id);
}

export function isValidGiftId(id) {
  return typeof id === "string" && id.length >= 21 && id.length <= 53 && /^gift_[a-zA-Z0-9_-]{16,48}$/.test(id);
}

export function generateOpaqueToken(length = 22) {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-";
  const out = [];
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      out.push(alphabet[bytes[i] % alphabet.length]);
    }
  } else {
    for (let i = 0; i < length; i++) {
      out.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
    }
  }
  return out.join("");
}

export function handleFirestoreError(error, operationType, path, authInstance = null) {
  const user = authInstance?.currentUser || null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function loadFirebaseConfig() {
  const configUrl = new URL("../data/firebase-config.json", import.meta.url);
  const res = await fetch(configUrl.href, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not load Firebase web config (${res.status})`);
  }
  const cfg = await res.json();
  if (!cfg || !cfg.projectId || !cfg.apiKey) {
    throw new Error("Incomplete Firebase web configuration.");
  }
  return cfg;
}

export function getFirebaseServices() {
  if (!cachedServicesPromise) {
    cachedServicesPromise = (async () => {
      const config = await loadFirebaseConfig();
      const app = getApps().length ? getApps()[0] : initializeApp(config);
      const db = config.firestoreDatabaseId
        ? getFirestore(app, config.firestoreDatabaseId)
        : getFirestore(app);
      const auth = getAuth(app);
      return { app, db, auth, config };
    })();
  }
  return cachedServicesPromise;
}

export async function createVisitorHeart({ slug, pageType, track, artist, visitorToken }) {
  const cleanSlug = sanitizeString(slug, 120).toLowerCase();
  const cleanPageType = pageType === "p53" ? "p53" : "entry";
  const cleanTrack = sanitizeString(track, 160) || cleanSlug;
  const cleanArtist = sanitizeString(artist, 160) || "Unknown";
  const cleanToken = sanitizeString(visitorToken, 48);

  if (!isValidSlug(cleanSlug) || !isValidVisitorToken(cleanToken)) {
    throw new Error("Invalid heart identifier parameters.");
  }

  const { db, auth } = await getFirebaseServices();
  const heartId = `${cleanSlug}__${cleanToken}`;
  const path = `hearts/${heartId}`;
  const payload = {
    slug: cleanSlug,
    pageType: cleanPageType,
    track: cleanTrack,
    artist: cleanArtist,
    visitorToken: cleanToken,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "hearts", heartId), payload);
    return { heartId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

export async function attachVisitorHeartNote({ slug, visitorToken, note, senderName }) {
  const cleanSlug = sanitizeString(slug, 120).toLowerCase();
  const cleanToken = sanitizeString(visitorToken, 48);
  const cleanNote = sanitizeString(note, 400);
  const cleanSender = sanitizeString(senderName, 60);

  if (!isValidSlug(cleanSlug) || !isValidVisitorToken(cleanToken)) {
    throw new Error("Invalid heart identifier parameters.");
  }

  const { db, auth } = await getFirebaseServices();
  const heartId = `${cleanSlug}__${cleanToken}`;
  const path = `hearts/${heartId}`;
  const updates = {
    note: cleanNote,
    senderName: cleanSender,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, "hearts", heartId), updates);
    return { heartId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, auth);
  }
}

export async function removeVisitorHeart({ slug, visitorToken }) {
  const cleanSlug = sanitizeString(slug, 120).toLowerCase();
  const cleanToken = sanitizeString(visitorToken, 48);

  if (!isValidSlug(cleanSlug) || !isValidVisitorToken(cleanToken)) {
    throw new Error("Invalid heart identifier parameters.");
  }

  const { db, auth } = await getFirebaseServices();
  const heartId = `${cleanSlug}__${cleanToken}`;
  const path = `hearts/${heartId}`;

  try {
    await deleteDoc(doc(db, "hearts", heartId));
    return { heartId };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path, auth);
  }
}

export async function submitRecommendation({ link, provider, note, senderName = "", season = "" }) {
  const cleanLink = sanitizeString(link, 2000);
  const cleanProvider = sanitizeString(provider, 40);
  const cleanNote = sanitizeString(note, 4000);
  const cleanSender = sanitizeString(senderName, 80);
  const cleanSeason = sanitizeString(season, 24);

  if (cleanLink.length < 10 || !/^https?:\/\/.+$/i.test(cleanLink)) {
    throw new Error("Please provide a valid http(s) link.");
  }
  if (!cleanProvider) {
    throw new Error("Unsupported music provider.");
  }
  if (!cleanNote) {
    throw new Error("Please leave a short note.");
  }

  const { db, auth } = await getFirebaseServices();
  const recId = `rec_${generateOpaqueToken(20)}`;
  const path = `recommendations/${recId}`;
  const payload = {
    link: cleanLink,
    provider: cleanProvider,
    note: cleanNote,
    createdAt: serverTimestamp(),
  };
  if (cleanSender) payload.senderName = cleanSender;
  if (cleanSeason) payload.season = cleanSeason;

  try {
    await setDoc(doc(db, "recommendations", recId), payload);
    return { recId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

export async function createSignalGift({
  slug,
  pageType = "entry",
  track,
  artist,
  note,
  senderName = "",
  recipientName = "",
  season = "",
  wrapperPreset = "",
  wrapperIntensity = null,
}) {
  const cleanSlug = sanitizeString(slug, 120).toLowerCase();
  const cleanPageType = pageType === "p53" ? "p53" : "entry";
  const cleanTrack = sanitizeString(track, 160);
  const cleanArtist = sanitizeString(artist, 160);
  const cleanNote = sanitizeString(note, 400);
  const cleanSender = sanitizeString(senderName, 60);
  const cleanRecipient = sanitizeString(recipientName, 60);
  const cleanSeason = sanitizeString(season, 24);
  const cleanPreset = sanitizeString(wrapperPreset, 32).toLowerCase();
  const hasValidPreset = /^[a-z0-9-]+$/.test(cleanPreset);
  const rawIntensity = wrapperIntensity === null || wrapperIntensity === undefined || wrapperIntensity === "" ? NaN : Number(wrapperIntensity);
  const hasValidIntensity = Number.isFinite(rawIntensity);
  const cleanIntensity = hasValidIntensity ? Math.max(0, Math.min(100, Math.round(rawIntensity))) : null;

  if (!isValidSlug(cleanSlug) || !cleanTrack || !cleanArtist) {
    throw new Error("Please choose a valid song from the archive.");
  }
  if (!cleanNote) {
    throw new Error("Please write a short note to wrap with this song.");
  }

  const { db, auth } = await getFirebaseServices();
  const giftId = `gift_${generateOpaqueToken(22)}`;
  const path = `gifts/${giftId}`;
  const payload = {
    giftId,
    slug: cleanSlug,
    pageType: cleanPageType,
    track: cleanTrack,
    artist: cleanArtist,
    note: cleanNote,
    createdAt: serverTimestamp(),
  };
  if (cleanSender) payload.senderName = cleanSender;
  if (cleanRecipient) payload.recipientName = cleanRecipient;
  if (cleanSeason) payload.season = cleanSeason;
  if (hasValidPreset) payload.wrapperPreset = cleanPreset;
  if (cleanIntensity !== null) payload.wrapperIntensity = cleanIntensity;

  try {
    await setDoc(doc(db, "gifts", giftId), payload);
    return { giftId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

export async function getSignalGift(giftId) {
  const cleanId = sanitizeString(giftId, 53);
  if (!isValidGiftId(cleanId)) {
    return null;
  }
  const { db, auth } = await getFirebaseServices();
  const path = `gifts/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, "gifts", cleanId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      giftId: data.giftId || snap.id,
      slug: data.slug || "",
      pageType: data.pageType === "p53" ? "p53" : "entry",
      track: data.track || "",
      artist: data.artist || "",
      note: data.note || "",
      senderName: data.senderName || "",
      recipientName: data.recipientName || "",
      season: data.season || "",
      wrapperPreset: typeof data.wrapperPreset === "string" ? data.wrapperPreset : "",
      wrapperIntensity: typeof data.wrapperIntensity === "number" ? data.wrapperIntensity : null,
      createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path, auth);
  }
}

export async function signInOwnerWithGoogle() {
  const { auth } = await getFirebaseServices();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    return await signInWithPopup(auth, provider);
  } catch (err) {
    if (
      err?.code === "auth/popup-blocked" ||
      err?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      return signInWithRedirect(auth, provider);
    }
    throw err;
  }
}

export async function consumeOwnerRedirectResult() {
  const { auth } = await getFirebaseServices();
  return getRedirectResult(auth);
}

export async function signOutOwner() {
  const { auth } = await getFirebaseServices();
  return signOut(auth);
}

export async function subscribeAuthState(callback) {
  const { auth } = await getFirebaseServices();
  return onAuthStateChanged(auth, callback);
}

export async function listAllHeartsForOwner() {
  const { db, auth } = await getFirebaseServices();
  const path = "hearts";
  try {
    const q = query(collection(db, path), orderBy("updatedAt", "desc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        slug: data.slug || "",
        pageType: data.pageType || "entry",
        track: data.track || "",
        artist: data.artist || "",
        note: data.note || "",
        senderName: data.senderName || "",
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
        updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function listAllRecommendationsForOwner() {
  const { db, auth } = await getFirebaseServices();
  const path = "recommendations";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        link: data.link || "",
        provider: data.provider || "",
        note: data.note || "",
        senderName: data.senderName || "",
        season: data.season || "",
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function deleteHeartForOwner(heartId) {
  const cleanId = sanitizeString(heartId, 170);
  if (!isValidHeartId(cleanId)) {
    throw new Error("Invalid heart document ID.");
  }
  const { db, auth } = await getFirebaseServices();
  const path = `hearts/${cleanId}`;
  try {
    await deleteDoc(doc(db, "hearts", cleanId));
    return { heartId: cleanId };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path, auth);
  }
}

export async function deleteRecommendationForOwner(recId) {
  const cleanId = sanitizeString(recId, 52);
  if (!isValidRecId(cleanId)) {
    throw new Error("Invalid recommendation document ID.");
  }
  const { db, auth } = await getFirebaseServices();
  const path = `recommendations/${cleanId}`;
  try {
    await deleteDoc(doc(db, "recommendations", cleanId));
    return { recId: cleanId };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path, auth);
  }
}
