//! Interstellar movement stays disjoint from the combat grid. Counts are
//! returned as deltas so JS can publish jumps and arrivals without rescanning.
use super::{World, HZ, LIVE};

const MUSTER: u8 = 0;
const SPOOL: u8 = 1;
const WARP: u8 = 2;
const DROP: u8 = 3;

#[no_mangle]
pub extern "C" fn transit(
    w: &mut World,
    start: usize,
    end: usize,
    tick: i32,
    home: f32,
    gate: f32,
    control: u32,
    strength0: i32,
    strength1: i32,
) -> *const i32 {
    w.crossings.fill(0);
    let a = &mut w.a;
    let initial = [strength0, strength1];
    for i in start..end {
        if a.phase[i] >= LIVE {
            continue;
        }
        let side = a.side[i] as usize;
        let sign = 1.0 - 2.0 * side as f32;
        let leave = a.leave[i];
        let enter = a.enter[i];
        let (x, y, z);
        let mut system = a.system[i];
        if tick < leave {
            let u = (tick - a.origin[i]) as f32 / (leave - a.origin[i]) as f32;
            let v = u * u * (3.0 - 2.0 * u);
            let spool = (1.0 - (leave - tick) as f32 / 88.0).max(0.0);
            a.phase[i] = if spool > 0.0 { SPOOL } else { MUSTER };
            x = a.startX[i]
                + (sign * (home - 3200.0) + a.rallyX[i] - a.startX[i]) * v
                + sign * 3200.0 * spool.powi(4);
            y = a.startY[i] + (a.rallyY[i] - a.startY[i]) * v;
            z = a.startZ[i] + (a.rallyZ[i] - a.startZ[i]) * v;
        } else if tick < enter {
            a.phase[i] = WARP;
            system = 3 + side as u8;
            x = sign * (home + 76000.0 * (tick - leave) as f32 / (enter - leave) as f32)
                + a.rallyX[i];
            y = a.rallyY[i];
            z = a.rallyZ[i];
        } else {
            if a.phase[i] == WARP && a.serial[i] > initial[side] {
                // Each half of the ownership mask belongs to one faction.
                let held = |node: usize| control & (1 << (node + 16 * side)) != 0;
                let g = w.goals[a.group[i] as usize];
                if held(2 * side) {
                    if g.depot > 0.0 && held(g.depot as usize) {
                        a.rallyX[i] = g.port_x + gate * sign + a.rallyX[i] * 0.41;
                        a.rallyY[i] = g.port_y + a.rallyY[i] * 0.46;
                        a.rallyZ[i] = g.port_z + a.rallyZ[i] * 0.46;
                    } else if held(1) && g.advance > 0.0 {
                        a.rallyX[i] += sign * 44000.0;
                    }
                }
            }
            system = 1;
            let u = ((tick - enter) as f32 / 54.0).min(1.0);
            x = sign * (-gate - 2450.0 * (1.0 - u).powi(3) + 255.0 * u) + a.rallyX[i];
            y = a.rallyY[i];
            z = a.rallyZ[i];
            if u >= 1.0 {
                if a.order[i] == 4 {
                    a.dx[i] = x;
                    a.dy[i] = y;
                    a.dz[i] = z;
                    a.order[i] = 1;
                }
                a.phase[i] = LIVE;
                a.vx[i] = sign * 285.0;
            } else {
                a.phase[i] = DROP;
                a.vx[i] = sign * (285.0 + 8166.0 * (1.0 - u).powi(2));
            }
            a.vy[i] = 0.0;
            a.vz[i] = 0.0;
        }
        if tick < enter {
            a.vx[i] = (x - a.x[i]) * HZ as f32;
            a.vy[i] = (y - a.y[i]) * HZ as f32;
            a.vz[i] = (z - a.z[i]) * HZ as f32;
        }
        if system != a.system[i] {
            w.crossings[side * 4 + a.system[i].min(3) as usize] -= 1;
            w.crossings[side * 4 + system.min(3) as usize] += 1;
            a.system[i] = system;
        }
        a.x[i] = x;
        a.y[i] = y;
        a.z[i] = z;
    }
    w.crossings.as_ptr()
}
