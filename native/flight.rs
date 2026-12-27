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
        // aim flicker and most searches inside settled close-range fights.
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
        let leash = squared(dx, dy, dz);
        let mut speed = a.speed[i];
        let mut stop = 0.0;
        let mut strafe = 0.0;
        let mut drift = 0.0;
        let mut local = false;
        if order == 1 || order == 2 {
            dx = a.dx[i] - x;
            dy = a.dy[i] - y;
            dz = a.dz[i] - z;
        } else {
            if order == 0 && leash < 5100.0 * 5100.0 && speed > 0.0 {
                drift = g.drift;
            }
            let bound = [1940.0, 2570.0, 1440.0][stance];
            if target >= 0 && (order == 3 || (g.anchored == 0.0 && leash < bound * bound)) {
                if order == 3 || range2 < 2260.0 * 2260.0 {
                    let j = target as usize;
                    dx = a.x[j] - x;
                    dy = a.y[j] - y;
                    dz = a.z[j] - z;
                    local = range2 < 2100.0 * 2100.0;
                    stop =
                        d.range * (if d.fighter { 0.31 } else { 0.71 }) * [1.0, 0.76, 1.21][stance];
                    if a.hull[i] < d.hull * [0.22, 0.08, 0.4][stance] {
                        stop *= 1.65;
                    }
                    strafe = (if i % 2 == 0 { 1.0 } else { -1.0 })
                        * (if d.fighter { 0.92 } else { 0.17 });
                } else {
                    target = -1;
                }
            }
        }
        a.target[i] = target;
        let dist = squared(dx, dy, dz).sqrt() + 0.001;
        let mut response = if d.fighter { 0.16 } else { 0.079 };
        if !local && speed > 0.0 && dist > 1350.0 && order != 1 {
            let formation = if a.escort[i] > 0 {
                a.wing[i] as usize
            } else {
                i
            };
            let cruise = self.cruise * (1.0 + (formation % 19) as f32 * 0.0058);
            // Start braking outside the engagement envelope. A wrecked drive
            // also reduces the ship's top speed during long redeployments.
            let brake = (dist - 1350.0) * 2.15 + 260.0;
            speed = speed.max(cruise.min(brake) * (speed / d.thrust));
            response = 0.32;
        }
        let thrust = ((dist - stop) * 1.4).clamp(-speed, speed) / dist;
        let pull = strafe * (stop * 2.0 / dist).min(1.0) * speed / dist;
        let lift = (i as i32 % 5 - 2) as f32 * 0.36 * pull;
        a.vx[i] += (thrust * dx - pull * dy - lift * dz + drift - a.vx[i]) * response;
        a.vy[i] += (thrust * dy + pull * dx - a.vy[i]) * response;
        a.vz[i] += (thrust * dz + lift * dx - a.vz[i]) * response;
        let [mx, my, mz] = self.bounds;
        a.x[i] = (x + a.vx[i] * (1.0 / HZ as f32)).clamp(-mx, mx);
        a.y[i] = (y + a.vy[i] * (1.0 / HZ as f32)).clamp(-my, my);
        a.z[i] = (z + a.vz[i] * (1.0 / HZ as f32)).clamp(-mz, mz);
        if target >= 0 && a.ready[i] <= self.tick {
            self.fire(i, target as usize);
        }
    }
}
