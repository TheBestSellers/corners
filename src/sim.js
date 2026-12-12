// sim.js — the game simulation. Pure data + math: no three.js, no DOM.
// The same module can later run inside a Cloudflare Durable Object as the authoritative server;
// clients would then send `cmd` objects and receive snapshots of `world`.
import { LEVEL, SPAWNS, KILL_Y } from './level.js';
import { UPGRADES, computeStats } from './upgrades.js';

export const TICK = 1 / 60;
const GRAV = -28;
const MOVE = 7.5;
const JUMP = 11;
const HALF_W = 0.4;
const HEIGHT = 1.9;

// ---------- small vector helpers ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vec = { add, sub, mul, dot, len, norm };

export const forwardOf = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
export const rightOf = (yaw) => [Math.cos(yaw), 0, -Math.sin(yaw)];
export const lookDir = (yaw, pitch) => [
  -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch),
];

// Ray vs axis-aligned box (slab method). Returns {t, n} for the entry hit, or null.
export function rayBox(o, d, maxT, min, max) {
  let tmin = 0, tmax = maxT, n = null;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return null;
      continue;
    }
    const inv = 1 / d[i];
    let t1 = (min[i] - o[i]) * inv, t2 = (max[i] - o[i]) * inv;
    let sign = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; sign = 1; }
    if (t1 > tmin) { tmin = t1; n = [0, 0, 0]; n[i] = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (!n) return null; // started inside the box
  return { t: tmin, n };
}

export function raycastLevel(o, d, maxT) {
  let best = null;
  for (const b of LEVEL) {
    const h = rayBox(o, d, maxT, b.min, b.max);
    if (h && (!best || h.t < best.t)) best = { ...h, box: b };
  }
  return best;
}

export function playerBox(p) {
  const s = p.stats.scale, hw = HALF_W * s;
  return { min: [p.pos[0] - hw, p.pos[1], p.pos[2] - hw], max: [p.pos[0] + hw, p.pos[1] + HEIGHT * s, p.pos[2] + hw] };
}
export function playerCenter(p) { return [p.pos[0], p.pos[1] + HEIGHT * p.stats.scale * 0.55, p.pos[2]]; }
export function eyePos(p) { return [p.pos[0], p.pos[1] + 1.65 * p.stats.scale, p.pos[2]]; }

// Gun tip, matching the character model (right shoulder + arm/gun length along the aim).
export function muzzlePos(p) {
  const s = p.stats.scale;
  const shoulder = add(add(p.pos, mul(rightOf(p.yaw), 0.52 * s)), [0, 1.35 * s, 0]);
  return add(shoulder, mul(lookDir(p.yaw, p.pitch), 1.1 * s));
}

// ---------- world ----------
export function createWorld() {
  return { time: 0, players: new Map(), bullets: [], events: [], nextBullet: 1 };
}

export function addPlayer(world, id, { name, color, bot = false, spawn = 0 }) {
  const p = {
    id, name, color, bot, spawn,
    pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0,
    onGround: false, upgrades: {}, stats: computeStats({}),
    hp: 100, ammo: 10, fireT: 0, reloadT: 0,
    dead: false, awaitingUpgrade: false, botPickT: 0,
    dots: [], kills: 0, deaths: 0, moving: 0,
  };
  world.players.set(id, p);
  respawn(world, p);
  return p;
}

function respawn(world, p) {
  const sp = SPAWNS[p.spawn % SPAWNS.length];
  p.stats = computeStats(p.upgrades);
  p.pos = [...sp.pos];
  p.vel = [0, 0, 0];
  p.yaw = sp.yaw;
  p.pitch = 0;
  p.hp = p.stats.maxHp;
  p.ammo = p.stats.mag;
  p.reloadT = 0;
  p.dead = false;
  p.awaitingUpgrade = false;
  p.dots = [];
  world.events.push({ type: 'spawn', id: p.id, pos: [...p.pos] });
}

export function chooseUpgrade(world, id, upId) {
  const p = world.players.get(id);
  if (!p || !p.dead || !p.awaitingUpgrade || !UPGRADES.some((u) => u.id === upId)) return false;
  p.upgrades[upId] = (p.upgrades[upId] || 0) + 1;
  world.events.push({ type: 'upgrade', id, upgrade: upId });
  respawn(world, p);
  return true;
}

export function damage(world, target, amount, srcId, { poison = false, pos = null } = {}) {
  if (target.dead || amount <= 0) return;
  target.hp -= amount;
  world.events.push({ type: 'hit', id: target.id, by: srcId, amount, pos: pos || playerCenter(target), poison });
  const src = world.players.get(srcId);
  if (src && !src.dead && src.id !== target.id && src.stats.lifeSteal > 0) {
    src.hp = Math.min(src.stats.maxHp, src.hp + amount * src.stats.lifeSteal);
  }
  if (target.hp <= 0) kill(world, target, srcId);
}

export function kill(world, p, byId) {
  if (p.dead) return;
  p.dead = true;
  p.hp = 0;
  p.awaitingUpgrade = true;
  p.deaths++;
  p.dots = [];
  p.botPickT = 1.6;
  const killer = world.players.get(byId);
  if (killer && killer.id !== p.id) killer.kills++;
  world.events.push({ type: 'death', id: p.id, by: byId, pos: [...p.pos], vel: [...p.vel] });
}

// cmd = { mx, mz, jump, fire, reload, yaw, pitch, aim:[x,y,z] (unit vector) }
export function step(world, cmds, dt = TICK) {
  world.time += dt;
  for (const p of world.players.values()) {
    if (p.dead) {
      if (p.bot && p.awaitingUpgrade && (p.botPickT -= dt) <= 0) {
        chooseUpgrade(world, p.id, UPGRADES[Math.floor(Math.random() * UPGRADES.length)].id);
      }
      continue;
    }
    stepPlayer(world, p, cmds.get(p.id) || {}, dt);
  }
  stepBullets(world, dt);
}

function stepPlayer(world, p, cmd, dt) {
  if (cmd.yaw !== undefined) p.yaw = cmd.yaw;
  if (cmd.pitch !== undefined) p.pitch = Math.max(-1.45, Math.min(1.45, cmd.pitch));

  // movement
  const f = forwardOf(p.yaw), r = rightOf(p.yaw);
  let wish = add(mul(f, cmd.mz || 0), mul(r, cmd.mx || 0));
  const wl = Math.hypot(wish[0], wish[2]);
  if (wl > 1) wish = mul(wish, 1 / wl);
  const k = Math.min(1, (p.onGround ? 14 : 3) * dt);
  p.vel[0] += (wish[0] * MOVE - p.vel[0]) * k;
  p.vel[2] += (wish[2] * MOVE - p.vel[2]) * k;
  if (cmd.jump && p.onGround) { p.vel[1] = JUMP; p.onGround = false; world.events.push({ type: 'jump', id: p.id }); }
  p.vel[1] += GRAV * dt;
  moveAndCollide(p, dt);
  p.moving = Math.hypot(p.vel[0], p.vel[2]);

  if (p.pos[1] < KILL_Y) { kill(world, p, p.id); return; }

  // poison ticks
  for (const d of p.dots) {
    const t = Math.min(dt, d.t);
    d.t -= dt;
    damage(world, p, d.dps * t, d.src, { poison: true });
    if (p.dead) return;
  }
  p.dots = p.dots.filter((d) => d.t > 0);

  // weapon
  const st = p.stats;
  p.fireT -= dt;
  if (p.reloadT > 0) {
    p.reloadT -= dt;
    if (p.reloadT <= 0) { p.reloadT = 0; p.ammo = st.mag; }
  } else if (cmd.reload && p.ammo < st.mag) {
    p.reloadT = st.reload;
    world.events.push({ type: 'reload', id: p.id });
  }
  if (cmd.fire && p.fireT <= 0 && p.reloadT <= 0 && p.ammo > 0) {
    p.fireT = st.fireInterval;
    p.ammo--;
    const dir = cmd.aim ? norm(cmd.aim) : lookDir(p.yaw, p.pitch);
    const pos = muzzlePos(p);
    world.bullets.push({
      id: world.nextBullet++, owner: p.id, pos, vel: mul(dir, st.bulletSpeed), life: 2.5,
      bounces: st.bounces, dmg: st.bulletDmg,
      explodeRadius: st.explodeRadius, explodeDmg: st.explodeDmg,
      poisonDps: st.poisonDps, poisonTime: st.poisonTime,
      kind: st.explodeRadius ? 'explosive' : st.poisonDps ? 'parasite' : st.bounces ? 'bouncy' : 'plain',
    });
    world.events.push({ type: 'shot', id: p.id, pos });
    if (p.ammo === 0) { p.reloadT = st.reload; world.events.push({ type: 'reload', id: p.id }); }
  }
}

function moveAndCollide(p, dt) {
  const s = p.stats.scale, hw = HALF_W * s, h = HEIGHT * s;
  p.onGround = false;
  for (const axis of [1, 0, 2]) {
    const dv = p.vel[axis] * dt;
    if (!dv) continue;
    p.pos[axis] += dv;
    for (const b of LEVEL) {
      const min = [p.pos[0] - hw, p.pos[1], p.pos[2] - hw];
      const max = [p.pos[0] + hw, p.pos[1] + h, p.pos[2] + hw];
      if (min[0] >= b.max[0] || max[0] <= b.min[0] || min[1] >= b.max[1] || max[1] <= b.min[1] || min[2] >= b.max[2] || max[2] <= b.min[2]) continue;
      if (axis === 1) {
        if (dv < 0) { p.pos[1] = b.max[1]; p.onGround = true; } else p.pos[1] = b.min[1] - h;
        p.vel[1] = 0;
      } else {
        // small step-up so you don't snag on low lips
        if (b.max[1] - p.pos[1] <= 0.35 && p.vel[1] <= 0) { p.pos[1] = b.max[1]; continue; }
        p.pos[axis] = dv > 0 ? b.min[axis] - hw - 1e-4 : b.max[axis] + hw + 1e-4;
        p.vel[axis] = 0;
      }
    }
  }
}

function explode(world, b, at) {
  world.events.push({ type: 'explosion', pos: at, r: b.explodeRadius, owner: b.owner });
  for (const t of world.players.values()) {
    if (t.dead || t.id === b.owner) continue;
    const c = playerCenter(t);
    const d = len(sub(c, at));
    if (d > b.explodeRadius + 0.5 * t.stats.scale) continue;
    const fall = 1 - 0.5 * Math.min(1, d / b.explodeRadius);
    const push = norm(sub(c, at));
    t.vel = add(t.vel, add(mul(push, 7), [0, 4, 0]));
    damage(world, t, b.explodeDmg * fall, b.owner, { pos: c });
  }
}

function stepBullets(world, dt) {
  const keep = [];
  for (const b of world.bullets) {
    b.life -= dt;
    let remaining = len(b.vel) * dt;
    let alive = b.life > 0;
    let guard = 3;
    while (alive && remaining > 1e-4 && guard-- > 0) {
      const dir = norm(b.vel);
      // nearest player hit
      let hitP = null, tP = remaining;
      for (const p of world.players.values()) {
        if (p.dead || p.id === b.owner) continue;
        const bx = playerBox(p);
        const h = rayBox(b.pos, dir, remaining, bx.min, bx.max);
        if (h && h.t < tP) { tP = h.t; hitP = p; }
      }
      const hitW = raycastLevel(b.pos, dir, remaining);
      if (hitP && (!hitW || tP <= hitW.t)) {
        const at = add(b.pos, mul(dir, tP));
        damage(world, hitP, b.dmg, b.owner, { pos: at });
        if (b.poisonDps && !hitP.dead) hitP.dots.push({ src: b.owner, dps: b.poisonDps, t: b.poisonTime });
        if (b.explodeRadius) explode(world, b, at);
        alive = false;
      } else if (hitW) {
        const at = add(b.pos, mul(dir, hitW.t));
        if (b.explodeRadius) explode(world, b, at);
        if (b.bounces > 0) {
          b.bounces--;
          const vn = dot(b.vel, hitW.n);
          b.vel = sub(b.vel, mul(hitW.n, 2 * vn));
          b.pos = add(at, mul(hitW.n, 0.02));
          remaining -= hitW.t;
          world.events.push({ type: 'bounce', pos: at });
        } else {
          world.events.push({ type: 'impact', pos: at, n: hitW.n, kind: b.kind });
          alive = false;
        }
      } else {
        b.pos = add(b.pos, mul(dir, remaining));
        remaining = 0;
      }
    }
    if (alive && b.pos[1] > -40) keep.push(b);
  }
  world.bullets = keep;
}
