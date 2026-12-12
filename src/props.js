// props.js — simple physics obstacles that live in the world state (so a server can run them too).
//   column: stands until its stability runs out, then tips over in the direction it was pushed,
//           crushing anyone underneath, and lies there as cover for the rest of the round.
//   ball:   wrecking ball on a chain, held aside by a pin. Shoot the pin (10 HP) and it swings
//           through the level hurting anyone it hits.
import { damage, rayBox, playerBox, playerCenter, vec } from './sim.js';

const SEGMENTS = 4;
const BALL_G = 20;
const PIN = 0.6;

export function createProps(defs = []) {
  return defs.map((d, i) => {
    if (d.type === 'column') {
      return {
        id: i, type: 'column', base: [...d.pos], w: d.w || 1, h: d.h || 4,
        stability: d.stability || 80, dir: [0, 0, 1], theta: 0, omega: 0,
        falling: false, down: false, wob: 0, wobV: 0, crushed: [],
      };
    }
    const axis = d.axis === 'z' ? [0, 0, 1] : [1, 0, 0];
    const p = {
      id: i, type: 'ball', anchor: [...d.anchor], len: d.len, r: d.r || 1, axis,
      phi: d.start ?? 1.15, omega: 0, held: true, pinHp: 10, hitCd: {},
    };
    const b = ballPos(p);
    p.pin = vec.add(b, vec.mul(axis, Math.sign(p.phi) * (p.r + PIN / 2 + 0.1)));
    return p;
  });
}

export function ballPos(p) {
  return [
    p.anchor[0] + p.axis[0] * Math.sin(p.phi) * p.len,
    p.anchor[1] - Math.cos(p.phi) * p.len,
    p.anchor[2] + p.axis[2] * Math.sin(p.phi) * p.len,
  ];
}

export function ballVel(p) {
  const s = p.omega * p.len;
  return [p.axis[0] * Math.cos(p.phi) * s, Math.sin(p.phi) * s, p.axis[2] * Math.cos(p.phi) * s];
}

// Centres of a column's collision cubes for its current tilt.
export function columnSegments(c) {
  const st = Math.sin(c.theta), ct = Math.cos(c.theta);
  const hinge = [c.base[0] + c.dir[0] * c.w / 2, c.base[1], c.base[2] + c.dir[2] * c.w / 2];
  const axis = [c.dir[0] * st, ct, c.dir[2] * st];
  const perp = [-c.dir[0] * ct * c.w / 2, st * c.w / 2, -c.dir[2] * ct * c.w / 2];
  const out = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const t = (c.h * (i + 0.5)) / SEGMENTS;
    out.push([hinge[0] + axis[0] * t + perp[0], hinge[1] + axis[1] * t + perp[1], hinge[2] + axis[2] * t + perp[2]]);
  }
  return out;
}

function segBox(center, c) {
  // cube sized to the column's width, stretched along the long axis so segments overlap
  const hw = c.w / 2;
  const along = c.h / SEGMENTS / 2;
  const st = Math.abs(Math.sin(c.theta)), ct = Math.abs(Math.cos(c.theta));
  const ex = [hw + Math.abs(c.dir[0]) * st * (along - hw), hw + ct * (along - hw), hw + Math.abs(c.dir[2]) * st * (along - hw)];
  return { min: vec.sub(center, ex), max: vec.add(center, ex) };
}

// Solid boxes that players collide with (standing or fallen columns).
export function propBoxes(world) {
  const out = [];
  for (const p of world.props) if (p.type === 'column') for (const s of columnSegments(p)) out.push(segBox(s, p));
  return out;
}

function pushColumn(world, c, amount, dir) {
  if (c.falling || c.down) return;
  const flat = vec.norm([dir[0], 0, dir[2]]);
  c.wobV += amount * 0.04;
  c.stability -= amount;
  if (c.stability <= 0 && (flat[0] || flat[2])) {
    c.dir = flat;
    c.falling = true;
    c.theta = 0.06;
    c.omega = 0.5;
    world.events.push({ type: 'columnTip', id: c.id });
  }
}

function hitPin(world, b, amount) {
  if (!b.held) return;
  b.pinHp -= amount;
  world.events.push({ type: 'pinHit', id: b.id, pos: [...b.pin] });
  if (b.pinHp <= 0) {
    b.held = false;
    world.events.push({ type: 'pinBreak', id: b.id, pos: [...b.pin] });
  }
}

// Nearest prop surface along a ray. Returns { t, n, prop, part } or null.
export function rayProps(world, o, d, maxT, rad = 0) {
  let best = null;
  const take = (h, prop, part) => { if (h && (!best || h.t < best.t)) best = { ...h, prop, part }; };
  for (const p of world.props) {
    if (p.type === 'column') {
      for (const s of columnSegments(p)) {
        const bx = segBox(s, p);
        take(rayBox(o, d, maxT, bx.min, bx.max), p, 'column');
      }
    } else {
      const c = ballPos(p);
      take(raySphere(o, d, maxT, c, p.r + rad), p, 'ball');
      if (p.held) take(rayBox(o, d, maxT, vec.sub(p.pin, [PIN / 2, PIN / 2, PIN / 2]), vec.add(p.pin, [PIN / 2, PIN / 2, PIN / 2])), p, 'pin');
    }
  }
  return best;
}

function raySphere(o, d, maxT, c, r) {
  const oc = vec.sub(o, c);
  const b = vec.dot(oc, d);
  const cc = vec.dot(oc, oc) - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t < 0 || t > maxT) return null;
  const at = vec.add(o, vec.mul(d, t));
  return { t, n: vec.norm(vec.sub(at, c)) };
}

// A bullet touched a prop.
export function bulletHitProp(world, hit, dmg, dir) {
  if (hit.part === 'column') pushColumn(world, hit.prop, dmg, dir);
  else if (hit.part === 'pin') hitPin(world, hit.prop, dmg);
}

export function explodeProps(world, at, r, dmg) {
  for (const p of world.props) {
    if (p.type === 'column') {
      const mid = columnSegments(p)[1];
      const off = vec.sub(mid, at);
      if (vec.len(off) < r + p.w) pushColumn(world, p, dmg * 1.5, off);
    } else if (p.held && vec.len(vec.sub(p.pin, at)) < r + PIN) hitPin(world, p, dmg);
  }
}

// Shockwave-style shove from a point.
export function shoveProps(world, at, r, amount) {
  for (const p of world.props) {
    if (p.type !== 'column') continue;
    const off = vec.sub(columnSegments(p)[1], at);
    if (vec.len(off) < r) pushColumn(world, p, amount, off);
  }
}

export function stepProps(world, dt) {
  for (const p of world.props) {
    if (p.type === 'column') {
      // visual wobble spring
      p.wobV += (-60 * p.wob - 6 * p.wobV) * dt;
      p.wob += p.wobV * dt;
      if (!p.falling) continue;
      p.omega += ((3 * 28) / (2 * p.h)) * Math.sin(p.theta) * dt;
      p.theta += p.omega * dt;
      // crush anyone the falling column passes through
      const segs = columnSegments(p).map((s) => segBox(s, p));
      for (const pl of world.players.values()) {
        if (pl.dead || p.crushed.includes(pl.id)) continue;
        const pb = playerBox(pl);
        if (segs.some((s) => overlap(s, pb))) {
          p.crushed.push(pl.id);
          pl.vel = vec.add(pl.vel, vec.add(vec.mul(p.dir, 9), [0, 5, 0]));
          if (pl.blockT <= 0) damage(world, pl, 45, null, { pos: playerCenter(pl) });
        }
      }
      if (p.theta >= Math.PI / 2) {
        p.theta = Math.PI / 2;
        p.falling = false;
        p.down = true;
        const segsNow = columnSegments(p);
        world.events.push({ type: 'columnLand', id: p.id, pos: segsNow[SEGMENTS - 1] });
      }
    } else if (!p.held) {
      p.omega += (-(BALL_G / p.len) * Math.sin(p.phi) - 0.04 * p.omega) * dt;
      p.phi += p.omega * dt;
      const c = ballPos(p);
      const v = ballVel(p);
      const speed = vec.len(v);
      for (const pl of world.players.values()) {
        if (pl.dead) continue;
        const cd = (p.hitCd[pl.id] || 0) - dt;
        p.hitCd[pl.id] = cd;
        if (cd > 0 || speed < 3) continue;
        const pb = playerBox(pl);
        const q = [0, 1, 2].map((i) => Math.max(pb.min[i], Math.min(c[i], pb.max[i])));
        if (vec.len(vec.sub(q, c)) > p.r) continue;
        p.hitCd[pl.id] = 0.6;
        pl.vel = vec.add(pl.vel, vec.add(vec.mul(vec.norm(v), Math.min(18, speed * 1.2)), [0, 6, 0]));
        world.events.push({ type: 'ballHit', id: p.id, pos: q });
        if (pl.blockT <= 0) damage(world, pl, Math.min(70, speed * 5), null, { pos: q });
      }
    }
  }
}

const overlap = (a, b) => a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1] && a.min[2] < b.max[2] && a.max[2] > b.min[2];
