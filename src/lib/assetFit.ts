/**
 * Asset fitting.
 *
 * A GLB arrives in whatever units the artist used. Everything placed on a
 * stand has to hit a known world height, so the loader measures the bounding
 * box once and scales by a single uniform factor - never three different ones,
 * which would stretch the silhouette.
 */

export interface AssetBox {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface AssetFit {
  /** Uniform scale to reach the target height. */
  readonly scale: number;
  /** Height of the asset before scaling. */
  readonly sourceHeight: number;
  /** Foot offset applied so the base sits on y = 0, already scaled. */
  readonly lift: number;
}

export function fitAssetToHeight(box: AssetBox, targetHeight: number): AssetFit {
  const sourceHeight = Math.max(0, box.max.y - box.min.y);
  const target = Math.max(1e-3, targetHeight);
  if (sourceHeight < 1e-6) return { scale: 1, sourceHeight, lift: 0 };
  const scale = target / sourceHeight;
  return { scale, sourceHeight, lift: box.min.y === 0 ? 0 : -box.min.y * scale };
}
