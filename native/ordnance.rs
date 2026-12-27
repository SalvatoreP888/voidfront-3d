use super::{random, squared, Design, Ships, World, CELLS, DEAD, HZ, LIVE, STRIDE};

// Stable wire IDs, independent of catalog entries' display order.
#[repr(u32)]
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Weapon {
    Gun,
    Rail,
    Missile,
    Beam,
    Ion,
    Plasma,
    Lens,
    Acid,
    Arc,
    Flak,
}
impl From<u32> for Weapon {
    fn from(k: u32) -> Weapon {
        use Weapon::*;
        [Gun, Rail, Missile, Beam, Ion, Plasma, Lens, Acid, Arc, Flak][k as usize]
    }
}
pub(super) struct Battery {
    pub index: usize,
    pub kind: Weapon,
    pub damage: f32,
    pub delay: f32,
    pub range: f32,
    pub speed: f32,
}

// Snapshot format. Only primitives, no references or enum discriminants.
// Aim point, subsystem priority and yield are frozen at launch.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Shot {
    i: u32,
    j: u32,
    k: u32,
    focus: u32,
    t: i32,
    at: i32,
    x: f32,
    y: f32,
    z: f32,
    tx: f32,
    ty: f32,
    tz: f32,
    amount: f32,
}
const LANES: usize = 128;
pub(super) struct Combat {
    queue: [Vec<Shot>; LANES],
    firing: Vec<u32>,
    impacts: Vec<u32>,
    visible: Vec<Shot>,
    sample: u32,
    hero: u32,
    selected: u32,
    damage: [f64; 2],
    lost: [u32; 2],
}
impl Combat {
    pub fn new() -> Self {
        Self {
            queue: std::array::from_fn(|_| Vec::new()),
            firing: Vec::new(),
            impacts: Vec::new(),
            visible: Vec::new(),
            sample: 1,
            hero: u32::MAX,
            selected: u32::MAX,
            damage: [0.0; 2],
            lost: [0; 2],
        }
    }
    pub fn reset(&mut self, sample: u32, hero: i32, selected: i32) {
        self.sample = sample;
        self.hero = hero as u32;
        self.selected = selected as u32;
        self.firing.clear();
        self.impacts.clear();
        self.visible.clear();
        self.damage = [0.0; 2];
        self.lost = [0; 2];
    }
    // Deterministic visual LOD. Every projectile still enters the queue.
    #[inline]
    fn show(&self, p: &Shot) -> bool {
        self.sample > 0
            && (self.sample == 1
                || p.i == self.hero
                || p.j == self.hero
                || p.i == self.selected
                || p.j == self.selected
                || (p.i.wrapping_mul(2654435761) ^ (p.t as u32).wrapping_mul(2246822519))
                    % self.sample
                    == 0)
    }
}

impl World {
    #[inline]
    pub(super) fn fire(&mut self, i: usize, j: usize) {
        let a = &mut self.a;
        let d = &self.models[a.kind[i] as usize];
        let r2 = squared(a.x[j] - a.x[i], a.y[j] - a.y[i], a.z[j] - a.z[i]);
        if r2 > d.range * d.range || a.energy[i] < 3.0 {
            return;
        }
        // Each working mount can fire once in this rolling broadside.
        // A lone torpedo tube at long range cannot fire on behalf of the
        // short-range guns, nor can a destroyed turret speed up the others.
        if self.tick >= a.reload[i] {
            a.gun[i] = 0;
        }
        let Some((k, g)) = d
            .guns
            .iter()
            .enumerate()
            .skip(a.gun[i] as usize)
            .find(|(_, g)| {
                r2 <= g.range * g.range && (a.initialized[i] == 0 || a.hp[i * CELLS + g.index] != 0)
            })
        else {
            a.ready[i] = a.reload[i].max(self.tick + STRIDE * 2);
            return;
        };
        let jitter = 0.9 + 0.2 * random(&mut self.seed);
        if a.gun[i] == 0 {
            let interval = (d.cycle * 2.04)
                .max(g.delay * 1.1)
                .max(d.guns.len() as f32 * 0.18 + 1.23);
            a.reload[i] = self.tick + (interval * 60.0 * jitter).round() as i32;
        }
        a.gun[i] = (k + 1) as u8;
        a.ready[i] = if k + 1 == d.guns.len() {
            a.reload[i]
        } else {
            self.tick + STRIDE * (3.9 * jitter).round() as i32
        };
        a.energy[i] -= 3.0;
        a.fireAt[i] = self.tick;
        let dt = if g.speed > 0.0 {
            (r2.sqrt() / g.speed).min(2.8)
        } else {
            0.0
        };
        let delay = 1.max((dt * HZ as f32).round() as i32);
        let p = Shot {
            i: i as u32,
            j: j as u32,
            k: g.kind as u32,
            focus: a.focus[i] as u32,
            x: a.x[i],
            y: a.y[i],
            z: a.z[i],
            tx: a.x[j] + dt * a.vx[j],
            ty: a.y[j] + dt * a.vy[j],
            tz: a.z[j] + dt * a.vz[j],
            t: self.tick,
            at: self.tick + delay * STRIDE,
            // The bombers carry heavier proximity torpedoes for a marked
            // capital. Ordinary missiles retain their normal payload.
            amount: if d.role == 1
                && matches!(g.kind, Weapon::Missile)
                && a.r[j] >= 110.0
                && (a.order[i] == 3 || self.goals[a.group[i] as usize].strike == j as f32)
            {
                g.damage * if a.r[j] > 245.0 { 10.0 } else { 6.0 }
            } else {
                g.damage
            },
        };
        let c = &mut self.combat;
        c.firing.push(p.i);
        c.queue[(p.at / STRIDE) as usize % LANES].push(p);
        if c.show(&p) {
            c.visible.push(p);
        }
    }
    fn impact(&mut self, p: Shot) {
        let a = &mut self.a;
        let (i, j) = (p.i as usize, p.j as usize);
        if a.phase[j] != LIVE {
            return;
        }
        let weapon = Weapon::from(p.k);
        use Weapon::*;
        if !matches!(weapon, Missile | Lens | Beam | Arc) {
            let miss = squared(p.tx - a.x[j], p.ty - a.y[j], p.tz - a.z[j]);
            let fighter = a.flight[j] != 0;
            let reach = a.r[j]
                + if fighter && weapon != Flak {
                    21.0
                } else {
                    55.0
                };
            if miss > reach * reach && random(&mut self.seed) < if fighter { 0.83 } else { 0.65 } {
                return;
            }
        }
        let d = &self.models[a.kind[j] as usize];
        let shielded = a.shield[j] > 0.0;
        let factor = if weapon == Ion { 3.0 } else { 1.0 };
        let absorbed = a.shield[j].min(p.amount * factor);
        a.shield[j] -= absorbed;
        a.hitAt[j] = self.tick;
        a.struckBy[j] = p.i as i32;
        let damage = (p.amount - absorbed / factor)
            * match weapon {
                Plasma => 1.32,
                Acid => 1.42,
                _ => 1.0,
            };
        let dealt = absorbed + a.hull[j].min(damage);
        a.damage[i] += dealt;
        self.combat.damage[a.side[i] as usize] += dealt as f64;
        if damage > 0.0 {
            let base = j * CELLS;
            if a.initialized[j] == 0 {
                a.hp[base..base + CELLS].copy_from_slice(&d.parts);
                a.initialized[j] = 1;
            }
            let mut units = (damage * 2.0).ceil() as u32;
            if p.focus != 0 {
                strike(a, j, d, &d.priority[p.focus as usize], &mut units);
            }
            if units > 0 {
                strike(a, j, d, &d.priority[0], &mut units);
            }
            if a.hull[j] <= 0.0 || a.hp[base + 67] == 0 {
                a.hull[j] = 0.0;
                a.phase[j] = DEAD;
                a.kills[i] = a.kills[i].saturating_add(1);
                self.combat.lost[a.side[j] as usize] += 1;
            }
        }
        let blast = a.phase[j] == DEAD;
        if self.combat.sample > 0 && (blast || self.combat.show(&p)) {
            let event = if blast { 2 } else { shielded as u32 };
            self.combat.impacts.push((p.j << 2) | event);
        }
        if weapon == Arc {
            let next = self.grid.choose(a, &self.goals, i, self.tick);
            if next >= 0 && next as usize != j {
                let k = next as usize;
                if squared(a.x[k] - a.x[j], a.y[k] - a.y[j], a.z[k] - a.z[j]) < 420.0 * 420.0 {
                    self.impact(Shot {
                        j: k as u32,
                        k: Beam as u32,
                        amount: p.amount * 0.55,
                        ..p
                    });
                }
            }
        }
    }
    pub(super) fn resolve(&mut self) {
        let lane = (self.tick / STRIDE) as usize % LANES;
        let mut list = std::mem::take(&mut self.combat.queue[lane]);
        for p in list.drain(..) {
            self.impact(p);
        }
        self.combat.queue[lane] = list;
    }
}

fn strike(a: &mut Ships, j: usize, d: &Design, panels: &[usize], units: &mut u32) {
    let base = j * CELLS;
    let hp = &mut a.hp[base..base + CELLS];
    for &idx in panels {
        if hp[idx] == 0 {
            continue;
        }
        let hit = (*units).min(hp[idx] as u32);
        hp[idx] -= hit as u8;
        *units -= hit;
        a.hull[j] -= hit as f32 * 0.5;
        if hp[idx] == 0 {
            if d.drives[idx] {
                let engines = &d.priority[2];
                let intact = engines.iter().filter(|&&k| hp[k] != 0).count();
                a.speed[j] = d.thrust * intact as f32 / engines.len() as f32;
            }
            if idx == 67 {
                a.hull[j] = 0.0;
            }
        }
        if *units == 0 {
            break;
        }
    }
}

#[no_mangle]
pub extern "C" fn damage(w: &World, s: usize) -> f64 {
    w.combat.damage[s]
}
#[no_mangle]
pub extern "C" fn losses(w: &World, s: usize) -> u32 {
    w.combat.lost[s]
}
#[no_mangle]
pub extern "C" fn shot_bytes() -> usize {
    std::mem::size_of::<Shot>()
}
// Lists 0..127 are the flight queue. The last three are read-only events.
#[no_mangle]
pub extern "C" fn entries(w: &World, id: usize) -> usize {
    let c = &w.combat;
    match id {
        128 => c.visible.len(),
        129 => c.firing.len(),
        130 => c.impacts.len(),
        _ => c.queue[id].len(),
    }
}
#[no_mangle]
pub extern "C" fn data(w: &World, id: usize) -> *const u32 {
    let c = &w.combat;
    match id {
        128 => c.visible.as_ptr().cast(),
        129 => c.firing.as_ptr(),
        130 => c.impacts.as_ptr(),
        _ => c.queue[id].as_ptr().cast(),
    }
}
#[no_mangle]
pub extern "C" fn resize(w: &mut World, id: usize, n: usize) -> *mut u32 {
    let list = &mut w.combat.queue[id];
    list.resize(n, Shot::default());
    list.as_mut_ptr().cast()
}
