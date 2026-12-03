/**
 * Open-shell audit.
 *
 * A ribbon of road that stops without a cap leaves a boundary edge: the mesh
 * has a hole where a wall should be, which is exactly the "road ends in the
 * air" artifact. An edge shared by a single triangle in a closed solid is
 * always a bug; in an intentionally open sheet (ground plane, decal, cloth) it
 * is expected, so the caller decides which meshes may be open.
 */

export interface OpenShellReport {
  /** Edges referenced by exactly one triangle. */
  readonly boundaryEdges: number;
  /** Edges referenced by more than two triangles. */
  readonly nonManifoldEdges: number;
  readonly triangles: number;
  readonly ok: boolean;
}

/**
 * Count boundary and non-manifold edges. Vertices are treated as already
 * welded; duplicated vertices show up as extra boundary edges, which is the
 * signal wanted here.
 */
export function auditOpenShells(
  indices: ArrayLike<number>,
  vertexCount?: number,
): OpenShellReport {
  const triangles = Math.floor(indices.length / 3);
  const counts = new Map<number, number>();
  const limit = vertexCount ?? Infinity;
  const key = (a: number, b: number) => (a < b ? a * limit + b : b * limit + a);

  for (let t = 0; t < triangles; t++) {
    const a = indices[t * 3];
    const b = indices[t * 3 + 1];
    const c = indices[t * 3 + 2];
    if (a === b || b === c || c === a) continue;
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const edge = key(from, to);
      counts.set(edge, (counts.get(edge) ?? 0) + 1);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of counts.values()) {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
  }

  return {
    boundaryEdges,
    nonManifoldEdges,
    triangles,
    ok: boundaryEdges === 0 && nonManifoldEdges === 0,
  };
}