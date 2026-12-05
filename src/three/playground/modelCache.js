/* ─────────────────────────────────────────────────────────────
   Downloads GLB files once, with streaming progress.

   - Concurrent callers share one request (React StrictMode mounts
     effects twice in dev, and the page can preload on hover).
   - Small models stay in memory so revisiting the page is instant.
     Large ones are dropped after use and served from the HTTP cache
     instead, to avoid pinning ~100 MB of RAM.

   Deliberately free of three.js imports so the navbar/layout can
   call preloadCarModel() without pulling three into the main chunk.
   ───────────────────────────────────────────────────────────── */

export const CAR_MODEL_URL = '/models/porsche_gt4.glb';

const KEEP_IN_MEMORY_BYTES = 30 * 1024 * 1024;
const cache = new Map(); // url -> { promise, listeners, last, buffer? }

async function download(url, report) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} while loading ${url}`);

  // With Content-Encoding the length header is the *compressed* size,
  // so it can't be used as a progress denominator.
  const encoding = res.headers.get('content-encoding');
  const length = Number(res.headers.get('content-length')) || 0;
  const total = encoding && encoding !== 'identity' ? 0 : length;

  if (!res.body) {
    const buf = await res.arrayBuffer();
    report({ loaded: buf.byteLength, total: buf.byteLength });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    report({ loaded, total });
  }

  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  report({ loaded, total: loaded });
  return out.buffer;
}

/**
 * Returns { promise, unsubscribe }. `onProgress` receives
 * { loaded, total } where total is 0 when unknown.
 */
export function loadModelBuffer(url, onProgress) {
  let entry = cache.get(url);

  if (!entry) {
    entry = { listeners: new Set(), last: { loaded: 0, total: 0 } };
    const report = (p) => {
      entry.last = p;
      entry.listeners.forEach((fn) => fn(p));
    };
    entry.promise = download(url, report).then(
      (buffer) => {
        if (buffer.byteLength > KEEP_IN_MEMORY_BYTES) cache.delete(url);
        return buffer;
      },
      (err) => {
        cache.delete(url); // allow a retry to start a fresh request
        throw err;
      }
    );
    cache.set(url, entry);
  }

  if (onProgress) {
    entry.listeners.add(onProgress);
    onProgress(entry.last);
  }

  return {
    promise: entry.promise,
    unsubscribe: () => onProgress && entry.listeners.delete(onProgress),
  };
}

/** Fire-and-forget warm-up, e.g. on hovering a link to the playground. */
export function preloadCarModel() {
  loadModelBuffer(CAR_MODEL_URL).promise.catch(() => {});
}
