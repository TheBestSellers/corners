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
// crates are loose physics props; they're listed with the boxes for convenience and split out below
const crate = (x, y, z) => ({ type: 'crate', pos: [x, y, z] });
// breakable wall (50 HP): centre and size
const wall = (c, s, color = '#ffd8a8') => ({ c, s, color });
// physics props (see props.js)
const col = (x, y, z, h = 4) => ({ type: 'column', pos: [x, y, z], w: 1, h });
// wrecking ball: hangs from `anchor`, its lowest point at height `low`, held aside at `start` radians
const ball = (anchor, low, axis = 'x', start = 1.1) => ({ type: 'ball', anchor, len: anchor[1] - low, axis, start, r: 1 });
const BEAM = { top: '#6b6b8a', side: '#4a4a66' };

// The gantry beam a wrecking ball hangs from, reaching out over its pin.
function beamFor(b) {
  const ax = b.axis === 'z' ? 2 : 0;
  const reach = Math.sin(b.start) * b.len + Math.sign(b.start) * (b.r + 0.4);
  const c = [...b.anchor];
  c[1] += 0.3;
  c[ax] += reach / 2;
  const s = [0.5, 0.5, 0.5];
  s[ax] = Math.abs(reach) + 1;
  return B(c, s, BEAM);
}

export const LEVELS_RAW = [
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
      B([-5.5, 3.2, -14], [3, 0.6, 3], BERRY),
      B([5.5, 3.2, -14], [3, 0.6, 3], BERRY),
      B([0, 5.2, -9], [3, 0.6, 3], SKY),
      B([-9.5, 1.8, -10], [2, 0.6, 2], STONE),
      B([9.5, 1.8, -10], [2, 0.6, 2], STONE),
      B([-4.5, 0.6, -21], [4, 1.2, 4], STONE),
      B([4.5, 0.6, -21], [4, 1.2, 4], STONE),
      crate(-3.5, 0, 6.5), crate(3.5, 0, 6.5), crate(-2.5, 0, -13), crate(2.5, 0, -13), crate(3, 0, -0.5),
    ],
    props: [col(-3, 0, 0), col(3, 0, -6.5), col(-4, 0, -15), ball([0, 9, -11.2], 1.4, 'x', 1.1)],
    walls: [wall([0, 1.25, 1.3], [3.5, 2.5, 0.5]), wall([0, 1.25, -14.2], [4, 2.5, 0.5])],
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
    props: [col(-1.6, 0, 3), col(1.6, 0, -4.5), col(-2.8, 2, 13.5, 3.5), col(2.8, 2, -13.5, 3.5), ball([0, 9, -2.5], 1.4, 'x', -1.1)],
    walls: [wall([0, 3.25, 8.6], [3, 2.5, 0.5]), wall([0, 3.25, -8.6], [3, 2.5, 0.5])],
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
    props: [col(-4, 0, 16), col(4, 0, -16), ball([0, 10, 0], 3.2, 'x', 1.1)],
    walls: [wall([0, 1.25, 15.6], [4, 2.5, 0.5]), wall([0, 1.25, -15.6], [4, 2.5, 0.5])],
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
      B([-6, 1, 8], [2, 2, 2], STONE), B([6, 1, 8], [2, 2, 2], STONE),
      B([-6, 1, -8], [2, 2, 2], STONE), B([6, 1, -8], [2, 2, 2], STONE),
      B([-10, 1.5, 0], [3, 0.5, 10], SKY), B([10, 1.5, 0], [3, 0.5, 10], SKY),
      crate(-10, 0, 6.5), crate(10, 0, -6.5),
      B([0, 3.2, 0], [3, 0.4, 3], SUN),
    ],
    props: [col(-8, 0, 12), col(8, 0, -12), col(-3, 0, -4), col(3, 0, 4), ball([0, 9, 8], 1.4, 'x', 1.1), ball([0, 9, -8], 1.4, 'x', -1.1)],
    walls: [wall([0, 1.25, 0], [8, 2.5, 1], '#fff1d6'), wall([-6, 1.25, 13], [4, 2.5, 0.5]), wall([6, 1.25, -13], [4, 2.5, 0.5])],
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
    props: [col(7.8, 0.8, 7.8), col(-7.8, 0.8, -7.8), col(7.8, 0.8, -7.8, 3), col(-7.8, 0.8, 7.8, 3), ball([0, 10, 0], 3.4, 'z', 1.1)],
    walls: [wall([0, 1.25, 8.6], [3, 2.5, 0.5]), wall([0, 1.25, -8.6], [3, 2.5, 0.5])],
  },
];

const withBounds = (b, i) => ({
  ...b, id: i,
  min: [b.c[0] - b.s[0] / 2, b.c[1] - b.s[1] / 2, b.c[2] - b.s[2] / 2],
  max: [b.c[0] + b.s[0] / 2, b.c[1] + b.s[1] / 2, b.c[2] + b.s[2] / 2],
});

// Turn a raw level (as written above, or saved by the editor) into what the game uses.
export function normalizeRaw(l) {
  const crates = (l.boxes || []).filter((b) => b.type === 'crate');
  return {
    name: l.name || 'Untitled', sky: l.sky || '#8fd8ff',
    spawns: l.spawns.map((s) => ({ pos: [...s.pos], yaw: s.yaw || 0 })),
    boxes: (l.boxes || []).filter((b) => b.type !== 'crate').map((b) => ({ c: [...b.c], s: [...b.s], top: b.top, side: b.side, ...(b.crate ? { crate: true } : {}) })),
    props: (l.props || []).concat(crates).map((p) => JSON.parse(JSON.stringify(p))),
    walls: (l.walls || []).map((w) => ({ c: [...w.c], s: [...w.s], color: w.color })),
  };
}
export { beamFor };

function prepare(raw) {
  const l = normalizeRaw(raw);
  const beams = l.props.filter((p) => p.type === 'ball').map(beamFor);
  return { ...l, boxes: l.boxes.concat(beams).map(withBounds) };
}

export const LEVELS = LEVELS_RAW.map(prepare);
export const BUILTIN_COUNT = LEVELS.length;
const levelKeys = new Map();

// Add (or replace, by key) a custom level. Returns its index in LEVELS.
export function registerLevel(key, raw) {
  const lvl = { ...prepare(raw), key };
  if (levelKeys.has(key)) { LEVELS[levelKeys.get(key)] = lvl; return levelKeys.get(key); }
  LEVELS.push(lvl);
  levelKeys.set(key, LEVELS.length - 1);
  return LEVELS.length - 1;
}
// Keep a level out of the random rotation (e.g. the editor's test slot).
export function setInRotation(key, on) {
  const i = levelKeys.get(key);
  if (i !== undefined) LEVELS[i].noRotation = !on;
}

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
  const pool = LEVELS.map((l, i) => i).filter((i) => i !== current && !LEVELS[i].noRotation);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : current;
}
