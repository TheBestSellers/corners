// level.js — level data. Shared by the client renderer and (later) the server sim.
// Each box: c = center [x,y,z], s = size [w,h,d], top/side = colours.
// `LEVEL`, `SPAWNS` and `KILL_Y` are live bindings that `setLevel()` swaps between rounds.
// (A multiplayer server would keep the level on each room's world instead.)
const GRASS = { top: '#5fd35f', side: '#c88a4e' };
const SUN = { top: '#ffd447', side: '#d9824a' };
const BERRY = { top: '#ff6fa8', side: '#a8607e' };
const SKY = { top: '#5cc8ff', side: '#4a7fa8' };
const CRATE = { top: '#ffb347', side: '#e0913a', crate: true };
const STONE = { top: '#e9e4f5', side: '#a89fc2' };
const MINT = { top: '#6ff0c0', side: '#3f9c86' };
const PLUM = { top: '#b98cff', side: '#6f55a8' };
const WALL = { top: '#fff1d6', side: '#ff9f6b' };

const B = (c, s, look) => ({ c, s, ...look });
const crate = (x, y, z) => B([x, y + 0.6, z], [1.2, 1.2, 1.2], CRATE);

const LEVELS_RAW = [
  {
    name: 'Sky Islands', sky: '#8fd8ff',
    spawns: [{ pos: [0, 0, 10], yaw: 0 }, { pos: [0, 0, -18], yaw: Math.PI }],
    boxes: [
      B([0, -1, 9], [14, 2, 10], GRASS),
      B([0, -0.5, -3], [9, 1, 10], SKY),
      B([0, -1, -17], [14, 2, 14], SUN),
      B([0, 1.5, -3], [2, 3, 2], STONE),
      B([-6.5, 0.95, -3], [3, 0.6, 3], BERRY),
      B([6.5, 0.95, -3], [3, 0.6, 3], BERRY),
      B([-12, 0.2, -3], [5, 1, 6], GRASS),
      B([12, 0.2, -3], [5, 1, 6], GRASS),
      B([-5.5, 3.2, -12.5], [3, 0.6, 3], BERRY),
      B([5.5, 3.2, -12.5], [3, 0.6, 3], BERRY),
      B([0, 5.2, -9], [3, 0.6, 3], SKY),
      B([-9.5, 1.8, -10], [2, 0.6, 2], STONE),
      B([9.5, 1.8, -10], [2, 0.6, 2], STONE),
      B([-4.5, 0.6, -21], [4, 1.2, 4], STONE),
      B([4.5, 0.6, -21], [4, 1.2, 4], STONE),
      crate(-3.5, 0, 6.5), crate(3.5, 0, 6.5), crate(-2.5, 0, -13), crate(2.5, 0, -13), crate(3, 0, -0.5),
    ],
  },
  {
    name: 'Twin Towers', sky: '#ffb99a',
    spawns: [{ pos: [0, 2, 12], yaw: 0 }, { pos: [0, 2, -12], yaw: Math.PI }],
    boxes: [
      B([0, 0.5, 12], [8, 3, 8], BERRY),
      B([0, 0.5, -12], [8, 3, 8], BERRY),
      B([0, 0.5, 6.5], [5, 1, 3], SUN),
      B([0, 0.5, -6.5], [5, 1, 3], SUN),
      B([0, -0.5, 0], [5, 1, 10], STONE),
      B([7, 2.7, 0], [3, 0.6, 7], SKY),
      B([-7, 2.7, 0], [3, 0.6, 7], SKY),
      B([7, 2.7, 9], [3, 0.6, 3], SKY),
      B([-7, 2.7, -9], [3, 0.6, 3], SKY),
      B([0, 3.6, 0], [2.5, 0.6, 2.5], SUN),
      B([0, 1, 0], [1.4, 2, 1.4], STONE),
      crate(-2.5, 2, 10), crate(2.5, 2, 10), crate(-2.5, 2, -10), crate(2.5, 2, -10),
    ],
  },
  {
    name: 'Stepping Stones', sky: '#a8f0d8',
    spawns: [{ pos: [0, 0, 18], yaw: 0 }, { pos: [0, 0, -18], yaw: Math.PI }],
    boxes: (() => {
      const out = [B([0, -0.5, 18], [11, 1, 6], GRASS), B([0, -0.5, -18], [11, 1, 6], GRASS)];
      const xs = [-8, -4, 0, 4, 8], zs = [-12, -8, -4, 0, 4, 8, 12];
      xs.forEach((x, ix) => zs.forEach((z, iz) => {
        if ((ix * 2 + iz * 3) % 5 === 4) return; // holes
        const h = [0, 0.7, 1.4, 2.1][(ix + iz * 2) % 4] * (Math.abs(z) > 10 ? 0.4 : 1);
        out.push(B([x, (h - 3) / 2, z], [2.6, h + 3, 2.6], [MINT, SUN, BERRY, SKY][(ix + iz) % 4]));
      }));
      out.push(crate(-3, 0, 17), crate(3, 0, -17));
      return out;
    })(),
  },
  {
    name: 'Bounce Box', sky: '#c9b8ff',
    spawns: [{ pos: [0, 0, 15], yaw: 0 }, { pos: [0, 0, -15], yaw: Math.PI }],
    boxes: [
      B([0, -0.5, 0], [25, 1, 37], PLUM),
      B([12.5, 2, 0], [1, 4, 37], WALL),
      B([-12.5, 2, 0], [1, 4, 37], WALL),
      B([0, 2, 18.5], [26, 4, 1], WALL),
      B([0, 2, -18.5], [26, 4, 1], WALL),
      B([0, 1.25, 0], [8, 2.5, 1], WALL),
      B([-6, 1, 8], [2, 2, 2], STONE), B([6, 1, 8], [2, 2, 2], STONE),
      B([-6, 1, -8], [2, 2, 2], STONE), B([6, 1, -8], [2, 2, 2], STONE),
      B([-10, 1.5, 0], [3, 0.5, 10], SKY), B([10, 1.5, 0], [3, 0.5, 10], SKY),
      crate(-10, 0, 6.5), crate(10, 0, -6.5),
      B([0, 3.2, 0], [3, 0.4, 3], SUN),
    ],
  },
  {
    name: 'Ring Around', sky: '#ffe39a',
    spawns: [{ pos: [0, 0, 11], yaw: 0 }, { pos: [0, 0, -11], yaw: Math.PI }],
    boxes: (() => {
      const out = [];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4, top = k % 2 ? 0.8 : 0;
        out.push(B([Math.sin(a) * 11, top - 0.5, Math.cos(a) * 11], [6, 1, 6], k % 2 ? SUN : GRASS));
      }
      for (const [x, z] of [[0, 5.5], [0, -5.5], [5.5, 0], [-5.5, 0]]) out.push(B([x, 0.75, z], [2, 0.5, 2], SKY));
      out.push(B([0, 1.7, 0], [4, 1.2, 4], BERRY));
      out.push(B([0, 3.6, 0], [1.2, 0.6, 1.2], STONE));
      out.push(crate(-1.8, 0, 12.5), crate(1.8, 0, -12.5));
      return out;
    })(),
  },
];

const withBounds = (b, i) => ({
  ...b, id: i,
  min: [b.c[0] - b.s[0] / 2, b.c[1] - b.s[1] / 2, b.c[2] - b.s[2] / 2],
  max: [b.c[0] + b.s[0] / 2, b.c[1] + b.s[1] / 2, b.c[2] + b.s[2] / 2],
});

export const LEVELS = LEVELS_RAW.map((l) => ({ ...l, boxes: l.boxes.map(withBounds) }));

export let LEVEL_INDEX = 0;
export let LEVEL = LEVELS[0].boxes;
export let SPAWNS = LEVELS[0].spawns;
export const KILL_Y = -14;

export function setLevel(i) {
  LEVEL_INDEX = i;
  LEVEL = LEVELS[i].boxes;
  SPAWNS = LEVELS[i].spawns;
}

export function randomOtherLevel(current) {
  let i = current;
  while (i === current && LEVELS.length > 1) i = Math.floor(Math.random() * LEVELS.length);
  return i;
}
