import { packSurface } from '../three/surfaceCodec';
self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    self.postMessage(await packSurface(data));
  } catch {
    self.postMessage(null);
  }
};
