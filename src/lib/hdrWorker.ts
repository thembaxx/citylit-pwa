import { decodeRgbeToHalfFloat } from './hdrCodec.ts';

interface HdrWorkerScope {
  onmessage: ((event: MessageEvent<{ url: string }>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

const scope = self as unknown as HdrWorkerScope;

scope.onmessage = (event) => {
  const { url } = event.data;
  fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HDR fetch failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((buffer) => {
      const decoded = decodeRgbeToHalfFloat(buffer);
      scope.postMessage(
        {
          ok: true,
          width: decoded.width,
          height: decoded.height,
          buffer: decoded.data.buffer,
        },
        [decoded.data.buffer]
      );
    })
    .catch((error: unknown) => {
      scope.postMessage({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
};
