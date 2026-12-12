// sim.js — the game simulation. Pure data + math: no three.js, no DOM.
// The same module can later run inside a Cloudflare Durable Object as the authoritative server;
// clients would then send `cmd` objects and receive snapshots of `world`.
import { LEVEL, LEVELS, SPAWNS, KILL_Y, LEVEL_INDEX, setLevel, randomOtherLevel } from './level.js';
import { createProps, stepProps, propBoxes, rayProps, bulletHitProp, explodeProps, shoveProps } from './props.js';
import { UPGRADES, OFFER_SIZE, computeStats } from './upgrades.js';

export const TICK = 1 / 60;
export const LOSSES_PER_POWER = 2;
const ROUND_OVER_TIME = 2.2;
const GRAV = -28;
const JUMP = 11;
const HALF_W = 0.45;
export const HEIGHT = 1.6;
const BULLET_R = 0.16;
const REMOTE_TURN = 1.6; // Remote bullets turn at most ~90 degrees per second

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

// Direction to launch a projectile at `speed` under gravity `g` (positive number) so it lands on `to`.
// Uses the flatter arc; if the target is out of range, throws at 45 degrees toward it.
export function ballisticDir(from, to, speed, g) {
  const d = sub(to, from);
  const h = Math.hypot(d[0], d[2]);
  const flat = h > 1e-6 ? [d[0] / h, 0, d[2] / h] : [0, 0, -1];
  if (g < 1e-6) return norm(d);
  const v2 = speed * speed;
  const disc = v2 * v2 - g * (g * h * h + 2 * d[1] * v2);
  const ang = disc < 0 ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(disc)) / (g * h));
  return norm([flat[0] * Math.cos(ang), Math.sin(ang), flat[2] * Math.cos(ang)]);
}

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

export function playerBox(p, pad = 0) {
  const s = p.stats.scale, hw = HALF_W * s + pad;
  return { min: [p.pos[0] - hw, p.pos[1] - pad, p.pos[2] - hw], max: [p.pos[0] + hw, p.pos[1] + HEIGHT * s + pad, p.pos[2] + hw] };
}
export function playerCenter(p) { return [p.pos[0], p.pos[1] + 1.15 * p.stats.scale, p.pos[2]]; }
export function eyePos(p) { return [p.pos[0], p.pos[1] + 1.35 * p.stats.scale, p.pos[2]]; }

// Gun tip, matching the character model (right shoulder + arm/gun length along the aim).
export function muzzlePos(p) {
  const s = p.stats.scale;
  const shoulder = add(add(p.pos, mul(rightOf(p.yaw), 0.5 * s)), [0, 1.2 * s, 0]);
  return add(shoulder, mul(lookDir(p.yaw, p.pitch), 1.1 * s));
}

// ---------- world ----------
export function createWorld() {
  return {
    time: 0, players: new Map(), bullets: [], events: [], nextBullet: 1,
    // round flow: 'playing' -> 'roundOver' (short pause) -> 'picking' (if anyone earned a power) -> next round
    // diagnostic mode: human players may pick any power, after every loss
    diagnostic: false,
    phase: 'playing', phaseT: 0, round: 1, level: LEVEL_INDEX, lastWinner: null,
    props: createProps(LEVELS[LEVEL_INDEX]),
  };
}

export function addPlayer(world, id, { name, color, bot = false, spawn = 0 }) {
  const p = {
    id, name, color, bot, spawn,
    pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0,
    onGround: false, airJumps: 0, upgrades: {}, stats: computeStats({}),
    hp: 100, ammo: 3, fireT: 0, fireBuf: 0, reloadT: 0,
    blockT: 0, blockCd: 0, empowered: false, tasteT: 0,
    dead: false, awaitingUpgrade: false, offer: [], botPickT: 0,
    dots: [], kills: 0, deaths: 0, wins: 0, losses: 0, moving: 0,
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
  p.blockT = 0;
  p.blockCd = 0;
  p.empowered = false;
  p.tasteT = 0;
  p.dead = false;
  p.awaitingUpgrade = false;
  p.offer = [];
  p.dots = [];
  world.events.push({ type: 'spawn', id: p.id, pos: [...p.pos] });
}

function makeOffer() {
  const pool = UPGRADES.map((u) => u.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, OFFER_SIZE);
}

export function chooseUpgrade(world, id, upId) {
  const p = world.players.get(id);
  if (!p || !p.awaitingUpgrade || !p.offer.includes(upId)) return false;
  p.upgrades[upId] = (p.upgrades[upId] || 0) + 1;
  p.awaitingUpgrade = false;
  p.offer = [];
  world.events.push({ type: 'upgrade', id, upgrade: upId });
  return true;
}

function endRound(world) {
  const alive = [...world.players.values()].filter((p) => !p.dead);
  const winner = alive.length === 1 ? alive[0] : null;
  world.lastWinner = winner ? winner.id : null;
  if (winner) winner.wins++;
  const earned = [];
  for (const p of world.players.values()) {
    if (p === winner) continue;
    p.losses++;
    const diag = world.diagnostic && !p.bot;
    if (diag || p.losses % LOSSES_PER_POWER === 0) {
      p.awaitingUpgrade = true;
      p.offer = diag ? UPGRADES.map((u) => u.id) : makeOffer();
      p.botPickT = 1.6;
      earned.push(p.id);
    }
  }
  world.phase = 'roundOver';
  world.phaseT = ROUND_OVER_TIME;
  world.events.push({ type: 'roundEnd', winner: world.lastWinner, earned, round: world.round });
}

export function startRoundOn(world, idx) {
  startRound(world, idx);
}

function startRound(world, forced) {
  const next = forced ?? randomOtherLevel(world.level);
  setLevel(next);
  world.level = next;
  world.round++;
  world.bullets = [];
  world.props = createProps(LEVELS[next]);
  world.phase = 'playing';
  for (const p of world.players.values()) respawn(world, p);
  world.events.push({ type: 'roundStart', round: world.round, level: next });
}

export function damage(world, target, amount, srcId, { poison = false, pos = null } = {}) {
  if (target.dead || amount <= 0) return;
  if (!poison && target.stats.flags.decay) {
    // Decay: take the hit as damage over 4 seconds instead
    target.dots.push({ src: srcId, dps: amount / 4, t: 4 });
    world.events.push({ type: 'dotHit', id: target.id, by: srcId, pos: pos || playerCenter(target) });
    return;
  }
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
  p.deaths++;
  p.dots = [];
  const killer = world.players.get(byId);
  if (killer && killer.id !== p.id) killer.kills++;
  world.events.push({ type: 'death', id: p.id, by: byId, pos: [...p.pos], vel: [...p.vel] });
}

// cmd = { mx, mz, jump, fire (held), firePressed, block, reload, yaw, pitch, aim:[x,y,z] unit vector }
export function step(world, cmds, dt = TICK) {
  world.time += dt;
  if (world.phase === 'picking') {
    for (const p of world.players.values()) {
      if (p.bot && p.awaitingUpgrade && (p.botPickT -= dt) <= 0) {
        chooseUpgrade(world, p.id, p.offer[Math.floor(Math.random() * p.offer.length)]);
      }
    }
    if (![...world.players.values()].some((p) => p.awaitingUpgrade)) startRound(world);
    return;
  }
  for (const p of world.players.values()) {
    if (!p.dead) stepPlayer(world, p, cmds.get(p.id) || {}, dt);
  }
  stepProps(world, dt);
  stepBullets(world, dt);
  if (world.phase === 'playing' && world.players.size > 1) {
    const alive = [...world.players.values()].filter((p) => !p.dead).length;
    if (alive <= 1) endRound(world);
  } else if (world.phase === 'roundOver' && (world.phaseT -= dt) <= 0) {
    if ([...world.players.values()].some((p) => p.awaitingUpgrade)) world.phase = 'picking';
    else startRound(world);
  }
}

function stepPlayer(world, p, cmd, dt) {
  const st = p.stats;
  if (cmd.yaw !== undefined) p.yaw = cmd.yaw;
  if (cmd.pitch !== undefined) p.pitch = Math.max(-1.45, Math.min(1.565, cmd.pitch));

  // movement
  const f = forwardOf(p.yaw), r = rightOf(p.yaw);
  let wish = add(mul(f, cmd.mz || 0), mul(r, cmd.mx || 0));
  const wl = Math.hypot(wish[0], wish[2]);
  if (wl > 1) wish = mul(wish, 1 / wl);
  const k = Math.min(1, (p.onGround ? 14 : 3) * dt);
  let move = st.move;
  p.tasteT = Math.max(0, p.tasteT - dt);
  if (p.tasteT > 0) move *= 1.5;
  if (st.flags.chase && wl > 0.1) {
    const foe = nearestEnemy(world, p);
    if (foe) {
      const to = norm([foe.pos[0] - p.pos[0], 0, foe.pos[2] - p.pos[2]]);
      if (dot(norm(wish), to) > 0.5) move *= 1 + 0.6 * st.flags.chase;
    }
  }
  p.vel[0] += (wish[0] * move - p.vel[0]) * k;
  p.vel[2] += (wish[2] * move - p.vel[2]) * k;
  if (p.onGround) p.airJumps = st.airJumps || 0;
  if (cmd.jump) {
    if (p.onGround) { p.vel[1] = JUMP; p.onGround = false; world.events.push({ type: 'jump', id: p.id }); }
    else if (cmd.jumpPressed && p.airJumps > 0) { p.airJumps--; p.vel[1] = JUMP * 0.9; world.events.push({ type: 'jump', id: p.id, air: true }); }
  }
  p.vel[1] += GRAV * dt;
  moveAndCollide(p, dt, LEVEL.concat(propBoxes(world)));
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

  // block
  p.blockT = Math.max(0, p.blockT - dt);
  p.blockCd = Math.max(0, p.blockCd - dt);
  if (cmd.block && p.blockCd <= 0) {
    p.blockT = st.blockTime;
    p.blockCd = st.blockCooldown;
    world.events.push({ type: 'block', id: p.id });
    blockEffects(world, p);
  }

  // Remote: while fire is held, mouse movement steers every one of your bullets in flight
  if (st.remote && cmd.fire && cmd.steer && (cmd.steer[0] || cmd.steer[1])) {
    // gentle banking: cap how fast a bullet can turn (radians per second)
    const maxTurn = REMOTE_TURN * dt;
    const mag = Math.hypot(cmd.steer[0], cmd.steer[1]);
    const k = mag > maxTurn ? maxTurn / mag : 1;
    const sy = cmd.steer[0] * k, sp2 = cmd.steer[1] * k;
    for (const b of world.bullets) {
      if (b.owner !== p.id || !b.remote) continue;
      const sp = len(b.vel);
      let yaw = Math.atan2(-b.vel[0], -b.vel[2]);
      let pitch = Math.asin(Math.max(-1, Math.min(1, b.vel[1] / (sp || 1))));
      yaw += sy;
      pitch = Math.max(-1.4, Math.min(1.4, pitch + sp2));
      b.vel = mul(lookDir(yaw, pitch), sp);
    }
  }

  // weapon: semi-auto (one shot per click) unless you have Machine Gun
  p.fireT -= dt;
  p.fireBuf = cmd.firePressed ? 0.2 : Math.max(0, p.fireBuf - dt);
  if (p.reloadT > 0) {
    p.reloadT -= dt;
    if (p.reloadT <= 0) { p.reloadT = 0; p.ammo = st.mag; }
  } else if (cmd.reload && p.ammo < st.mag) {
    p.reloadT = st.reload;
    world.events.push({ type: 'reload', id: p.id });
  }
  const wantFire = st.auto ? cmd.fire || p.fireBuf > 0 : p.fireBuf > 0;
  if (wantFire && p.fireT <= 0 && p.reloadT <= 0 && p.ammo > 0) {
    p.fireT = st.fireInterval;
    p.fireBuf = 0;
    p.ammo--;
    const aim = cmd.aim ? norm(cmd.aim) : lookDir(p.yaw, p.pitch);
    const pos = muzzlePos(p);
    const emp = p.empowered;
    p.empowered = false;
    const rr = rightOf(p.yaw);
    for (let i = 0; i < st.pellets; i++) {
      let dir = aim;
      if (st.spread) {
        const fan = st.pellets > 1 ? (i - (st.pellets - 1) / 2) * st.spread : 0;
        const j = () => (Math.random() - 0.5) * st.spread;
        dir = norm(add(add(aim, mul(rr, fan + j())), [0, j(), 0]));
      }
      spawnBullet(world, p, pos, dir, emp);
    }
    world.events.push({ type: 'shot', id: p.id, pos });
    if (p.ammo === 0) { p.reloadT = st.reload; world.events.push({ type: 'reload', id: p.id }); }
  }
}

function spawnBullet(world, p, pos, dir, empowered = false) {
  const st = p.stats;
  const speed = st.bulletSpeed * (empowered ? 1.5 : 1);
  world.bullets.push({
    id: world.nextBullet++, owner: p.id, pos: [...pos], vel: mul(dir, speed), age: 0, life: 4,
    speed, gravity: st.bulletGravity * (st.remote ? 0.25 : 1), remote: st.remote, size: st.bulletSize * (empowered ? 1.5 : 1),
    bounces: st.bounces, bounced: 0, dmg: st.bulletDmg * (empowered ? 2 : 1),
    growDmg: st.growDmg, growSize: st.growSize, trickster: st.trickster, seek: st.seek, homing: st.homing,
    explodeRadius: st.explodeRadius, explodeFrac: st.explodeFrac, dotTime: st.dotTime,
    kind: st.explodeRadius ? 'explosive' : st.dotTime ? 'parasite' : st.growDmg ? 'grow' : st.bounces ? 'bouncy' : 'plain',
  });
}

function nearestEnemy(world, p, maxD = Infinity) {
  let best = null, bd = maxD;
  for (const o of world.players.values()) {
    if (o.dead || o.id === p.id) continue;
    const d = len(sub(o.pos, p.pos));
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

function blockEffects(world, p) {
  const fl = p.stats.flags;
  if (fl.tactical) { p.ammo = p.stats.mag; p.reloadT = 0; }
  if (fl.empower) p.empowered = true;
  if (fl.teleport) {
    // 5 standard character widths straight ahead, ignoring anything in the way
    world.events.push({ type: 'teleport', id: p.id, from: [...p.pos] });
    p.pos = add(p.pos, mul(forwardOf(p.yaw), 5 * HALF_W * 2));
    // if we land inside something, pop up onto it
    const box = playerBox(p);
    let top = null;
    for (const b of LEVEL.concat(propBoxes(world))) {
      if (box.min[0] < b.max[0] && box.max[0] > b.min[0] && box.min[1] < b.max[1] && box.max[1] > b.min[1] && box.min[2] < b.max[2] && box.max[2] > b.min[2]) top = Math.max(top ?? -Infinity, b.max[1]);
    }
    if (top !== null) { p.pos[1] = top; p.vel[1] = Math.max(0, p.vel[1]); }
  }
  for (const o of world.players.values()) {
    if (o.dead || o.id === p.id) continue;
    const off = sub(playerCenter(o), playerCenter(p));
    const d = len(off);
    if (fl.shockwave && d < 7) o.vel = add(o.vel, add(mul(norm(off), 14 * fl.shockwave), [0, 7, 0]));
    if (fl.overpower && d < 5) damage(world, o, p.stats.maxHp * 0.15 * fl.overpower, p.id);
  }
  if (fl.shockwave) shoveProps(world, playerCenter(p), 7, 80 * fl.shockwave);
  if (fl.shockwave || fl.overpower) world.events.push({ type: 'blockwave', id: p.id, pos: playerCenter(p), r: fl.shockwave ? 7 : 5 });
}

// Rewards for landing a bullet (Scavenger, Refresh, Taste of Blood).
function onBulletHit(world, ownerId) {
  const o = world.players.get(ownerId);
  if (!o || o.dead) return;
  const fl = o.stats.flags;
  if (fl.scavenger) {
    o.ammo = Math.min(o.stats.mag, o.ammo + fl.scavenger);
    if (o.reloadT > 0 && o.ammo > 0) o.reloadT = 0;
  }
  if (fl.refresh) o.blockCd = 0;
  if (fl.taste) o.tasteT = 3;
}

function moveAndCollide(p, dt, solids) {
  const s = p.stats.scale, hw = HALF_W * s, h = HEIGHT * s;
  p.onGround = false;
  for (const axis of [1, 0, 2]) {
    const dv = p.vel[axis] * dt;
    if (!dv) continue;
    p.pos[axis] += dv;
    for (const b of solids) {
      const min = [p.pos[0] - hw, p.pos[1], p.pos[2] - hw];
      const max = [p.pos[0] + hw, p.pos[1] + h, p.pos[2] + hw];
      if (min[0] >= b.max[0] || max[0] <= b.min[0] || min[1] >= b.max[1] || max[1] <= b.min[1] || min[2] >= b.max[2] || max[2] <= b.min[2]) continue;
      // loose physics props: you can land on them, and walking into them shoves them instead of stopping you
      if (b.yOnly && (axis !== 1 || dv > 0 || p.pos[1] - dv < b.max[1] - 0.3)) continue;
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
  explodeProps(world, at, b.explodeRadius, bulletDamage(b));
  for (const t of world.players.values()) {
    if (t.dead || t.blockT > 0) continue; // your own blast hurts you too
    const c = playerCenter(t);
    const d = len(sub(c, at));
    if (d > b.explodeRadius + 0.5 * t.stats.scale) continue;
    const fall = 1 - 0.5 * Math.min(1, d / b.explodeRadius);
    const push = norm(sub(c, at));
    t.vel = add(t.vel, add(mul(push, 7), [0, 4, 0]));
    damage(world, t, bulletDamage(b) * b.explodeFrac * fall, b.owner, { pos: c });
  }
}

// Blocked: the bullet now belongs to the blocker and is thrown back on an arc that lands on the shooter.
function deflect(world, b, blocker, at) {
  const src = world.players.get(b.owner);
  const from = add(at, mul(norm(sub(at, playerCenter(blocker))), 0.3));
  const speed = Math.max(b.speed, len(b.vel));
  let dir;
  if (src && !src.dead) dir = ballisticDir(from, playerCenter(src), speed, b.gravity);
  else dir = norm(mul(b.vel, -1));
  b.owner = blocker.id;
  b.clear = false;
  b.pos = from;
  b.vel = mul(dir, speed);
  world.events.push({ type: 'deflect', id: blocker.id, pos: at });
}

// Every shot can hit the player who fired it (homing, bounces, or just falling back down),
// once it has left the shooter's own body, so it can't pop them at the muzzle.
const canHitOwner = (b) => b.clear;
// Homing only sees what's in a cone in front of the bullet.
const HOMING_CONE = Math.cos(50 * Math.PI / 180);

export const bulletScale = (b) => b.size * Math.min(16, 1 + b.growSize * b.age);
const bulletRadius = (b) => BULLET_R * bulletScale(b);
export const bulletDamage = (b) => b.dmg * (1 + b.growDmg * b.age) * (1 + b.trickster * b.bounced);

function stepBullets(world, dt) {
  const keep = [];
  for (const b of world.bullets) {
    b.life -= dt;
    b.age += dt;
    b.vel[1] -= b.gravity * dt;
    if (!b.clear) {
      const o = world.players.get(b.owner);
      const bx = o && playerBox(o, bulletRadius(b) + 0.05);
      if (!bx || b.pos.some((v, i) => v < bx.min[i] || v > bx.max[i])) b.clear = true;
    }
    // Homing / Target Bounce: steer toward the closest player inside the bullet's forward vision cone
    // that it has a clear line to. The shooter counts too, once the shot turns or falls back toward them.
    const turn = (b.homing || 0) + (b.seek && b.bounced > 0 ? b.seek : 0);
    if (turn) {
      let best = null, bd = 40;
      const fwd = norm(b.vel);
      for (const p of world.players.values()) {
        if (p.dead || (p.id === b.owner && !canHitOwner(b))) continue;
        const to = sub(playerCenter(p), b.pos);
        const d = len(to);
        if (d >= bd) continue;
        const dir = norm(to);
        if (dot(fwd, dir) < HOMING_CONE) continue; // outside its cone of vision
        if (raycastLevel(b.pos, dir, d) || rayProps(world, b.pos, dir, d)) continue; // can't see them
        bd = d;
        best = p;
      }
      if (best) {
        const sp = len(b.vel);
        const want = norm(sub(playerCenter(best), b.pos));
        const cur = norm(b.vel);
        // turn at up to `turn` radians per second toward the target
        const c = Math.max(-1, Math.min(1, dot(cur, want)));
        const ang = Math.acos(c);
        const step = Math.min(ang, turn * dt);
        if (ang > 1e-4) {
          const perp = norm(sub(want, mul(cur, c)));
          b.vel = mul(norm(add(mul(cur, Math.cos(step)), mul(perp, Math.sin(step)))), sp);
        }
      }
    }
    let remaining = len(b.vel) * dt;
    let alive = b.life > 0;
    let guard = 3;
    while (alive && remaining > 1e-4 && guard-- > 0) {
      const dir = norm(b.vel);
      const rad = bulletRadius(b);
      // nearest player hit (box grown by bullet radius)
      let hitP = null, tP = remaining;
      for (const p of world.players.values()) {
        if (p.dead || (p.id === b.owner && !canHitOwner(b))) continue;
        const bx = playerBox(p, rad);
        const h = rayBox(b.pos, dir, remaining, bx.min, bx.max);
        if (h && h.t < tP) { tP = h.t; hitP = p; }
      }
      let hitW = raycastLevel(b.pos, dir, remaining);
      const hitPr = rayProps(world, b.pos, dir, remaining);
      if (hitPr && (!hitW || hitPr.t < hitW.t)) hitW = hitPr;
      if (hitP && (!hitW || tP <= hitW.t)) {
        const at = add(b.pos, mul(dir, tP));
        if (hitP.blockT > 0) {
          deflect(world, b, hitP, at);
          remaining = 0;
          continue;
        }
        const dmg = bulletDamage(b);
        if (b.dotTime) {
          hitP.dots.push({ src: b.owner, dps: dmg / b.dotTime, t: b.dotTime });
          world.events.push({ type: 'dotHit', id: hitP.id, by: b.owner, pos: at });
        } else damage(world, hitP, dmg, b.owner, { pos: at });
        onBulletHit(world, b.owner);
        if (b.explodeRadius) explode(world, b, at);
        alive = false;
      } else if (hitW) {
        const at = add(b.pos, mul(dir, hitW.t));
        if (hitW.item || hitW.part) bulletHitProp(world, hitW, bulletDamage(b), dir);
        if (b.explodeRadius) explode(world, b, at);
        if (hitW.part === 'pin') {
          world.events.push({ type: 'impact', pos: at, n: [0, 1, 0], kind: b.kind });
          alive = false;
        } else if (b.bounces > 0) {
          b.bounces--;
          b.bounced++;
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
