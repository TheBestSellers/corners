// level.js — static level data. Shared by the client renderer and (later) the server sim.
// Each box: c = center [x,y,z], s = size [w,h,d], top/side = colours.
const GRASS = { top: '#5fd35f', side: '#c88a4e' };
const SUN = { top: '#ffd447', side: '#d9824a' };
const BERRY = { top: '#ff6fa8', side: '#a8607e' };
const SKY = { top: '#5cc8ff', side: '#4a7fa8' };
const CRATE = { top: '#ffb347', side: '#e0913a', crate: true };
const STONE = { top: '#e9e4f5', side: '#a89fc2' };

const raw = [
  // spawn island (player)
  { c: [0, -1, 9], s: [14, 2, 10], ...GRASS },
  // middle island
  { c: [0, -0.5, -3], s: [9, 1, 10], ...SKY },
  // dummy island
  { c: [0, -1, -17], s: [14, 2, 14], ...SUN },
  // middle pillar (cover + high perch)
  { c: [0, 1.5, -3], s: [2, 3, 2], ...STONE },
  // side ledges off the middle island
  { c: [-6.5, 0.95, -3], s: [3, 0.6, 3], ...BERRY },
  { c: [6.5, 0.95, -3], s: [3, 0.6, 3], ...BERRY },
  // flank islands
  { c: [-12, 0.2, -3], s: [5, 1, 6], ...GRASS },
  { c: [12, 0.2, -3], s: [5, 1, 6], ...GRASS },
  // high floating platforms over the dummy island
  { c: [-5.5, 3.2, -12.5], s: [3, 0.6, 3], ...BERRY },
  { c: [5.5, 3.2, -12.5], s: [3, 0.6, 3], ...BERRY },
  { c: [0, 5.2, -9], s: [3, 0.6, 3], ...SKY },
  // steps up to the high platforms
  { c: [-9.5, 1.8, -10], s: [2, 0.6, 2], ...STONE },
  { c: [9.5, 1.8, -10], s: [2, 0.6, 2], ...STONE },
  // raised deck on dummy island
  { c: [-4.5, 0.6, -21], s: [4, 1.2, 4], ...STONE },
  { c: [4.5, 0.6, -21], s: [4, 1.2, 4], ...STONE },
  // cover crates
  { c: [-3.5, 0.6, 6.5], s: [1.2, 1.2, 1.2], ...CRATE },
  { c: [3.5, 0.6, 6.5], s: [1.2, 1.2, 1.2], ...CRATE },
  { c: [-2.5, 0.6, -13], s: [1.2, 1.2, 1.2], ...CRATE },
  { c: [2.5, 0.6, -13], s: [1.2, 1.2, 1.2], ...CRATE },
  { c: [3, 0.6, -0.5], s: [1.2, 1.2, 1.2], ...CRATE },
];

export const LEVEL = raw.map((b, i) => ({
  ...b,
  id: i,
  min: [b.c[0] - b.s[0] / 2, b.c[1] - b.s[1] / 2, b.c[2] - b.s[2] / 2],
  max: [b.c[0] + b.s[0] / 2, b.c[1] + b.s[1] / 2, b.c[2] + b.s[2] / 2],
}));

export const SPAWNS = [
  { pos: [0, 0, 10], yaw: 0 },
  { pos: [0, 0, -18], yaw: Math.PI },
  { pos: [-12, 0.7, -3], yaw: -Math.PI / 2 },
  { pos: [12, 0.7, -3], yaw: Math.PI / 2 },
];

export const KILL_Y = -14;
