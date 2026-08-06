// Call audio: recording the rep's own side, and storing it.
//
// Why this exists: the scorecard grades "Tonality & control" from a text transcript, which cannot
// actually hear you. The recording is the only way to check the one thing the grader is blind to.
//
// IndexedDB rather than localStorage: a 5-minute call is roughly 1MB, and localStorage caps out
// around 5MB for the whole origin, so three or four calls would break saving entirely.

const DB = "d2d-audio";
const STORE = "calls";
export const KEEP_RECORDINGS = 20;   // audio for the N most recent saved calls; text is kept forever

function open() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("no-idb"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode) { return db.transaction(STORE, mode).objectStore(STORE); }

export async function putAudio(id, blob) {
  try {
    const db = await open();
    await new Promise((res, rej) => {
      const r = tx(db, "readwrite").put(blob, id);
      r.onsuccess = res; r.onerror = () => rej(r.error);
    });
    return true;
  } catch (_) { return false; }
}

export async function getAudio(id) {
  try {
    const db = await open();
    return await new Promise((res, rej) => {
      const r = tx(db, "readonly").get(id);
      r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error);
    });
  } catch (_) { return null; }
}

export async function deleteAudio(id) {
  try {
    const db = await open();
    await new Promise((res) => { const r = tx(db, "readwrite").delete(id); r.onsuccess = res; r.onerror = res; });
  } catch (_) {}
}

// Drop audio for anything not in keepIds. Called after each save so the store self-limits.
export async function pruneAudio(keepIds) {
  try {
    const keep = new Set(keepIds);
    const db = await open();
    const ids = await new Promise((res, rej) => {
      const r = tx(db, "readonly").getAllKeys();
      r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
    });
    for (const id of ids) if (!keep.has(id)) await deleteAudio(id);
  } catch (_) {}
}

// ---------- recording ----------
// One continuous recording per call. Per-turn offsets are stored on the transcript instead of
// cutting the audio up, because turns are only known after the fact (endpointing decides when a
// turn ended), so slicing accurately at record time is not possible.
export function createRecorder() {
  let rec = null, stream = null, chunks = [], startedAt = 0, mime = "";

  return {
    startedAt: () => startedAt,
    async start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(
          (t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)
        ) || "";
        rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
        chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.start(1000);
        startedAt = Date.now();
        return true;
      } catch (_) {
        rec = null; stream = null;   // denied or unsupported: the call still works, just unrecorded
        return false;
      }
    },
    // Resolves to a Blob, or null if nothing was captured.
    stop() {
      return new Promise((resolve) => {
        if (!rec) return resolve(null);
        const r = rec;
        r.onstop = () => {
          if (stream) stream.getTracks().forEach((t) => t.stop());
          rec = null; stream = null;
          resolve(chunks.length ? new Blob(chunks, { type: mime || "audio/webm" }) : null);
        };
        try { r.stop(); } catch (_) { resolve(null); }
      });
    },
    active: () => !!rec,
  };
}
