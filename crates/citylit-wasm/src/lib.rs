//! Targeted compute kernels for `citylit-pwa`, compiled with
//! `cargo build --release --target wasm32-unknown-unknown`.
//!
//! Uses a dependency-free flat `extern "C"` typed-array ABI so the resulting
//! `.wasm` binary stays small, requires no generated JS glue, and passes
//! `cargo test` natively on any platform.

pub mod globe;
pub mod noise;
pub mod occlusion;
pub mod physics;

use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};

/// Allocate `byte_len` bytes aligned for `f64` inside linear memory.
/// Returns a null pointer when `byte_len == 0` or allocation fails.
#[no_mangle]
pub extern "C" fn alloc(byte_len: usize) -> *mut u8 {
    if byte_len == 0 {
        return core::ptr::null_mut();
    }
    let Ok(layout) = Layout::from_size_align(byte_len, core::mem::align_of::<f64>()) else {
        return core::ptr::null_mut();
    };
    // Safety: `byte_len > 0` and alignment is a valid power of two.
    unsafe { std_alloc(layout) }
}

/// Free a buffer previously returned by [`alloc`].
#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, byte_len: usize) {
    if ptr.is_null() || byte_len == 0 {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(byte_len, core::mem::align_of::<f64>()) {
        // Safety: caller must pass the exact pointer and byte length from `alloc`.
        unsafe { std_dealloc(ptr, layout) };
    }
}

/// ABI version reported to the TypeScript bridge for safe feature detection.
#[no_mangle]
pub extern "C" fn citylit_wasm_abi_version() -> u32 {
    1
}

/// Batched 2D horizontal separation matching `separateCircleAgentsXZ`.
#[no_mangle]
pub extern "C" fn separate_circle_agents_xz(
    ax_ptr: *mut f32,
    az_ptr: *mut f32,
    scales_ptr: *const f32,
    count: usize,
    base_radius: f32,
) {
    if ax_ptr.is_null() || az_ptr.is_null() || scales_ptr.is_null() || count < 2 {
        return;
    }
    // Safety: caller allocates contiguous f32 slices of length `count`.
    let ax = unsafe { core::slice::from_raw_parts_mut(ax_ptr, count) };
    let az = unsafe { core::slice::from_raw_parts_mut(az_ptr, count) };
    let scales = unsafe { core::slice::from_raw_parts(scales_ptr, count) };
    physics::separate_circle_agents_xz(ax, az, scales, base_radius);
}

/// Batched rigid-body constraint solver matching `stepPhysicsConstraints` and
/// the flat f64 buffer layout in `tools/scriptc/wasm/physics.ts`.
///
/// Returns the number of doubles written to `out_ptr` (or 0 on invalid input).
#[no_mangle]
pub extern "C" fn step_physics_batch(
    in_ptr: *const f64,
    in_len: usize,
    out_ptr: *mut f64,
    out_cap: usize,
) -> usize {
    if in_ptr.is_null() || out_ptr.is_null() || in_len < physics::HEADER_DOUBLES {
        return 0;
    }
    // Safety: caller allocates contiguous f64 buffers matching `in_len` and `out_cap`.
    let input = unsafe { core::slice::from_raw_parts(in_ptr, in_len) };
    let output = unsafe { core::slice::from_raw_parts_mut(out_ptr, out_cap) };
    physics::step_physics_batch(input, output)
}

/// Fill a `width * height` grid of `fbm2` heightfield samples in row-major order.
#[no_mangle]
pub extern "C" fn fill_fbm2_grid(
    out_ptr: *mut f32,
    width: usize,
    height: usize,
    origin_x: f64,
    origin_y: f64,
    step_x: f64,
    step_y: f64,
) -> usize {
    let total = match width.checked_mul(height) {
        Some(n) => n,
        None => return 0,
    };
    if out_ptr.is_null() || total == 0 {
        return 0;
    }
    // Safety: caller allocates `total` contiguous f32 elements at `out_ptr`.
    let out = unsafe { core::slice::from_raw_parts_mut(out_ptr, total) };
    noise::fill_fbm2_grid(out, width, height, origin_x, origin_y, step_x, step_y);
    total
}

/// Fill `out_ptr` with `mulberry32` pseudo-random floats in `[0, 1)`.
#[no_mangle]
pub extern "C" fn mulberry32_fill(seed: u32, out_ptr: *mut f32, count: usize) -> usize {
    if out_ptr.is_null() || count == 0 {
        return 0;
    }
    // Safety: caller allocates `count` contiguous f32 elements at `out_ptr`.
    let out = unsafe { core::slice::from_raw_parts_mut(out_ptr, count) };
    globe::mulberry32_fill(seed, out);
    count
}

/// Rasterize an outer `[lon, lat, ...]` polygon ring (minus optional exclusion
/// rings packed sequentially via `excl_offsets_ptr` + `excl_lens_ptr`) into
/// spherical XYZ triples in `out_xyz_ptr`.
///
/// Returns the total number of floats written (`point_count * 3`).
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn generate_poly_dots(
    poly_ptr: *const f64,
    poly_len: usize,
    excl_data_ptr: *const f64,
    excl_data_len: usize,
    excl_offsets_ptr: *const u32,
    excl_lens_ptr: *const u32,
    excl_count: usize,
    step: f64,
    radius: f64,
    out_xyz_ptr: *mut f32,
    out_cap_floats: usize,
) -> usize {
    if poly_ptr.is_null() || out_xyz_ptr.is_null() || poly_len < 6 || out_cap_floats < 3 {
        return 0;
    }
    // Safety: caller guarantees valid slices for every non-null buffer pointer.
    let poly = unsafe { core::slice::from_raw_parts(poly_ptr, poly_len) };
    let excl_data = if excl_data_ptr.is_null() || excl_data_len == 0 {
        &[]
    } else {
        unsafe { core::slice::from_raw_parts(excl_data_ptr, excl_data_len) }
    };
    let excl_offsets = if excl_offsets_ptr.is_null() || excl_count == 0 {
        &[]
    } else {
        unsafe { core::slice::from_raw_parts(excl_offsets_ptr, excl_count) }
    };
    let excl_lens = if excl_lens_ptr.is_null() || excl_count == 0 {
        &[]
    } else {
        unsafe { core::slice::from_raw_parts(excl_lens_ptr, excl_count) }
    };
    let out_xyz = unsafe { core::slice::from_raw_parts_mut(out_xyz_ptr, out_cap_floats) };
    globe::generate_poly_dots(
        poly,
        excl_data,
        excl_offsets,
        excl_lens,
        step,
        radius,
        out_xyz,
    )
}
