//! Deterministic 2D value noise and fBM kernels matching
//! `hashSeed`, `noise2`, and `fbm2` in `src/three/placesSliceAssets.ts`.

#[inline]
pub fn hash_seed(x: f64, y: f64) -> f64 {
    let s = (x * 127.1 + y * 311.7).sin() * 43_758.5453;
    s - s.floor()
}

#[inline]
pub fn noise2(x: f64, y: f64) -> f64 {
    let ix = x.floor();
    let iy = y.floor();
    let fx = x - ix;
    let fy = y - iy;
    let ux = fx * fx * (3.0 - 2.0 * fx);
    let uy = fy * fy * (3.0 - 2.0 * fy);
    let a = hash_seed(ix, iy);
    let b = hash_seed(ix + 1.0, iy);
    let c = hash_seed(ix, iy + 1.0);
    let d = hash_seed(ix + 1.0, iy + 1.0);
    a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

#[inline]
pub fn fbm2(x: f64, y: f64) -> f64 {
    noise2(x, y) * 0.55
        + noise2(x * 2.1 + 7.3, y * 2.1 + 3.7) * 0.3
        + noise2(x * 4.3 + 19.1, y * 4.3 + 11.9) * 0.15
}

pub fn fill_fbm2_grid(
    out: &mut [f32],
    width: usize,
    height: usize,
    origin_x: f64,
    origin_y: f64,
    step_x: f64,
    step_y: f64,
) {
    let mut idx = 0;
    for row in 0..height {
        let y = origin_y + (row as f64) * step_y;
        for col in 0..width {
            if idx >= out.len() {
                return;
            }
            let x = origin_x + (col as f64) * step_x;
            out[idx] = fbm2(x, y) as f32;
            idx += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fbm2_stays_bounded_and_deterministic() {
        let mut grid = vec![0.0_f32; 16];
        fill_fbm2_grid(&mut grid, 4, 4, -2.0, -2.0, 0.5, 0.5);
        for &v in &grid {
            assert!((0.0..=1.0).contains(&v), "unexpected fbm2 value {v}");
        }
        assert_eq!(grid[0], fbm2(-2.0, -2.0) as f32);
    }
}
