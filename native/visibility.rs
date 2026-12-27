//! Render-only projection. The command picker, flyby detector and renderer
//! share the same interpolated frame. Reserves are allocated only in a viewer.
use super::{World, DEAD};

#[derive(Default)]
pub(super) struct Frame {
    matrix: [f64; 16],
    screen: Vec<[f32; 4]>,
    visible: Vec<u32>,
    nearby: Vec<u32>,
    points: Vec<[f32; 5]>,
    point_count: usize,
}

#[no_mangle]
pub extern "C" fn camera(w: &mut World) -> *mut f64 {
    let n = w.a.phase.len();
    let f = &mut w.frame;
    if f.visible.len() != n {
        f.screen = vec![[0.; 4]; n];
        f.visible = vec![0; n];
        f.nearby = vec![0; n];
        f.points = vec![[0.; 5]; n];
    }
    f.matrix.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn frame_data(w: &World, id: usize) -> *const u8 {
    let f = &w.frame;
    match id {
        0 => f.screen.as_ptr().cast(),
        1 => f.visible.as_ptr().cast(),
        2 => f.nearby.as_ptr().cast(),
        _ => f.points.as_ptr().cast(),
    }
}

#[no_mangle]
pub extern "C" fn project(
    w: &mut World,
    n: usize,
    system: u8,
    lead: f64,
    width: f64,
    height: f64,
    scale: f64,
    distance: f64,
    hero: u32,
    selected: u32,
    director: bool,
    minimum: f64,
    density: f64,
) -> u32 {
    let f = &mut w.frame;
    let a = &w.a;
    let e = f.matrix;
    // A catapult camera travels along the deck, inside the carrier's
    // bounding sphere. Keep the ship that actually launched this fighter.
    let parent = if (hero as usize) < n {
        a.hangar[hero as usize] - 1
    } else {
        -1
    };
    let mut near = 0;
    let mut points = 0;

    // Wide maps must preserve the nine fronts. In a close shot, isolated
    // subpixel engines several sectors away resolve as faint pinpoints.
    let wide = ((distance - 12500.) / 20000.).clamp(0., 1.);
    let exposure = if distance > 22000. {
        1.05
    } else if n > 50000 {
        0.89
    } else {
        1.04
    };
    let fade_distance = (distance * 1.55).max(5900.);
    // With a gun-deck lens, other battles a sector away look like a
    // rectangular wall of lights. Dissolve them as we enter a local action.
    let local = if system == 1 {
        ((16500. - distance) / 9300.).clamp(0., 1.)
    } else {
        0.
    };

    for i in 0..n {
        if a.phase[i] == DEAD || a.system[i] != system {
            continue;
        }
        // Keep projection in f64. At 140,000 world units a float matrix
        // would introduce visible shake when tracking a small fighter.
        let x = a.x[i] as f64 + a.vx[i] as f64 * lead;
        let y = a.z[i] as f64 + a.vz[i] as f64 * lead;
        let z = a.y[i] as f64 + a.vy[i] as f64 * lead;
        let r = a.r[i] as f64;
        let depth = e[3] * x + e[7] * y + e[11] * z + e[15];
        // The deck lens intentionally sits inside the bounding sphere
        // of its own hull. Other ships still need safe near-plane clearance.
        let deck = i as i32 == parent;
        if (depth < 1.1 * r && i as u32 != hero && !deck) || (depth < 1. && !deck) {
            continue;
        }
        let depth = if deck { depth.max(1.) } else { depth };
        let key = i as u32 == hero || i as u32 == selected || deck;
        if director && !key && depth < distance * 0.84 && depth < r * 12. {
            continue;
        }
        let lateral = e[0] * x + e[4] * y + e[8] * z + e[12];
        if lateral.abs() > depth + 3. * r {
            continue;
        }
        let vertical = e[1] * x + e[5] * y + e[9] * z + e[13];
        if vertical.abs() > depth + 3. * r {
            continue;
        }
        let px = r * scale / depth;
        if key || px >= minimum {
            f.nearby[near] = i as u32;
            near += 1;
        } else {
            // Stable actor-based coverage instead of a new random sample on
            // every frame. Feather the threshold while zooming between scales.
            let far = (1.0 - (depth - 7200.) / 38000.).clamp(0., 1.);
            let range = (0.09 + px * 0.72 + far * far).max(wide).min(1.);
            let haze = local * ((depth - 10700.) / 11200.).clamp(0., 1.);
            let coverage = range * (density + px * 0.82).min(1.) * (1. - haze);
            let hash = (i as u32).wrapping_mul(2654435761);
            let noise = (hash >> 16) as f64 / 65536.;
            if noise >= coverage {
                continue;
            }
            let dissolve = ((coverage - noise) * 14. + (coverage - 0.929).max(0.) * 14.).min(1.);
            let light = exposure
                * (0.84 + (hash & 255) as f64 * 0.00139)
                * (1.30 - depth * 0.43 / fade_distance).clamp(0.26, 1.)
                * dissolve;
            let sign = if a.side[i] == 0 { 1. } else { -1. };
            f.points[points] = [
                x as f32,
                y as f32,
                z as f32,
                (r * 1.35).min(depth * 5.2 / scale) as f32,
                (sign * light) as f32,
            ];
            points += 1;
        }
        f.visible[points + near - 1] = i as u32;
        f.screen[i] = [
            ((0.5 + 0.5 * lateral / depth) * width) as f32,
            ((0.5 - 0.5 * vertical / depth) * height) as f32,
            px as f32,
            depth as f32,
        ];
    }
    f.point_count = points;
    near as u32
}

#[no_mangle]
pub extern "C" fn point_count(w: &World) -> usize {
    w.frame.point_count
}
