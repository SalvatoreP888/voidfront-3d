use super::{squared, World, HZ, LIVE};

impl World {
    #[inline]
    pub(super) fn fly(&mut self, i: usize, scan: bool) {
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
        // Retain a clear firing solution until the next review. This avoids
        // aim flicker and most searches inside settled broadside exchanges.
        if scan
            && order != 3
            && (range2 > d.range * d.range * 0.84 || (self.tick / 18 + i as i32) % 4 == 0)
        {
            let next = self.grid.choose(a, i, self.tick);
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
        let fighter = d.role == 0;
        let light = d.role <= 2;
        let side = a.side[i] as usize;
        let sign = 1.0 - 2.0 * side as f32;
        let mut drift = 0.0;
        let mut sweep = 0.0;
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
            if g.anchored == 0.0 {
                // Keep the lateral file and deck. Only trim range along the
                // axis of advance, so one enemy cannot tow a wing into a ball.
                let hurt = a.hull[i] < d.hull * [0.26, 0.09, 0.42][stance];
                if fighter {
                    dx += sign * (52.0 + g.screen * 114.0);
                    dz += g.screen * 44.0;
                }
                if hurt {
                    dx -= sign * if fighter { 570.0 } else { 424.0 };
                } else if target >= 0 && range2 < 2310.0 * 2310.0 {
                    let ratio = if fighter { 0.68 } else { 0.79 };
                    let goal = d.battle_range * ratio * [1.0, 0.81, 1.12][stance];
                    let error = range2.sqrt() - goal;
                    let trim = if error > 0.0 {
                        // Approach on the current bearing. Don't chase into
                        // the rear of our own formation when a scout slips by.
                        if (a.x[target as usize] - x) * sign > 0.0 {
                            ((error - 65.0).max(0.0) * 0.62).min(if fighter {
                                184.0
                            } else {
                                320.0
                            })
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
        // Cruise remains fast between theaters. Brake before taking station,
        // then answer the helm gradually, especially on heavy hulls.
        let cruising = dist > 690.0 && order != 1 && speed > 0.0;
        let response;
        let gain: f32;
        if cruising {
            let formation = a.wing[i] as usize;
            let cruise = self.cruise * (1.0 + (formation % 19) as f32 * 0.0058);
            let brake = (dist - 570.0) * 1.85 + 170.0;
            speed = speed.max(cruise.min(brake) * drive);
            response = 0.3;
            gain = 1.9;
        } else if order == 1 || order == 2 {
            response = 0.16;
            gain = 1.18;
        } else {
            speed *= if fighter { 0.57 } else { 0.67 };
            gain = if fighter { 0.88 } else { 0.53 };
            response = if fighter {
                0.109
            } else if light {
                0.076
            } else {
                0.055
            };
        }
        let thrust = gain.min(speed / dist);
        a.vx[i] += (thrust * dx + drift - a.vx[i]) * response;
        a.vy[i] += (thrust * dy + sweep - a.vy[i]) * response;
        a.vz[i] += (thrust * dz - a.vz[i]) * response;
        let [mx, my, mz] = self.bounds;
        a.x[i] = (x + a.vx[i] * (1.0 / HZ as f32)).clamp(-mx, mx);
        a.y[i] = (y + a.vy[i] * (1.0 / HZ as f32)).clamp(-my, my);
        a.z[i] = (z + a.vz[i] * (1.0 / HZ as f32)).clamp(-mz, mz);
        if target >= 0 && a.ready[i] <= self.tick {
            self.fire(i, target as usize);
        }
    }
}
