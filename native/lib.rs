//! Numerical kernel for the Centauri war. One linear memory per battle, no
//! callbacks into JS, no wall clock. The browser and benchmark share the binary.
//! Exports returning addresses hand out views between synchronous calls only.
#![allow(non_snake_case)]
mod batch;
mod flight;
mod ordnance;
mod space;
mod transit;
mod visibility;

use ordnance::{Battery, Combat, Weapon};
use space::Grid;

const LIVE: u8 = 4;
const DEAD: u8 = 5;
const CELLS: usize = 135;
const HZ: i32 = 20;
const STRIDE: i32 = 60 / HZ;

// Generate storage, a schema and the address table together. No shadow
// copies of the 250k hulls are needed to draw, give orders, or inspect them.
macro_rules! columns {
    ($($kind:ty => [$($key:ident),+]),+) => {
        struct Ships {
            $($( $key: Vec<$kind>, )+)+
            hp: Vec<u8>,
        }
        const LAYOUT: &str = concat!($($(stringify!($kind), " ", stringify!($key), "\n", )+)+ "u8 hp");
        impl Ships {
            fn new(n:usize) -> Self {
                Self {
                    $($( $key: vec![0 as $kind; n], )+)+
                    hp: vec![0; CELLS * n],
                }
            }
            fn addresses(&self) -> Vec<*const u8> {
                vec![$($( self.$key.as_ptr().cast(), )+)+ self.hp.as_ptr()]
            }
        }
    };
}

columns! {
    f32 => [x,y,z,vx,vy,vz,dx,dy,dz,startX,startY,startZ,slotX,slotY,slotZ,rallyX,rallyY,rallyZ,speed,r,hull,shield,damage,energy],
    u8 => [side,kind,phase,system,gun,order,focus,initialized,escort,file,coast],
    u16 => [kills],
    i32 => [wing,group,target,ready,reload,leave,enter,fireAt,hitAt,origin,serial,nextBay,struckBy,flight,lead,hangar]
}

struct Design {
    role: u32,
    hull: f32,
    range: f32,
    thrust: f32,
    parts: [u8; CELLS],
    drives: [bool; CELLS],
    priority: [Vec<usize>; 5],
    guns: Vec<Battery>,
    cycle: f32,
    battle_range: f32,
}

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct Goal {
    x: f32,
    y: f32,
    z: f32,
    drift: f32,
    sweep: f32,
    strike: f32,
    anchored: f32,
    cruise: f32,
}

pub struct World {
    a: Ships,
    columns: Vec<*const u8>,
    grid: Grid,
    models: Vec<Design>,
    goals: Vec<Goal>,
    bounds: [f32; 3],
    cruise: f32,
    combat: Combat,
    frame: visibility::Frame,
    pending: batch::Buffer,
    tick: i32,
    stance: [u32; 2],
    crossings: [i32; 8],
    seed: u32,
}
#[no_mangle]
pub extern "C" fn schema() -> *const u8 {
    LAYOUT.as_ptr()
}
#[no_mangle]
pub extern "C" fn schema_bytes() -> usize {
    LAYOUT.len()
}

#[no_mangle]
pub extern "C" fn world(
    capacity: usize,
    wings: usize,
    x: f32,
    y: f32,
    z: f32,
    cruise: f32,
) -> &'static mut World {
    let a = Ships::new(capacity);
    let columns = a.addresses();
    // A module instance owns exactly one world. The host frees its entire
    // linear memory (including all vectors) when it releases the instance.
    Box::leak(Box::new(World {
        a,
        columns,
        models: Vec::new(),
        goals: vec![Goal::default(); wings],
        bounds: [x, y, z],
        cruise,
        grid: Grid::new(capacity),
        combat: Combat::new(),
        frame: visibility::Frame::default(),
        pending: batch::Buffer::default(),
        tick: 0,
        seed: 0,
        stance: [0, 0],
        crossings: [0; 8],
    }))
}
#[no_mangle]
pub extern "C" fn addresses(w: &World) -> *const *const u8 {
    w.columns.as_ptr()
}
#[no_mangle]
pub extern "C" fn destinations(w: &World) -> *const f32 {
    w.goals.as_ptr().cast()
}
#[no_mangle]
pub extern "C" fn model(w: &mut World, role: u32, hull: f32, range: f32, thrust: f32) {
    w.models.push(Design {
        role,
        hull,
        range,
        thrust,
        parts: [0; CELLS],
        drives: [false; CELLS],
        priority: Default::default(),
        guns: Vec::new(),
        cycle: 0.0,
        battle_range: 0.0,
    });
}
#[no_mangle]
pub extern "C" fn component(w: &mut World, key: usize, index: usize, hp: u8) {
    let d = w.models.last_mut().unwrap();
    d.priority[key].push(index);
    d.parts[index] = hp;
    if key == 2 {
        d.drives[index] = true;
    }
}
#[no_mangle]
pub extern "C" fn battery(
    w: &mut World,
    index: usize,
    kind: u32,
    damage: f32,
    delay: f32,
    range: f32,
    speed: f32,
) {
    let d = w.models.last_mut().unwrap();
    // A mixed ship wants to bring the whole battery to bear. Its longest
    // ranged gun may open fire while the rest are still closing.
    let count = d.guns.len() as f32 + 1.0;
    d.cycle += (delay - d.cycle) / count;
    d.battle_range += (range - d.battle_range) / count;
    d.guns.push(Battery {
        index,
        kind: Weapon::from(kind),
        damage,
        delay,
        range,
        speed,
    });
}
#[no_mangle]
pub extern "C" fn scan(w: &mut World, n: usize) {
    w.grid.scan(&w.a, n)
}
#[no_mangle]
pub extern "C" fn boxes(w: &mut World) -> *mut u32 {
    w.grid.boxes.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn reindex(w: &mut World, n: usize) {
    w.grid.index(n)
}
#[no_mangle]
pub extern "C" fn separate(w: &mut World, n: usize, step: i32) {
    w.grid.separate(&mut w.a, n, step)
}
#[no_mangle]
pub extern "C" fn choose(w: &World, i: usize, tick: i32) -> i32 {
    w.grid.choose(&w.a, &w.goals, i, tick)
}

#[no_mangle]
pub extern "C" fn begin(
    w: &mut World,
    tick: i32,
    seed: u32,
    s0: u32,
    s1: u32,
    sample: u32,
    hero: i32,
    selected: i32,
) {
    w.tick = tick;
    w.seed = seed;
    w.stance = [s0, s1];
    w.combat.reset(sample, hero, selected);
}
#[no_mangle]
pub extern "C" fn steer(w: &mut World, i: usize, scan: bool) -> u32 {
    if !w.crossing(i, scan, false) {
        w.fly(i, scan);
    }
    w.seed
}
#[no_mangle]
pub extern "C" fn integrate(w: &mut World, n: usize) -> u32 {
    w.integrate_range(0, n);
    w.resolve();
    w.seed
}

#[inline(always)]
fn squared(x: f32, y: f32, z: f32) -> f32 {
    x * x + y * y + z * z
}
#[inline(always)]
fn advance(s: &mut u32) -> u32 {
    *s = s.wrapping_mul(1664525).wrapping_add(1013904223);
    *s
}
#[inline(always)]
fn random(s: &mut u32) -> f32 {
    advance(s) as f32 * (1.0 / 4294967296.0)
}
