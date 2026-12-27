use super::{advance, squared, Ships, LIVE};

// The combat grid is sparse, particularly in deep space. Reserve addresses
// for the whole volume but only touch lists that contained ships last scan.
// Cell size exceeds the longest battery range. Each coordinate has a guard
// band so all 27 neighboring cells are valid, even for boundary move orders.
const W: i32 = 184;
const H: i32 = 140;
const D: i32 = 36;
const CELL: f32 = 2048.0;
const VOLUME: usize = (W * H * D) as usize;
const FINE: usize = 1 << 18;
const NEIGHBORS: [i32; 27] = neighbors();
const fn neighbors() -> [i32; 27] {
    let mut out = [0; 27];
    let mut p = 1;
    let mut weight = 1;
    while weight <= 3 {
        let mut k = 0i32;
        while k < 27 {
            let x = k % 3 - 1;
            let y = k / 3 % 3 - 1;
            let z = k / 9 - 1;
            if x * x + y * y + z * z == weight {
                out[p] = 2 * (x + W * (y + H * z));
                p += 1;
            }
            k += 1;
        }
        weight += 1;
    }
    out
}
#[inline(always)]
fn coord(x: f32, count: i32) -> i32 {
    ((x / CELL).floor() as i32 + count / 2).clamp(1, count - 2)
}
#[derive(Clone, Copy, Default)]
struct Bin {
    end: usize,
    count: usize,
    enemies: u32,
}
pub(super) struct Grid {
    pub boxes: Vec<u32>,
    lookup: Vec<u32>,
    bins: Vec<Bin>,
    used: Vec<usize>,
    sorted: Vec<usize>,
    near: Vec<i32>,
    next: Vec<i32>,
}
impl Grid {
    pub fn new(capacity: usize) -> Self {
        Self {
            boxes: vec![0; capacity],
            lookup: vec![0; VOLUME * 2],
            bins: vec![Bin::default(); capacity + 1],
            used: Vec::with_capacity(capacity),
            sorted: vec![0; capacity],
            near: vec![-1; FINE],
            next: vec![0; capacity],
        }
    }
    pub fn scan(&mut self, a: &Ships, n: usize) {
        for i in 0..n {
            self.boxes[i] = if a.phase[i] != LIVE {
                0
            } else {
                let idx = coord(a.x[i], W) + W * (coord(a.y[i], H) + H * coord(a.z[i], D));
                idx as u32 * 2 + a.side[i] as u32
            };
        }
        self.index(n)
    }
    // A save needs only the last membership column, even between scans.
    pub fn index(&mut self, n: usize) {
        for key in self.used.drain(..) {
            self.lookup[key] = 0;
        }
        for &key in &self.boxes[..n] {
            if key == 0 {
                continue;
            }
            let k = key as usize;
            let mut bin = self.lookup[k] as usize;
            if bin == 0 {
                self.used.push(k);
                bin = self.used.len();
                self.lookup[k] = bin as u32;
                self.bins[bin].count = 0;
            }
            self.bins[bin].count += 1;
        }
        let mut begin = 0;
        // A whole formation reuses the same neighborhood. Empty space
        // costs one mask test per scan, not 27 random memory reads per ship.
        for (i, &key) in self.used.iter().enumerate() {
            let mut mask = 0;
            let opposite = (key ^ 1) as i32;
            for (bit, offset) in NEIGHBORS.iter().enumerate() {
                if self.lookup[(opposite + offset) as usize] != 0 {
                    mask |= 1 << bit;
                }
            }
            let bin = &mut self.bins[i + 1];
            bin.enemies = mask;
            bin.end = begin;
            begin += bin.count;
        }
        for (i, &key) in self.boxes[..n].iter().enumerate() {
            if key == 0 {
                continue;
            }
            let bin = &mut self.bins[self.lookup[key as usize] as usize];
            self.sorted[bin.end] = i;
            bin.end += 1;
        }
    }
    #[inline]
    pub fn choose(&self, a: &Ships, i: usize, tick: i32) -> i32 {
        let cell = self.boxes[i];
        if cell == 0 {
            return -1;
        }
        let mut mask = self.bins[self.lookup[cell as usize] as usize].enemies;
        if mask == 0 {
            return -1;
        }
        let enemy = (cell ^ 1) as i32;
        let (x, y, z) = (a.x[i], a.y[i], a.z[i]);
        let mut nearest = 2310.0 * 2310.0;
        let mut id = -1;
        let mut salt = ((i + 1) as u32)
            .wrapping_mul(2654435761)
            .wrapping_add(tick as u32 * 17);
        while mask != 0 {
            let offset = NEIGHBORS[mask.trailing_zeros() as usize];
            mask &= mask - 1;
            let key = self.lookup[(enemy + offset) as usize] as usize;
            let bin = self.bins[key];
            let base = bin.end - bin.count;
            // Deterministic bounded sampling, also for a 125,000 ship pile-up.
            for h in 0..bin.count.min(4) {
                let index = if bin.count <= 4 {
                    h
                } else {
                    advance(&mut salt) as usize % bin.count
                };
                let j = self.sorted[base + index];
                if a.phase[j] != LIVE {
                    continue;
                }
                let d = squared(a.x[j] - x, a.y[j] - y, a.z[j] - z);
                if d < nearest {
                    nearest = d;
                    id = j as i32;
                }
            }
            if nearest < 500.0 * 500.0 {
                break;
            }
        }
        id
    }
    // A second, much finer broad phase steers around predicted collisions.
    // Shift its boundaries between scans and bound the cost in carrier swarms.
    pub fn separate(&mut self, a: &mut Ships, n: usize, step: i32) {
        self.near.fill(-1);
        let ox = ((step * 67) & 511) as f32;
        let oy = ((step * 113) & 511) as f32;
        let oz = ((step * 47) & 511) as f32;
        for i in 0..n {
            if a.phase[i] != LIVE {
                continue;
            }
            let x = a.x[i] + a.vx[i] * 0.42;
            let y = a.y[i] + a.vy[i] * 0.42;
            let z = a.z[i] + a.vz[i] * 0.42;
            let cell = |u: f32| (u / 512.0).floor() as i32 as usize & 63;
            let k = cell(x + ox) | (cell(y + oy) << 6) | (cell(z + oz) << 12);
            let mut j = self.near[k];
            self.next[i] = j;
            self.near[k] = i as i32;
            for _ in 0..10 {
                if j < 0 {
                    break;
                }
                let b = j as usize;
                j = self.next[b];
                let mut dx = x - a.x[b] - a.vx[b] * 0.42;
                let mut dy = y - a.y[b] - a.vy[b] * 0.42;
                let mut dz = z - a.z[b] - a.vz[b] * 0.42;
                let d2 = squared(dx, dy, dz);
                let r = a.r[i] + a.r[b];
                let clearance = 148.0 + r * 1.45;
                if d2 > clearance * clearance {
                    continue;
                }
                let mut d = d2.sqrt();
                if d < 0.01 {
                    // Deterministic escape even for an exact overlap.
                    dx = 0.0;
                    dy = if (i ^ b) & 1 == 0 { 1.0 } else { -1.0 };
                    dz = 0.0;
                    d = 1.0;
                }
                let impulse = ((clearance - d) * 0.76).min(97.0) / d;
                let share = impulse * a.r[b] / r;
                let other = impulse - share;
                a.vx[i] += dx * share;
                a.vy[i] += dy * share;
                a.vz[i] += dz * share;
                a.vx[b] -= dx * other;
                a.vy[b] -= dy * other;
                a.vz[b] -= dz * other;
            }
        }
    }
}
