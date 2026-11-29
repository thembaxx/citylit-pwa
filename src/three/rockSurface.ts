/**
 * Subtle model-space bedding variation for rock vertex colors.
 * The bands are a lightweight, original implementation inspired by procedural
 * strata studies; they modulate existing color only and do not alter geometry.
 */
export function rockBeddingTone(x: number, y: number, z: number): number {
  const warpedY =
    y +
    Math.sin(x * 0.31 + z * 0.47) * 0.055 +
    Math.sin(x * 0.9 - z * 0.58) * 0.018;
  const phase = ((warpedY * 2.8) % 1 + 1) % 1;
  const seamDistance = Math.min(phase, 1 - phase);
  const seamT = Math.min(1, Math.max(0, seamDistance / 0.045));
  const seam = 1 - seamT * seamT * (3 - 2 * seamT);
  return 0.99 + Math.sin(warpedY * 17.6) * 0.018 - seam * 0.035;
}
