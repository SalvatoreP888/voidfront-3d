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
) -> *const i32 {
    w.crossings.fill(0);
    let a = &mut w.a;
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
                + (sign * (home - 3200.0) - a.startX[i]) * v
                + sign * 3200.0 * spool.powi(4);
            y = a.startY[i] + (a.rallyY[i] - a.startY[i]) * v;
            z = a.startZ[i] + (a.rallyZ[i] - a.startZ[i]) * v;
        } else if tick < enter {
            a.phase[i] = WARP;
            system = 3 + side as u8;
            x = sign * (home + 76000.0 * (tick - leave) as f32 / (enter - leave) as f32);
            y = a.rallyY[i];
            z = a.rallyZ[i];
        } else {
            // Every interstellar crossing ends at this faction's gate.
            // Ownership, destination and launch wave never move the exit.
            system = 1;
            // At the first published Centauri tick the bow is exactly in
            // the gate plane. Leave the aperture at idle thrust. Never
            // carry the lane velocity onto the far side of the gate.
            let age = (tick - enter) / (60 / HZ);
            let exit_speed = 42.0;
            x = sign * (-gate + exit_speed * age.min(17) as f32 / HZ as f32);
            a.vx[i] = sign * exit_speed;
            y = a.rallyY[i];
            z = a.rallyZ[i];
            if age >= 18 {
                if a.order[i] == 4 {
                    a.dx[i] = x;
                    a.dy[i] = y;
                    a.dz[i] = z;
                    a.order[i] = 1;
                }
                a.phase[i] = LIVE;
            } else {
                a.phase[i] = DROP;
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
