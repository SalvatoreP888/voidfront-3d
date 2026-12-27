use super::{squared, Ships, World, HZ, LIVE};

// A periodic, smooth, signed wave for patrol orbits. One inexpensive
// evaluation per leader, independent of framerate and the observer.
#[inline(always)]
fn arc(t: i32, period: i32) -> f32 {
    let u = (t % period) as f32 * (4.0 / period as f32) - 2.0;
    u * (2.0 - u.abs())
}

#[inline(always)]
fn passage(d: f32, drive: f32, limit: f32) -> (f32, f32) {
    // Long orders use a single convoy throttle. Braking begins before a
    // local engagement, regardless of the order or the distance travelled.
    let speed = limit.min((d - 1500.0) * 0.042 + 116.0);
    (speed * drive, if d > 6000.0 { 0.012 } else { 0.048 })
}

#[inline(always)]
fn accelerate(a: &mut Ships, i: usize, aim: [f32; 3], flow: [f32; 3], thrust: f32, response: f32) {
    a.vx[i] += (thrust * aim[0] + flow[0] - a.vx[i]) * response;
    a.vy[i] += (thrust * aim[1] + flow[1] - a.vy[i]) * response;
    a.vz[i] += (thrust * aim[2] + flow[2] - a.vz[i]) * response;
}

#[inline(always)]
fn travel(a: &mut Ships, i: usize, [mx, my, mz]: [f32; 3], limit: f32) {
    // Collision avoidance, line drift and manual orders may change the
    // heading. They cannot stack to exceed the ship's normal-space limit.
    let v2 = squared(a.vx[i], a.vy[i], a.vz[i]);
    if v2 > limit * limit {
        let scale = limit / v2.sqrt();
        a.vx[i] *= scale;
        a.vy[i] *= scale;
        a.vz[i] *= scale;
    }
    a.x[i] = (a.x[i] + a.vx[i] * (1.0 / HZ as f32)).clamp(-mx, mx);
    a.y[i] = (a.y[i] + a.vy[i] * (1.0 / HZ as f32)).clamp(-my, my);
    a.z[i] = (a.z[i] + a.vz[i] * (1.0 / HZ as f32)).clamp(-mz, mz);
}

impl World {
    // Long stretches of unopposed travel account for most of the opening.
    // Only take this path if no order, leader, or sensor can yield a target.
    // Resolve the same acceleration and bounds in actor order on every step.
    #[inline(always)]
    pub(super) fn crossing(&mut self, i: usize, scan: bool, coast: bool) -> bool {
        let a = &mut self.a;
        if a.target[i] >= 0
            || a.order[i] != 0
            || a.hangar[i] != 0
            || (scan && self.grid.contested(i))
            || (a.flight[i] != 0 && a.target[a.lead[i] as usize] >= 0)
        {
            return false;
        }
        let g = self.goals[a.group[i] as usize];
        let dx = g.x + a.slotX[i] - a.x[i];
        let dy = g.y + a.slotY[i] - a.y[i];
        let dz = g.z + a.slotZ[i] - a.z[i];
        let dist2 = squared(dx, dy, dz);
        if dist2 < 3800.0 * 3800.0 || a.speed[i] <= 0.0 {
            return false;
        }
        let d = dist2.sqrt();
        let drive = a.speed[i] / self.models[a.kind[i] as usize].thrust;
        // Clear the ring along its normal before turning onto the assigned
        // bearing. The first 22 seconds unfold gate lanes into sailing ranks.
        // This is steering, not placement, and applies only to gate arrivals.
        if a.leave[i] > 0 && self.tick - a.enter[i] < 60 * 23 {
            let sign = 1. - 2. * a.side[i] as f32;
            let rank = sign * a.slotX[i] / 20.;
            let speed = (148. + rank).clamp(84., self.cruise);
            accelerate(
                a,
                i,
                [sign * speed, 0., -a.rallyX[i] / 20.],
                [0.; 3],
                drive,
                0.024,
            );
            travel(a, i, self.bounds, self.cruise);
            return true;
        }
        // Cruise escorts steer back into their own V after a close pass.
        // Match the leader's velocity plus a small position correction.
        // Reserve a little engine headroom so stragglers can catch up.
        let lead = a.lead[i] as usize;
        if a.flight[i] != 0
            && lead != i
            && a.order[lead] == 0
            && a.phase[lead] == LIVE
            && a.speed[lead] > 0.
            && a.group[i] == a.group[lead]
        {
            let past = if lead < i { 1. / HZ as f32 } else { 0. };
            let ex = a.x[lead] - a.x[i] - past * a.vx[lead] + a.slotX[i] - a.slotX[lead];
            let ey = a.y[lead] - a.y[i] - past * a.vy[lead] + a.slotY[i] - a.slotY[lead];
            let ez = a.z[lead] - a.z[i] - past * a.vz[lead] + a.slotZ[i] - a.slotZ[lead];
            if squared(ex, ey, ez) < 1500. * 1500. {
                let flow = [a.vx[lead] * drive, a.vy[lead] * drive, a.vz[lead] * drive];
                accelerate(
                    a,
                    i,
                    [ex, ey, ez],
                    flow,
                    0.34 * drive,
                    if coast { 0.57 } else { 0.081 },
                );
                travel(a, i, self.bounds, self.cruise);
                return true;
            }
        }
        let (speed, response) = passage(d, drive, self.cruise * g.cruise);
        // An unopposed helm update covers ten 50 ms acceleration responses.
        let response = if coast {
            1. - (1. - response).powi(10)
        } else {
            response
        };

        let thrust = 1.3_f32.min(speed / d);
        accelerate(a, i, [dx, dy, dz], [0.0; 3], thrust, response);
        travel(a, i, self.bounds, self.cruise);
        true
    }
    // Warships integrate first. Their launches are appended to the same
    // physics pass. Run two staggered files along the ship's own axes,
    // then let each pilot take over with its actual ejection velocity.
    fn catapult(&mut self, i: usize) -> bool {
        let a = &mut self.a;
        let parent = (a.hangar[i] - 1) as usize;
        let file = a.file[i] as f32;
        let t = (self.tick - a.enter[i]) as f32 / 60.0;
        let run = 1.68;
        let u = (t - file * 0.074).max(0.0) / run;
        if t > 0. && (a.phase[parent] != LIVE || a.order[i] != 0 || u > 1.0) {
            a.hangar[i] = 0;
            return false;
        }
        let r = a.r[parent];
        let (ux, uy, uz) = (a.startX[i], a.startY[i], a.startZ[i]);
        let horizon = (ux * ux + uy * uy).sqrt();
        let (bx, by) = if horizon > 0.001 {
            (-uy / horizon, ux / horizon)
        } else {
            (0., 1.)
        };
        let (nx, ny, nz) = (-by * uz, bx * uz, horizon);
        let x0 = a.rallyX[i];
        let bank = a.rallyY[i];
        let h = a.rallyZ[i];
        let lift = if h >= 0. { 0.234 } else { -0.234 };
        let length = 1.29 - x0;
        let x = r * (x0 + length * u * u);
        let y = r * bank * (1. + 0.26 * u * u * u);
        let z = r * (h + lift * u * u * u);
        let vx = r * 2. * length * u / run;
        let vy = r * bank * 0.78 * u * u / run;
        let vz = r * lift * 3. * u * u / run;
        let [mx, my, mz] = self.bounds;
        a.x[i] = (a.x[parent] + ux * x + bx * y + nx * z).clamp(-mx, mx);
        a.y[i] = (a.y[parent] + uy * x + by * y + ny * z).clamp(-my, my);
        a.z[i] = (a.z[parent] + uz * x + nz * z).clamp(-mz, mz);
        a.vx[i] = a.vx[parent] + ux * vx + bx * vy + nx * vz;
        a.vy[i] = a.vy[parent] + uy * vx + by * vy + ny * vz;
        a.vz[i] = a.vz[parent] + uz * vx + nz * vz;
        true
    }

    #[inline]
    pub(super) fn fly(&mut self, i: usize, scan: bool) {
        if self.a.hangar[i] != 0 && self.catapult(i) {
            return;
        }
        let a = &mut self.a;
        let d = &self.models[a.kind[i] as usize];
        let stance = self.stance[a.side[i] as usize] as usize;
        let g = self.goals[a.group[i] as usize];
        let (x, y, z) = (a.x[i], a.y[i], a.z[i]);
        let mut target = a.target[i];
        if target >= 0 && a.phase[target as usize] != LIVE {
            if a.order[i] == 3 {
                a.order[i] = 0;
                a.focus[i] = 0;
            }
            target = -1;
        }
        let order = a.order[i];
        let mut range2 = if target >= 0 {
            let j = target as usize;
            squared(a.x[j] - x, a.y[j] - y, a.z[j] - z)
        } else {
            f32::INFINITY
        };
        let fighter = d.role == 0;
        let lead = a.lead[i] as usize;
        let wingman = fighter
            && order == 0
            && a.flight[i] != 0
            && lead != i
            && a.phase[lead] == LIVE
            && a.order[lead] == 0
            && a.speed[lead] > 0.0;
        // A flight shares a firing solution, but the outer pair still
        // covers crossing targets. No lock survives a kill or a manual order.
        let contact = if wingman { a.target[lead] } else { -1 };
        if contact >= 0 && a.phase[contact as usize] == LIVE && a.file[i] % 3 != 0 {
            let j = contact as usize;
            let d2 = squared(a.x[j] - x, a.y[j] - y, a.z[j] - z);
            if d2 < d.range * d.range || range2 > d2 {
                target = contact;
                range2 = d2;
            }
        }
        // Heavy batteries support the bomber pass from the line. Respect
        // orders, effective range and propulsion damage for each actor.
        let mut on_strike = false;
        if matches!(d.role, 1 | 5 | 7 | 8) && order == 0 && g.strike >= 0.0 && a.speed[i] > 0.0 {
            let j = g.strike as usize;
            if j < a.phase.len() && a.phase[j] == LIVE && a.side[j] != a.side[i] {
                let d2 = squared(a.x[j] - x, a.y[j] - y, a.z[j] - z);
                if d2 < 3750.0 * 3750.0
                    && (d.role == 1 || d2 < (d.range + 440.0) * (d.range + 440.0))
                {
                    target = j as i32;
                    range2 = d2;
                    on_strike = true;
                }
            }
        }
        // Retain a clear firing solution until the next review. This avoids
        // aim flicker and most searches inside settled broadside exchanges.
        if scan
            && !on_strike
            && order != 3
            && (range2 > d.range * d.range * 0.84 || (self.tick / 18 + i as i32) % 4 == 0)
        {
            let next = self.grid.choose(a, &self.goals, i, self.tick);
            if next >= 0 {
                target = next;
                let j = next as usize;
                range2 = squared(a.x[j] - x, a.y[j] - y, a.z[j] - z);
            } else if range2 > 1810.0 * 1810.0 {
                target = -1;
            }
        }
        let mut dx = g.x + a.slotX[i] - x;
        let mut dy = g.y + a.slotY[i] - y;
        let mut dz = g.z + a.slotZ[i] - z;
        let light = d.role <= 2;
        let side = a.side[i] as usize;
        let sign = 1.0 - 2.0 * side as f32;
        let mut drift = 0.0;
        let mut sweep = 0.0;
        let mut lift = 0.0;
        let mut join = false;
        let mut speed = a.speed[i];
        let drive = speed / d.thrust;
        if order == 1 || order == 2 {
            dx = a.dx[i] - x;
            dy = a.dy[i] - y;
            dz = a.dz[i] - z;
        } else if order == 3 && target >= 0 {
            // An explicit attack authorizes leaving the line. Spread the
            // attackers around an arc at firing range, not at the target.
            let j = target as usize;
            let stand = d.battle_range * [0.79, 0.61, 0.88][stance];
            let lateral = a.dy[i] * a.dy[i] + a.dz[i] * a.dz[i];
            // Curve the face of the formation towards the target. Keep
            // outlying files on their own side of the enemy line.
            let back = (stand * stand - lateral).max(stand * stand * 0.24).sqrt();
            dx = a.x[j] - x - sign * (back + a.dx[i]);
            dy = a.y[j] - y + a.dy[i];
            dz = a.z[j] - z + a.dz[i];
        } else if order == 0 && squared(dx, dy, dz) < 3800.0 * 3800.0 && drive > 0.0 {
            drift = g.drift * drive;
            sweep = g.sweep * drive;
            // Follow the moving leader's wake in a local frame. The leader
            // has usually integrated already this step, so remove that step
            // before feeding forward its velocity. This avoids a one-frame
            // positional bias through hard turns and cooperative batches.
            if wingman && squared(a.x[lead] - x, a.y[lead] - y, a.z[lead] - z) < 1400.0 * 1400.0 {
                let (vx, vy, vz) = (a.vx[lead], a.vy[lead], a.vz[lead]);
                let horiz = (vx * vx + vy * vy).sqrt();
                let (ux, uy) = if horiz > 35.0 {
                    (vx / horiz, vy / horiz)
                } else {
                    (sign, 0.0)
                };
                let along = sign * (a.slotX[i] - a.slotX[lead]);
                let beam = sign * (a.slotY[i] - a.slotY[lead]);
                let past = if lead < i { 1.0 / HZ as f32 } else { 0.0 };
                dx = a.x[lead] - x - past * vx + ux * along - uy * beam;
                dy = a.y[lead] - y - past * vy + uy * along + ux * beam;
                dz = a.z[lead] - z - past * vz + a.slotZ[i] - a.slotZ[lead]
                    + along * (vz / horiz.max(80.0)).clamp(-0.65, 0.65);
                drift = vx;
                sweep = vy;
                lift = vz;
                join = true;
            } else if on_strike && d.role == 1 {
                // Split the strike over both shoulders of the target.
                // Retain part of the original berth so tubes do not stack.
                let j = target as usize;
                let hand = if i & 1 == 0 { -1.0 } else { 1.0 };
                let bank = arc(self.tick + (i as i32 % 37) * 51, 1250);
                dx = a.x[j] - x - sign * 1085.0 + a.slotX[i] * 0.36;
                dy = a.y[j] - y + a.slotY[i] * 0.36 + hand * (198.0 + 133.0 * bank);
                dz = a.z[j] - z + a.slotZ[i] * 0.46 + hand * (178.0 - 155.0 * bank);
            } else if fighter && g.anchored == 0.0 {
                // Stagger strikes by section, fly through the intercept,
                // peel off in a bank and come around above or below the line.
                // Limit pursuit relative to the home post, even if a target
                // breaks away on its cruise drive.
                let id = a.flight[i];
                let period = 552 + (id * 17 % 151);
                let phase = self.tick + (id * 257 % period);
                let pass = arc(phase, period);
                let bank = arc(phase + period / 4, period);
                let hand = if id & 2 == 0 { -1.0 } else { 1.0 };
                let hurt = a.hull[i] < d.hull * [0.28, 0.09, 0.44][stance];
                let dive = if hurt {
                    0.0
                } else {
                    (0.67 + 0.75 * pass).clamp(0.0, 1.0)
                };
                if target >= 0 && range2 < 1710.0 * 1710.0 {
                    let j = target as usize;
                    let tx = a.x[j] + a.vx[j] * 0.29 - x - dx;
                    let ty = a.y[j] + a.vy[j] * 0.29 - y - dy;
                    let tz = a.z[j] + a.vz[j] * 0.29 - z - dz;
                    let bias = dive * (810.0 / squared(tx, ty, tz).max(1.0).sqrt()).min(0.86);
                    dx += tx * bias;
                    dy += ty * bias;
                    dz += tz * bias;
                }
                dx += sign * (pass * 413.0 + if hurt { -383.0 } else { 89.0 });
                dy += hand * bank * 218.0;
                dz += hand * (arc(phase + period / 8, period) * 144.0 + 37.0);
            } else if g.anchored == 0.0 {
                // Keep the gun line on its own deck even as targets cross.
                let hurt = a.hull[i] < d.hull * [0.26, 0.09, 0.42][stance];
                if hurt {
                    dx -= sign * 424.0;
                } else if target >= 0 && (on_strike || range2 < 2310.0 * 2310.0) {
                    let ratio = 0.79;
                    let goal = d.battle_range * ratio * [1.0, 0.81, 1.12][stance];
                    let goal = if on_strike { goal * 0.83 } else { goal };
                    let error = range2.sqrt() - goal;
                    let trim = if error > 0.0 {
                        // Approach on the current bearing. Don't chase into
                        // the rear of our own formation when a scout slips by.
                        if (a.x[target as usize] - x) * sign > 0.0 {
                            if on_strike {
                                ((error - 60.0).max(0.0) * 0.88).min(544.0)
                            } else {
                                ((error - 65.0).max(0.0) * 0.62).min(352.0)
                            }
                        } else {
                            0.0
                        }
                    } else {
                        ((error + 36.0).min(0.0) * 0.55).max(-192.0)
                    };
                    dx += sign * trim;
                }
            }
        }
        a.target[i] = target;
        let dist = squared(dx, dy, dz).sqrt().max(0.001);
        // The same throttle cap applies between fronts and on the first
        // crossing. A local fighter pass can use its own maneuvering speed.
        let cruising = dist > 1750.0 && order != 1 && speed > 0.0 && !join && !on_strike;
        let response;
        let gain: f32;
        if join {
            speed *= 0.82;
            gain = 4.25;
            response = 0.28;
        } else if cruising {
            (speed, response) = passage(dist, drive, self.cruise * g.cruise);
            gain = 1.3;
        } else if order == 1 || order == 2 {
            response = 0.16;
            gain = 1.18;
        } else {
            speed *= if fighter { 0.78 } else { 0.67 };
            gain = if fighter { 1.54 } else { 0.53 };
            response = if fighter {
                0.147
            } else if light {
                0.076
            } else {
                0.055
            };
        }
        let thrust = gain.min(speed / dist);
        accelerate(a, i, [dx, dy, dz], [drift, sweep, lift], thrust, response);
        if join {
            // Match the lead ship's speed while reserving some thrust to
            // close position errors. Damaged escorts can fall behind.
            let limit = (a.speed[i] * 1.16).max(squared(drift, sweep, lift).sqrt() * 1.07 * drive);
            let v2 = squared(a.vx[i], a.vy[i], a.vz[i]);
            if v2 > limit * limit {
                let scale = limit / v2.sqrt();
                a.vx[i] *= scale;
                a.vy[i] *= scale;
                a.vz[i] *= scale;
            }
        }
        let limit = if fighter && !cruising && dist < 3800. {
            self.cruise.max(a.speed[i] * 1.16)
        } else {
            self.cruise
        };
        travel(a, i, self.bounds, limit);
        if target >= 0 && a.ready[i] <= self.tick {
            self.fire(i, target as usize);
        }
    }
}

// A half-second helm interval is safe only in open, peaceful water. Check
// actual positions rather than assuming a fixed time to contact. The gap
// exceeds every battery's reach plus both sides' maximum closing distance.
// Orders, damage and an interleaved fleet all restore the tactical pass.
#[no_mangle]
pub extern "C" fn open_space(w: &World, n: usize) -> bool {
    let a = &w.a;
    let mut west = -f32::INFINITY;
    let mut east = f32::INFINITY;
    for i in 0..n {
        if a.phase[i] != LIVE || a.order[i] != 0 || a.target[i] >= 0 || a.initialized[i] != 0 {
            return false;
        }
        if a.side[i] == 0 {
            west = west.max(a.x[i]);
        } else {
            east = east.min(a.x[i]);
        }
    }
    east - west > 16000.
}

#[no_mangle]
pub extern "C" fn sail(w: &mut World, n: usize, tick: i32, s0: u32, s1: u32, steer: bool) {
    w.tick = tick;
    w.stance = [s0, s1];
    if steer {
        for i in 0..n {
            let cruising = w.crossing(i, false, true);
            w.a.coast[i] = cruising as u8;
            if !cruising {
                w.fly(i, false);
            }
        }
        return;
    }
    // Advance all positions at the usual 20 Hz even during a time lapse.
    // Pilots on station and catapult launches stay on full-rate steering.
    for i in 0..n {
        if w.a.coast[i] == 0 {
            w.fly(i, false);
        } else {
            let a = &mut w.a;
            a.x[i] = (a.x[i] + a.vx[i] * (1. / HZ as f32)).clamp(-w.bounds[0], w.bounds[0]);
            a.y[i] = (a.y[i] + a.vy[i] * (1. / HZ as f32)).clamp(-w.bounds[1], w.bounds[1]);
            a.z[i] = (a.z[i] + a.vz[i] * (1. / HZ as f32)).clamp(-w.bounds[2], w.bounds[2]);
        }
    }
}
