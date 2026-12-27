//! Optional cooperative flight integration for browsers. The same ships move
//! and fire in the same order as integrate(). While a batch is in flight, JS
//! and the projection pass still see the previous complete set of trajectories.
//! Nothing here is allocated in normal sized wars or during fast forward.
use super::{Ships, World, LIVE, STRIDE};

macro_rules! staged {
    ($($field:ident: $ty:ty),+) => {
        #[derive(Default)]
        pub(super) struct Buffer {
            $($field: Vec<$ty>,)+
        }
        impl Buffer {
            fn begin(&mut self, a: &Ships, n: usize) {
                $(
                    self.$field.clear();
                    self.$field.extend_from_slice(&a.$field[..n]);
                )+
            }
            fn swap(&mut self, a: &mut Ships) {
                $( std::mem::swap(&mut self.$field, &mut a.$field); )+
            }
            fn commit(&self, a: &mut Ships, n: usize) {
                $( a.$field[..n].copy_from_slice(&self.$field); )+
            }
        }
    };
}

staged! {
    x:f32, y:f32, z:f32, vx:f32, vy:f32, vz:f32,
    target:i32, hangar:i32, fireAt:i32, ready:i32, reload:i32, energy:f32, gun:u8, order:u8, focus:u8
}

impl World {
    #[inline]
    pub(super) fn integrate_range(&mut self, start: usize, end: usize) {
        let scan = (self.tick / STRIDE) as usize % 6;
        for i in start..end {
            if self.a.phase[i] == LIVE {
                let check = i % 6 == scan && self.tick - self.a.enter[i] >= 63;
                if !self.crossing(i, check, false) {
                    self.fly(i, check);
                }
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn batch(w: &mut World, start: usize, end: usize, n: usize) -> u32 {
    if start == 0 {
        w.pending.begin(&w.a, n);
    }
    // The JS address table continues to point to the committed buffers.
    w.pending.swap(&mut w.a);
    w.integrate_range(start, end);
    w.pending.swap(&mut w.a);
    if end == n {
        w.pending.commit(&mut w.a, n);
        w.resolve();
    }
    w.seed
}
