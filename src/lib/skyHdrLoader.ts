/**
 * Fetch + decode the equirectangular sky HDR off the main thread when possible.
 * The decoded half-float pixels are cached per URL in memory so remounting the
 * engine in the same page does not refetch or reparse the asset.
 */
import { decodeRgbeToHalfFloat, type DecodedHdr } from './hdrCodec.ts';

interface HdrWorkerReply {
  ok: boolean;
  width?: number;
  height?: number;
  buffer?: ArrayBuffer;
  error?: string;
}

const decodedCache = new Map<string, Promise<DecodedHdr>>();

function decodeInWorker(url: string): Promise<DecodedHdr> {
  return new Promise<DecodedHdr>((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      reject(new Error('Worker unavailable'));
      return;
    }
    let worker: Worker;
    try {
      worker = new Worker(new URL('./hdrWorker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn();
    };
    worker.onmessage = (event: MessageEvent<HdrWorkerReply>) => {
      const reply = event.data;
      if (!reply?.ok || !reply.buffer || !reply.width || !reply.height) {
        finish(() => reject(new Error(reply?.error ?? 'HDR worker decode failed')));
        return;
      }
      const data = new Uint16Array(reply.buffer);
      finish(() => resolve({ width: reply.width!, height: reply.height!, data }));
    };
    worker.onerror = (event) => {
      finish(() => reject(new Error(event.message || 'HDR worker error')));
    };
    worker.postMessage({ url });
  });
}

async function decodeOnMainThread(url: string): Promise<DecodedHdr> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HDR fetch failed: ${response.status}`);
  return decodeRgbeToHalfFloat(await response.arrayBuffer());
}

export function loadSkyHdr(url: string): Promise<DecodedHdr> {
  const cached = decodedCache.get(url);
  if (cached) return cached;
  const pending = decodeInWorker(url)
    .catch(() => decodeOnMainThread(url))
    .catch((error: unknown) => {
      decodedCache.delete(url);
      throw error;
    });
  decodedCache.set(url, pending);
  return pending;
}

/** Test hook: clear the in-memory decoded HDR cache. */
export function resetSkyHdrCacheForTests(): void {
  decodedCache.clear();
}
