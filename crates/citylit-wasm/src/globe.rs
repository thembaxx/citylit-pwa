//! Globe geometry and deterministic PRNG kernels matching
//! `src/lib/globeMath.ts` and `buildDotPositions` in `src/three/globeScene.ts`.

use core::f64::consts::PI;

#[inline]
pub fn lat_lon_to_vec3(lat: f64, lon: f64, radius: f64) -> [f64; 3] {
    let phi = ((90.0 - lat) * PI) / 180.0;
    let theta = ((lon + 180.0) * PI) / 180.0;
    let sin_phi = phi.sin();
    [
        -radius * sin_phi * theta.cos(),
        radius * phi.cos(),
        radius * sin_phi * theta.sin(),
    ]
}

#[inline]
pub fn point_in_poly(x: f64, y: f64, poly: &[f64]) -> bool {
    if poly.len() < 6 {
        return false;
    }
    let mut inside = false;
    let mut j = poly.len() - 2;
    let mut i = 0;
    while i < poly.len() {
        let xi = poly[i];
        let yi = poly[i + 1];
        let xj = poly[j];
        let yj = poly[j + 1];
        if (yi > y) != (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi {
            inside = !inside;
        }
        j = i;
        i += 2;
    }
    inside
}

pub fn mulberry32_fill(seed: u32, out: &mut [f32]) {
    let mut a = seed;
    for slot in out.iter_mut() {
        a = a.wrapping_add(0x6d2b_79f5);
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = (t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t))) ^ t;
        let v = (t ^ (t >> 14)) as f64 / 4_294_967_296.0;
        *slot = v as f32;
    }
}

pub fn generate_poly_dots(
    poly: &[f64],
    excl_data: &[f64],
    excl_offsets: &[u32],
    excl_lens: &[u32],
    step: f64,
    radius: f64,
    out_xyz: &mut [f32],
) -> usize {
    if poly.len() < 6 || !step.is_finite() || step <= 0.0 {
        return 0;
    }

    let mut x0 = 999.0_f64;
    let mut x1 = -999.0_f64;
    let mut y0 = 999.0_f64;
    let mut y1 = -999.0_f64;
    let mut i = 0;
    while i + 1 < poly.len() {
        x0 = x0.min(poly[i]);
        x1 = x1.max(poly[i]);
        y0 = y0.min(poly[i + 1]);
        y1 = y1.max(poly[i + 1]);
        i += 2;
    }

    let excl_count = excl_offsets.len().min(excl_lens.len());
    let mut written = 0usize;
    let mut y = y0;
    while y <= y1 {
        let mut x = x0;
        while x <= x1 {
            if written + 3 > out_xyz.len() {
                return written;
            }
            if point_in_poly(x, y, poly) {
                let mut excluded = false;
                for k in 0..excl_count {
                    let start = excl_offsets[k] as usize;
                    let len = excl_lens[k] as usize;
                    if let Some(end) = start.checked_add(len) {
                        if end <= excl_data.len() && point_in_poly(x, y, &excl_data[start..end]) {
                            excluded = true;
                            break;
                        }
                    }
                }
                if !excluded {
                    let p = lat_lon_to_vec3(y, x, radius);
                    out_xyz[written] = p[0] as f32;
                    out_xyz[written + 1] = p[1] as f32;
                    out_xyz[written + 2] = p[2] as f32;
                    written += 3;
                }
            }
            x += step;
        }
        y += step;
    }

    written
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_dots_inside_square_and_respects_hole() {
        let outer = [0.0, 0.0, 10.0, 0.0, 10.0, 10.0, 0.0, 10.0];
        let hole = [4.0, 4.0, 6.0, 4.0, 6.0, 6.0, 4.0, 6.0];
        let mut out_full = vec![0.0_f32; 300];
        let mut out_holed = vec![0.0_f32; 300];
        let n_full = generate_poly_dots(&outer, &[], &[], &[], 1.0, 5.0, &mut out_full);
        let n_holed = generate_poly_dots(&outer, &hole, &[0], &[8], 1.0, 5.0, &mut out_holed);
        assert!(n_full > 0 && n_full % 3 == 0);
        assert!(n_holed < n_full);
    }

    #[test]
    fn mulberry32_matches_known_range() {
        let mut out = [0.0_f32; 8];
        mulberry32_fill(42, &mut out);
        assert!(out.iter().all(|&v| (0.0..1.0).contains(&v)));
    }
}
