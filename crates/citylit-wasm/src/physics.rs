//! Rigid-body constraint solver and 2D circle agent separation matching
//! `src/lib/dioramaPhysics.ts` and the flat f64 layout of
//! `tools/scriptc/wasm/physics.ts`.

pub const HEADER_DOUBLES: usize = 8;
pub const BODY_DOUBLES: usize = 20;
pub const OBSTACLE_DOUBLES: usize = 6;
pub const OUTPUT_BODY_DOUBLES: usize = 10;

const GRAVITY: f64 = 22.0;

#[derive(Clone, Copy, Default)]
struct Aabb {
    min_x: f64,
    min_y: f64,
    min_z: f64,
    max_x: f64,
    max_y: f64,
    max_z: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Axis {
    X,
    Y,
    Z,
}

#[derive(Clone, Copy)]
struct Overlap {
    axis: Axis,
    depth: f64,
    sign: f64,
}

#[derive(Clone, Copy)]
struct Body {
    x: f64,
    y: f64,
    z: f64,
    prev_x: f64,
    prev_y: f64,
    prev_z: f64,
    vx: f64,
    vy: f64,
    vz: f64,
    half_x: f64,
    half_y: f64,
    half_z: f64,
    foot_offset_y: f64,
    inverse_mass: f64,
    restitution: f64,
    max_hover_gap: f64,
    max_step_up: f64,
    max_snap_down: f64,
    support_y: f64,
    kinematic: bool,
    collide_static: bool,
    clamp_to_plinth: bool,
    grounded: bool,
}

struct PlinthBounds {
    min_x: f64,
    max_x: f64,
    min_z: f64,
    max_z: f64,
    floor_y: f64,
}

#[inline]
fn aabb_from_body(body: &Body) -> Aabb {
    let bottom_y = body.y + body.foot_offset_y;
    Aabb {
        min_x: body.x - body.half_x,
        min_y: bottom_y,
        min_z: body.z - body.half_z,
        max_x: body.x + body.half_x,
        max_y: bottom_y + body.half_y * 2.0,
        max_z: body.z + body.half_z,
    }
}

#[inline]
fn compute_aabb_overlap(a: &Aabb, b: &Aabb, prefer_horizontal: bool) -> Option<Overlap> {
    let ox = a.max_x.min(b.max_x) - a.min_x.max(b.min_x);
    if ox <= 0.0 {
        return None;
    }
    let oy = a.max_y.min(b.max_y) - a.min_y.max(b.min_y);
    if oy <= 0.0 {
        return None;
    }
    let oz = a.max_z.min(b.max_z) - a.min_z.max(b.min_z);
    if oz <= 0.0 {
        return None;
    }

    let center_ax = (a.min_x + a.max_x) * 0.5;
    let center_bx = (b.min_x + b.max_x) * 0.5;
    let center_ay = (a.min_y + a.max_y) * 0.5;
    let center_by = (b.min_y + b.max_y) * 0.5;
    let center_az = (a.min_z + a.max_z) * 0.5;
    let center_bz = (b.min_z + b.max_z) * 0.5;

    let y_compare = if prefer_horizontal { oy * 1.85 } else { oy };
    if ox <= oz && ox <= y_compare {
        Some(Overlap {
            axis: Axis::X,
            depth: ox,
            sign: if center_ax >= center_bx { 1.0 } else { -1.0 },
        })
    } else if oz <= ox && oz <= y_compare {
        Some(Overlap {
            axis: Axis::Z,
            depth: oz,
            sign: if center_az >= center_bz { 1.0 } else { -1.0 },
        })
    } else {
        Some(Overlap {
            axis: Axis::Y,
            depth: oy,
            sign: if center_ay >= center_by { 1.0 } else { -1.0 },
        })
    }
}

fn resolve_dynamic_pair(a: &mut Body, b: &mut Body) -> bool {
    let a_box = aabb_from_body(a);
    let b_box = aabb_from_body(b);
    let Some(overlap) = compute_aabb_overlap(&a_box, &b_box, true) else {
        return false;
    };

    let total_inv_mass = a.inverse_mass + b.inverse_mass;
    if total_inv_mass <= 1e-6 {
        return false;
    }

    let push = overlap.depth + 0.002;
    let share_a = a.inverse_mass / total_inv_mass;
    let share_b = b.inverse_mass / total_inv_mass;
    let e = a.restitution.min(b.restitution);

    match overlap.axis {
        Axis::X => {
            a.x += overlap.sign * push * share_a;
            b.x -= overlap.sign * push * share_b;
            let sep_vel = (a.vx - b.vx) * overlap.sign;
            if sep_vel < 0.0 {
                let j = (-(1.0 + e) * sep_vel) / total_inv_mass;
                a.vx += overlap.sign * j * a.inverse_mass;
                b.vx -= overlap.sign * j * b.inverse_mass;
            }
        }
        Axis::Z => {
            a.z += overlap.sign * push * share_a;
            b.z -= overlap.sign * push * share_b;
            let sep_vel = (a.vz - b.vz) * overlap.sign;
            if sep_vel < 0.0 {
                let j = (-(1.0 + e) * sep_vel) / total_inv_mass;
                a.vz += overlap.sign * j * a.inverse_mass;
                b.vz -= overlap.sign * j * b.inverse_mass;
            }
        }
        Axis::Y => {
            a.y += overlap.sign * push * share_a;
            b.y -= overlap.sign * push * share_b;
            let sep_vel = (a.vy - b.vy) * overlap.sign;
            if sep_vel < 0.0 {
                let j = (-(1.0 + e) * sep_vel) / total_inv_mass;
                a.vy += overlap.sign * j * a.inverse_mass;
                b.vy -= overlap.sign * j * b.inverse_mass;
            }
        }
    }
    true
}

fn resolve_static_obstacle(body: &mut Body, obstacle: &Aabb, body_box: &Aabb) -> bool {
    if compute_aabb_overlap(body_box, obstacle, true).is_none() {
        return false;
    }
    if body_box.min_y >= obstacle.max_y - body.max_step_up {
        return false;
    }

    let ox = body_box.max_x.min(obstacle.max_x) - body_box.min_x.max(obstacle.min_x);
    let oz = body_box.max_z.min(obstacle.max_z) - body_box.min_z.max(obstacle.min_z);
    let center_bx = (body_box.min_x + body_box.max_x) * 0.5;
    let center_ox = (obstacle.min_x + obstacle.max_x) * 0.5;
    let center_bz = (body_box.min_z + body_box.max_z) * 0.5;
    let center_oz = (obstacle.min_z + obstacle.max_z) * 0.5;

    if ox <= oz {
        let sign = if center_bx >= center_ox { 1.0 } else { -1.0 };
        body.x += sign * (ox + 0.004);
        if body.vx * sign < 0.0 {
            body.vx = 0.0;
        }
    } else {
        let sign = if center_bz >= center_oz { 1.0 } else { -1.0 };
        body.z += sign * (oz + 0.004);
        if body.vz * sign < 0.0 {
            body.vz = 0.0;
        }
    }
    true
}

fn solve_grounding(body: &mut Body, support_y: f64, floor_y: f64, dt: f64) -> bool {
    let target_surface = if support_y.is_finite() {
        floor_y.max(support_y)
    } else {
        floor_y
    };
    let foot_y = body.y + body.foot_offset_y;
    let gap = foot_y - target_surface;

    if gap <= 0.002 {
        body.y = target_surface - body.foot_offset_y;
        if body.vy < 0.0 {
            body.vy = 0.0;
        }
        body.grounded = true;
        return gap.abs() > 1e-4;
    }

    if gap <= body.max_snap_down {
        body.y = target_surface - body.foot_offset_y;
        body.vy = 0.0;
        body.grounded = true;
        return true;
    }

    if gap > body.max_hover_gap {
        body.grounded = false;
        let step_dt = dt.clamp(1.0 / 120.0, 0.05);
        body.vy -= GRAVITY * step_dt;
        let next_foot_y = foot_y + body.vy * step_dt;
        if next_foot_y <= target_surface {
            body.y = target_surface - body.foot_offset_y;
            body.vy = 0.0;
            body.grounded = true;
        } else {
            body.y = next_foot_y - body.foot_offset_y;
        }
        return true;
    }

    body.grounded = true;
    false
}

fn constrain_to_plinth(body: &mut Body, bounds: &PlinthBounds) -> bool {
    let mut clamped = false;
    let margin_x = body.half_x.min((bounds.max_x - bounds.min_x) * 0.25);
    let margin_z = body.half_z.min((bounds.max_z - bounds.min_z) * 0.25);
    let lo_x = bounds.min_x + margin_x;
    let hi_x = bounds.max_x - margin_x;
    let lo_z = bounds.min_z + margin_z;
    let hi_z = bounds.max_z - margin_z;

    if body.x < lo_x {
        body.x = lo_x;
        if body.vx < 0.0 {
            body.vx = 0.0;
        }
        clamped = true;
    } else if body.x > hi_x {
        body.x = hi_x;
        if body.vx > 0.0 {
            body.vx = 0.0;
        }
        clamped = true;
    }

    if body.z < lo_z {
        body.z = lo_z;
        if body.vz < 0.0 {
            body.vz = 0.0;
        }
        clamped = true;
    } else if body.z > hi_z {
        body.z = hi_z;
        if body.vz > 0.0 {
            body.vz = 0.0;
        }
        clamped = true;
    }

    let foot_y = body.y + body.foot_offset_y;
    if foot_y < bounds.floor_y {
        body.y = bounds.floor_y - body.foot_offset_y;
        if body.vy < 0.0 {
            body.vy = 0.0;
        }
        body.grounded = true;
        clamped = true;
    }

    clamped
}

pub fn step_physics_batch(input: &[f64], output: &mut [f64]) -> usize {
    if input.len() < HEADER_DOUBLES {
        return 0;
    }
    let dt = input[0];
    let bounds = PlinthBounds {
        min_x: input[1],
        max_x: input[2],
        min_z: input[3],
        max_z: input[4],
        floor_y: input[5],
    };
    let body_count_f = input[6].round();
    let obstacle_count_f = input[7].round();
    if body_count_f < 0.0 || obstacle_count_f < 0.0 {
        return 0;
    }
    let body_count = body_count_f as usize;
    let obstacle_count = obstacle_count_f as usize;

    let expected_in = match body_count
        .checked_mul(BODY_DOUBLES)
        .and_then(|b| obstacle_count.checked_mul(OBSTACLE_DOUBLES).map(|o| b + o))
        .and_then(|sum| HEADER_DOUBLES.checked_add(sum))
    {
        Some(n) => n,
        None => return 0,
    };
    let expected_out = match body_count
        .checked_mul(OUTPUT_BODY_DOUBLES)
        .and_then(|n| n.checked_add(1))
    {
        Some(n) => n,
        None => return 0,
    };
    if input.len() != expected_in || output.len() < expected_out {
        return 0;
    }

    let mut bodies = Vec::with_capacity(body_count);
    for i in 0..body_count {
        let at = HEADER_DOUBLES + i * BODY_DOUBLES;
        let flags = input[at + 19].round() as i32;
        bodies.push(Body {
            x: input[at],
            y: input[at + 1],
            z: input[at + 2],
            prev_x: input[at + 3],
            prev_y: input[at + 4],
            prev_z: input[at + 5],
            vx: input[at + 6],
            vy: input[at + 7],
            vz: input[at + 8],
            half_x: input[at + 9],
            half_y: input[at + 10],
            half_z: input[at + 11],
            foot_offset_y: input[at + 12],
            inverse_mass: input[at + 13],
            restitution: input[at + 14],
            max_hover_gap: input[at + 15],
            max_step_up: input[at + 16],
            max_snap_down: input[at + 17],
            support_y: input[at + 18],
            kinematic: (flags & 1) != 0,
            collide_static: (flags & 2) != 0,
            clamp_to_plinth: (flags & 4) != 0,
            grounded: (flags & 8) != 0,
        });
    }

    let obstacle_at = HEADER_DOUBLES + body_count * BODY_DOUBLES;
    let mut obstacles = Vec::with_capacity(obstacle_count);
    for j in 0..obstacle_count {
        let at = obstacle_at + j * OBSTACLE_DOUBLES;
        obstacles.push(Aabb {
            min_x: input[at],
            min_y: input[at + 1],
            min_z: input[at + 2],
            max_x: input[at + 3],
            max_y: input[at + 4],
            max_z: input[at + 5],
        });
    }

    let safe_dt = dt.clamp(0.0, 0.05);
    let ground_dt = if safe_dt == 0.0 { 1.0 / 60.0 } else { safe_dt };
    let mut corrections: usize = 0;

    for body in &mut bodies {
        if body.kinematic {
            if safe_dt > 1e-4 {
                body.vx = (body.x - body.prev_x) / safe_dt;
                body.vz = (body.z - body.prev_z) / safe_dt;
            }
        } else if safe_dt > 0.0 {
            body.x += body.vx * safe_dt;
            body.z += body.vz * safe_dt;
        }
        if body.clamp_to_plinth && constrain_to_plinth(body, &bounds) {
            corrections += 1;
        }
        if solve_grounding(body, body.support_y, bounds.floor_y, ground_dt) {
            corrections += 1;
        }
    }

    for _pass in 0..2 {
        for body in &mut bodies {
            if !body.collide_static {
                continue;
            }
            let mut body_box = aabb_from_body(body);
            for obstacle in &obstacles {
                if resolve_static_obstacle(body, obstacle, &body_box) {
                    body_box = aabb_from_body(body);
                    corrections += 1;
                }
            }
        }

        for i in 0..body_count {
            let (left, right) = bodies.split_at_mut(i + 1);
            let a = &mut left[i];
            for b in right {
                if resolve_dynamic_pair(a, b) {
                    corrections += 1;
                }
            }
        }
    }

    for body in &mut bodies {
        if body.clamp_to_plinth && constrain_to_plinth(body, &bounds) {
            corrections += 1;
        }
        if solve_grounding(body, body.support_y, bounds.floor_y, ground_dt) {
            corrections += 1;
        }
        body.prev_x = body.x;
        body.prev_y = body.y;
        body.prev_z = body.z;
    }

    output[0] = corrections as f64;
    for (i, body) in bodies.iter().enumerate() {
        let at = 1 + i * OUTPUT_BODY_DOUBLES;
        output[at] = body.x;
        output[at + 1] = body.y;
        output[at + 2] = body.z;
        output[at + 3] = body.prev_x;
        output[at + 4] = body.prev_y;
        output[at + 5] = body.prev_z;
        output[at + 6] = body.vx;
        output[at + 7] = body.vy;
        output[at + 8] = body.vz;
        output[at + 9] = if body.grounded { 1.0 } else { 0.0 };
    }

    expected_out
}

pub fn separate_circle_agents_xz(
    ax: &mut [f32],
    az: &mut [f32],
    scales: &[f32],
    base_radius: f32,
) {
    let count = ax.len().min(az.len()).min(scales.len());
    for i in 0..count {
        let ri = (base_radius * scales[i]).max(0.08);
        for j in (i + 1)..count {
            let rj = (base_radius * scales[j]).max(0.08);
            let min_dist = ri + rj;
            let dx = ax[i] - ax[j];
            let dz = az[i] - az[j];
            let dist_sq = dx * dx + dz * dz;
            if dist_sq >= min_dist * min_dist {
                continue;
            }
            if dist_sq < 1e-8 {
                ax[i] += min_dist * 0.5;
                ax[j] -= min_dist * 0.5;
                continue;
            }
            let dist = dist_sq.sqrt();
            let push = (min_dist - dist) * 0.5;
            let nx = dx / dist;
            let nz = dz / dist;
            ax[i] += nx * push;
            az[i] += nz * push;
            ax[j] -= nx * push;
            az[j] -= nz * push;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn separates_overlapping_circle_agents() {
        let mut ax = [0.0_f32, 0.1_f32];
        let mut az = [0.0_f32, 0.0_f32];
        let scales = [1.0_f32, 1.0_f32];
        separate_circle_agents_xz(&mut ax, &mut az, &scales, 0.24);
        assert!((ax[1] - ax[0]).abs() >= 0.479);
    }

    #[test]
    fn separates_two_dynamic_bodies_and_grounds_them() {
        let mut input = vec![
            1.0 / 60.0, -5.0, 5.0, -5.0, 5.0, 0.0, 2.0, 0.0,
        ];
        // Body 0 at origin slightly overlapping Body 1 along X.
        input.extend_from_slice(&[
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
            0.5, 0.5, 0.5, 0.0, 1.0, 0.2, 0.1, 0.1, 0.1, 0.0, 6.0,
        ]);
        input.extend_from_slice(&[
            0.4, 0.0, 0.0, 0.4, 0.0, 0.0, 0.0, 0.0, 0.0,
            0.5, 0.5, 0.5, 0.0, 1.0, 0.2, 0.1, 0.1, 0.1, 0.0, 6.0,
        ]);
        let mut output = vec![0.0_f64; 1 + 2 * OUTPUT_BODY_DOUBLES];
        let written = step_physics_batch(&input, &mut output);
        assert_eq!(written, output.len());
        assert!(output[0] >= 1.0);
        let x0 = output[1];
        let x1 = output[1 + OUTPUT_BODY_DOUBLES];
        assert!((x1 - x0).abs() >= 1.0);
    }
}
