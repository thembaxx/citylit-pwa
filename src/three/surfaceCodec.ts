// Deflate RGBA directly. Encoding through a canvas could change transparent RGB.
export async function packSurface(raw: Blob): Promise<Blob | null> {
  const stream = raw.stream().pipeThrough(new CompressionStream('gzip'));
  const packed = await new Response(stream).blob();
  return packed.size < raw.size ? packed.slice(0, packed.size, 'application/gzip') : null;
}

export async function unpackSurface(packed: Blob, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 16 * 1024 * 1024) return null;
  try {
    const reader = packed.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const pixels = new Uint8ClampedArray(size);
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return offset === size ? pixels : null;
      if (offset + value.length > size) {
        await reader.cancel();
        return null;
      }
      pixels.set(value, offset);
      offset += value.length;
    }
  } catch {
    return null;
  }
}
