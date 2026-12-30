//! Same cell march as surfaceBakePass. The host supplies the original f32
//! hemisphere and trig tables, promoted to f64, so no libm trig is needed.
fn rotation(seed: u32, ray: u32) -> usize {
    let mut h = seed
        .wrapping_mul(2654435761)
        .wrapping_add(ray.wrapping_mul(2246822519))
        ^ 0x9e3779b9;
    h = (h ^ (h >> 16)).wrapping_mul(0x85ebca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
    ((h ^ (h >> 16)) >> 24) as usize
}

fn bake(params: &[f64], solid: &[u32], vertices: &mut [f64], first: u32) -> bool {
    let (cell, reach) = (params[0], params[1]);
    let (sx, sy, sz) = (params[5] as usize, params[6] as usize, params[7] as usize);
    let rays = params[8] as usize;
    if !(cell > 0.0 && reach > 0.0 && reach / cell < 1000.0)
        || !(1..=10).contains(&rays)
        || sx.max(sy).max(sz) > 1024
        || sx * sy * sz > solid.len() * 32
    {
        return false;
    }
    let inv = 1.0 / cell;
    let step = cell * 0.62;
    let start = cell * 1.6;
    let stride = step * inv;
    let offset = start * inv;
    let weight = 0.45 / reach;
    for (i, p) in vertices.chunks_exact_mut(6).enumerate() {
        let (nx, ny, nz) = (p[3], p[4], p[5]);
        let (mut ux, mut uy, mut uz) = if ny.abs() > 0.9 {
            (0.0, -nz, ny)
        } else {
            (nz, 0.0, -nx)
        };
        let u = (ux * ux + uy * uy + uz * uz).sqrt();
        if u > 0.0 {
            ux /= u;
            uy /= u;
            uz /= u;
        }
        let (mut wx, mut wy, mut wz) = (ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux);
        let w = (wx * wx + wy * wy + wz * wz).sqrt();
        if w > 0.0 {
            wx /= w;
            wy /= w;
            wz /= w;
        }
        let origin = [
            (p[0] - params[2]) * inv + 0.5,
            (p[1] - params[3]) * inv + 0.5,
            (p[2] - params[4]) * inv + 0.5,
        ];
        let mut blocked = 0.0;
        for r in 0..rays {
            let j = rotation(first + i as u32 + 2, r as u32);
            let (cs, sn) = (params[9 + j], params[265 + j]);
            let (rx, ry, rz) = (params[521 + r], params[531 + r], params[541 + r]);
            let (a, b) = (rx * cs - ry * sn, rx * sn + ry * cs);
            let (dx, dy, dz) = (
                ux * a + wx * b + nx * rz,
                uy * a + wy * b + ny * rz,
                uz * a + wz * b + nz * rz,
            );
            let (mut x, mut y, mut z) = (
                origin[0] + dx * offset,
                origin[1] + dy * offset,
                origin[2] + dz * offset,
            );
            let mut t = start;
            while t <= reach {
                if x < 0.0
                    || y < 0.0
                    || z < 0.0
                    || x >= sx as f64
                    || y >= sy as f64
                    || z >= sz as f64
                {
                    break;
                }
                let pos = (z as usize * sy + y as usize) * sx + x as usize;
                if solid[pos >> 5] & (1 << (pos & 31)) != 0 {
                    blocked += 1.0 - t * weight;
                    break;
                }
                x += dx * stride;
                y += dy * stride;
                z += dz * stride;
                t += step;
            }
        }
        p[0] = 1.0 - 0.72 * (blocked / rays as f64);
    }
    true
}

/// # Safety
/// The caller supplies disjoint, aligned allocations of 551 doubles,
/// word_count u32s and count groups of six doubles (xyz, normal).
#[no_mangle]
pub unsafe extern "C" fn bake_occlusion(
    params: *const f64,
    words: *const u32,
    word_count: usize,
    points: *mut f64,
    count: usize,
) -> bool {
    bake_occlusion_range(params, words, word_count, points, count, 0)
}

/// # Safety
/// Same disjoint slices as bake_occlusion. first is the vertex ordinal
/// in the complete scene, so each partition uses the original ray pattern.
#[no_mangle]
pub unsafe extern "C" fn bake_occlusion_range(
    params: *const f64,
    words: *const u32,
    word_count: usize,
    points: *mut f64,
    count: usize,
    first: u32,
) -> bool {
    if first > 1_000_000
        || params.is_null()
        || words.is_null()
        || points.is_null()
        || count > 1_000_000
        || word_count > 125_000
    {
        return false;
    }
    bake(
        std::slice::from_raw_parts(params, 551),
        std::slice::from_raw_parts(words, word_count),
        std::slice::from_raw_parts_mut(points, count * 6),
        first,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vertical_ray_hits_only_occupied_cells() {
        let mut params = [0.0; 551];
        params[..9].copy_from_slice(&[1., 3., 0., 0., 0., 4., 4., 4., 1.]);
        params[541] = 1.;
        let mut p = [0., 0., 0., 0., 1., 0.];
        assert!(bake(&params, &[1 << 8, 0], &mut p, 0));
        assert_eq!(p[0], 1. - 0.72 * (1. - 1.6 * (0.45 / 3.)));
        assert!(bake(&params, &[0, 0], &mut p, 0));
        assert_eq!(p[0], 1.);
        assert!(!bake(&params, &[], &mut p, 0));
    }
}
