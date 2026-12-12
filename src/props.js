// props.js — physics obstacles, simulated with cannon-es (pure JS, so a server can run it too).
//   column / crate: real rigid bodies. Shots and blasts push them; they tip, tumble and fall off edges.
//   ball:  wrecking ball on a chain (distance constraint), held aside by a pin (10 HP).
//          Shoot the pin and it swings freely, smashing players, props and walls.
//   wall:  a grid of static pieces with 50 HP. Cracks show damage; at 0 every piece turns into
//          a loose rigid body and the wall bursts apart.
// Players are not physics bodies in the game rules, but each gets a kinematic box in the
// physics world so they shove props around when they walk into them.
import * as CANNON from '../vendor/cannon-es.js';
import { damage, rayBox, playerBox, playerCenter, vec } from './sim.js';

const G = { STATIC: 1, DYN: 2, PLAYER: 4, FRAG: 8, BALL: 16, WALL: 32 };
const MASK = {
  STATIC: G.DYN | G.FRAG | G.BALL,
  DYN: G.STATIC | G.DYN | G.PLAYER | G.FRAG | G.BALL | G.WALL,
  PLAYER: G.DYN | G.FRAG,
  FRAG: G.STATIC | G.DYN | G.PLAYER | G.FRAG | G.BALL | G.WALL,
  BALL: G.STATIC | G.DYN | G.FRAG | G.WALL,
  WALL: G.DYN | G.FRAG | G.BALL,
};
const PIN = 0.6;
const WALL_HP = 50;
const IMPULSE = 0.2; // bullet damage -> impulse, scaled by sqrt(mass) so light things fly and heavy things tip
const V = (a) => new CANNON.Vec3(a[0], a[1], a[2]);
const A = (v) => [v.x, v.y, v.z];

function boxBody(c, half, mass, group, mask) {
  const b = new CANNON.Body({ mass, shape: new CANNON.Box(new CANNON.Vec3(...half)), position: V(c) });
  b.collisionFilterGroup = group;
  b.collisionFilterMask = mask;
  return b;
}

// Build the physics world for a level. Returns world.props.
export function createProps(level) {
  const cw = new CANNON.World({ gravity: new CANNON.Vec3(0, -28, 0) });
  cw.broadphase = new CANNON.SAPBroadphase(cw);
  cw.allowSleep = true;
  cw.solver.iterations = 12;
  cw.defaultContactMaterial.friction = 0.5;
  cw.defaultContactMaterial.restitution = 0.05;

  for (const b of level.boxes) cw.addBody(boxBody(b.c, b.s.map((v) => v / 2), 0, G.STATIC, MASK.STATIC));

  const items = [];
  const pending = [];
  let id = 0;
  for (const d of level.props || []) {
    if (d.type === 'column' || d.type === 'crate') {
      const size = d.type === 'column' ? [d.w || 1, d.h || 4, d.w || 1] : [1.2, 1.2, 1.2];
      const mass = d.type === 'column' ? 30 : 6;
      const body = boxBody([d.pos[0], d.pos[1] + size[1] / 2, d.pos[2]], size.map((v) => v / 2), mass, G.DYN, MASK.DYN);
      body.sleepSpeedLimit = 0.15;
      body.angularDamping = 0.15;
      body.sleep();
      const it = { id: id++, type: d.type, size, body, mass, hitCd: {} };
      body.userData = { item: it };
      cw.addBody(body);
      items.push(it);
    } else if (d.type === 'ball') {
      const axis = d.axis === 'z' ? [0, 0, 1] : [1, 0, 0];
      const r = d.r || 1;
      const held = [
        d.anchor[0] + axis[0] * Math.sin(d.start) * d.len,
        d.anchor[1] - Math.cos(d.start) * d.len,
        d.anchor[2] + axis[2] * Math.sin(d.start) * d.len,
      ];
      const offset = vec.mul(axis, Math.sign(d.start) * (r + PIN / 2 + 0.1));
      const pinPos = vec.add(held, offset);
      const body = new CANNON.Body({ mass: 150, shape: new CANNON.Sphere(r), position: V(held), linearDamping: 0.01, angularDamping: 0.1 });
      body.collisionFilterGroup = G.BALL;
      body.collisionFilterMask = MASK.BALL;
      body.allowSleep = false;
      const anchorBody = new CANNON.Body({ mass: 0, position: V(d.anchor) });
      const pinBody = new CANNON.Body({ mass: 0, position: V(pinPos) });
      cw.addBody(body);
      cw.addBody(anchorBody);
      cw.addBody(pinBody);
      cw.addConstraint(new CANNON.DistanceConstraint(body, anchorBody, d.len));
      const pinC = new CANNON.PointToPointConstraint(body, V(offset), pinBody, new CANNON.Vec3());
      cw.addConstraint(pinC);
      const it = { id: id++, type: 'ball', r, anchor: [...d.anchor], len: d.len, body, held: true, pinHp: 10, pin: pinPos, pinC, hitCd: {} };
      body.userData = { item: it };
      body.addEventListener('collide', (e) => {
        const o = e.body.userData;
        const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (o && o.wall && speed > 3) pending.push({ kind: 'wallHit', wall: o.wall, amount: speed * 8, at: A(body.position), dir: A(body.velocity) });
      });
      items.push(it);
    }
  }
  for (const w of level.walls || []) {
    const nx = Math.max(1, Math.round(w.s[0] / 1)), ny = Math.max(1, Math.round(w.s[1] / 0.85)), nz = Math.max(1, Math.round(w.s[2] / 1));
    const ps = [w.s[0] / nx, w.s[1] / ny, w.s[2] / nz];
    const it = { id: id++, type: 'wall', hp: WALL_HP, intact: true, c: [...w.c], s: [...w.s], color: w.color || '#ffd8a8', pieces: [], ps,
      min: vec.sub(w.c, vec.mul(w.s, 0.5)), max: vec.add(w.c, vec.mul(w.s, 0.5)) };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const c = [it.min[0] + ps[0] * (i + 0.5), it.min[1] + ps[1] * (j + 0.5), it.min[2] + ps[2] * (k + 0.5)];
      const body = boxBody(c, ps.map((v) => v / 2), 0, G.WALL, MASK.WALL);
      body.userData = { wall: it };
      cw.addBody(body);
      it.pieces.push({ body });
    }
    items.push(it);
  }
  const props = { cw, items, pending, players: new Map() };
  return props;
}

// ---------- queries used by the sim ----------

// Boxes players collide with: intact walls (fully solid) and loose bodies you can stand on (yOnly).
export function propBoxes(world) {
  const out = [];
  for (const it of world.props.items) {
    if (it.type === 'wall') {
      if (it.intact) out.push({ min: it.min, max: it.max });
      else for (const pc of it.pieces) if (pc.body.world) out.push(aabbOf(pc.body, true));
    } else if (it.type !== 'ball' && it.body.world) out.push(aabbOf(it.body, true));
  }
  return out;
}
function aabbOf(body, yOnly) {
  body.updateAABB();
  return { min: A(body.aabb.lowerBound), max: A(body.aabb.upperBound), yOnly };
}

// Nearest prop surface along a ray: { t, n, item, part, point } or null.
const _res = new CANNON.RaycastResult();
export function rayProps(world, o, d, maxT) {
  let best = null;
  _res.reset();
  const to = vec.add(o, vec.mul(d, maxT));
  world.props.cw.raycastClosest(V(o), V(to), { collisionFilterMask: G.DYN | G.FRAG | G.BALL | G.WALL, skipBackfaces: true }, _res);
  if (_res.hasHit) {
    const ud = _res.body.userData || {};
    best = { t: _res.distance, n: A(_res.hitNormalWorld), point: A(_res.hitPointWorld), body: _res.body, item: ud.item || ud.wall, part: ud.wall ? 'wall' : 'body' };
  }
  for (const it of world.props.items) {
    if (it.type !== 'ball' || !it.held) continue;
    const h = rayBox(o, d, maxT, vec.sub(it.pin, [PIN / 2, PIN / 2, PIN / 2]), vec.add(it.pin, [PIN / 2, PIN / 2, PIN / 2]));
    if (h && (!best || h.t < best.t)) best = { ...h, item: it, part: 'pin', point: vec.add(o, vec.mul(d, h.t)) };
  }
  return best;
}

// ---------- effects on props ----------
function damageWall(world, w, amount, at, dir) {
  if (!w.intact) return;
  w.hp -= amount;
  world.events.push({ type: 'wallHit', id: w.id, pos: at });
  if (w.hp > 0) return;
  w.intact = false;
  world.events.push({ type: 'wallBreak', id: w.id, pos: at });
  const push = vec.norm([dir[0], 0, dir[2]]);
  for (const pc of w.pieces) {
    const b = pc.body;
    b.type = CANNON.Body.DYNAMIC;
    b.mass = 3;
    b.updateMassProperties();
    b.collisionFilterGroup = G.FRAG;
    b.collisionFilterMask = MASK.FRAG;
    b.wakeUp();
    const off = vec.sub(A(b.position), at);
    const fall = Math.max(0.2, 1 - vec.len(off) / 4);
    const imp = vec.add(vec.mul(push, 9 * fall), vec.add(vec.mul(vec.norm(off), 4 * fall), [0, 3, 0]));
    b.applyImpulse(V(imp), new CANNON.Vec3());
    b.userData = { item: { type: 'frag', mass: 3, hitCd: {} } };
  }
}

function hitPin(world, b, amount) {
  if (!b.held) return;
  b.pinHp -= amount;
  world.events.push({ type: 'pinHit', id: b.id, pos: [...b.pin] });
  if (b.pinHp <= 0) {
    b.held = false;
    world.props.cw.removeConstraint(b.pinC);
    world.events.push({ type: 'pinBreak', id: b.id, pos: [...b.pin] });
  }
}

function push(body, imp, at) {
  if (body.type !== CANNON.Body.DYNAMIC) return;
  body.wakeUp();
  body.applyImpulse(V(imp), V(vec.sub(at, A(body.position)))); // point is relative to the centre
}

// A bullet hit a prop.
export function bulletHitProp(world, hit, dmg, dir) {
  if (hit.part === 'pin') hitPin(world, hit.item, dmg);
  else if (hit.part === 'wall') damageWall(world, hit.item, dmg, hit.point, dir);
  else push(hit.body, vec.mul(dir, dmg * IMPULSE * Math.sqrt(hit.body.mass)), hit.point);
}

function forEachBody(world, fn) {
  for (const b of world.props.cw.bodies) if (b.type === CANNON.Body.DYNAMIC && b.userData) fn(b);
}

export function explodeProps(world, at, r, dmg) {
  forEachBody(world, (b) => {
    const off = vec.sub(A(b.position), at);
    const d = vec.len(off);
    if (d < r + 1) push(b, vec.mul(vec.add(vec.norm(off), [0, 0.4, 0]), dmg * 0.4 * Math.sqrt(b.mass) * (1 - d / (r + 1))), at);
  });
  for (const it of world.props.items) {
    if (it.type === 'wall' && it.intact) {
      const q = [0, 1, 2].map((i) => Math.max(it.min[i], Math.min(at[i], it.max[i])));
      if (vec.len(vec.sub(q, at)) < r) damageWall(world, it, dmg, q, vec.sub(q, at));
    } else if (it.type === 'ball' && it.held && vec.len(vec.sub(it.pin, at)) < r + PIN) hitPin(world, it, dmg);
  }
}

export function shoveProps(world, at, r, amount) {
  forEachBody(world, (b) => {
    const off = vec.sub(A(b.position), at);
    const d = vec.len(off);
    if (d < r) push(b, vec.mul(vec.add(vec.norm(off), [0, 0.3, 0]), amount * 0.15 * Math.sqrt(b.mass)), A(b.position));
  });
}

// ---------- stepping ----------
export function stepProps(world, dt) {
  const P = world.props;
  // keep each player's kinematic pusher in sync
  for (const pl of world.players.values()) {
    let kb = P.players.get(pl.id);
    if (!kb) {
      kb = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, shape: new CANNON.Box(new CANNON.Vec3(0.45, 0.8, 0.45)) });
      kb.collisionFilterGroup = G.PLAYER;
      kb.collisionFilterMask = MASK.PLAYER;
      kb.userData = { player: pl.id };
      P.cw.addBody(kb);
      P.players.set(pl.id, kb);
      kb.addEventListener('collide', (e) => {
        const it = e.body.userData && e.body.userData.item;
        if (!it || !it.mass) return;
        const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
        // broken wall pieces are sharp: bumping into them hurts
        if (it.type === 'frag' && speed > 1) P.pending.push({ kind: 'shard', id: pl.id });
        if (speed > 4) P.pending.push({ kind: 'crush', id: pl.id, item: it, speed, vel: A(e.body.velocity) });
      });
    }
    const s = pl.stats.scale;
    if (kb.scale !== s) { kb.shapes[0].halfExtents.set(0.45 * s, 0.8 * s, 0.45 * s); kb.shapes[0].updateConvexPolyhedronRepresentation(); kb.updateBoundingRadius(); kb.scale = s; }
    if (pl.dead) { kb.position.set(0, -200, 0); kb.velocity.set(0, 0, 0); kb.aabbNeedsUpdate = true; continue; }
    kb.position.set(pl.pos[0], pl.pos[1] + 0.8 * s, pl.pos[2]);
    kb.velocity.set(pl.vel[0], pl.vel[1], pl.vel[2]);
    kb.aabbNeedsUpdate = true;
  }

  P.cw.step(dt);

  // things that happened during the step
  for (const ev of P.pending.splice(0)) {
    if (ev.kind === 'wallHit') damageWall(world, ev.wall, ev.amount, ev.at, ev.dir);
    else if (ev.kind === 'shard') {
      const pl = world.players.get(ev.id);
      if (!pl || pl.dead || (pl.shardCd || 0) > world.time) continue;
      pl.shardCd = world.time + 0.4;
      world.events.push({ type: 'crush', id: pl.id, pos: playerCenter(pl) });
      if (pl.blockT <= 0) damage(world, pl, 8, null, { pos: playerCenter(pl) });
    }
    else if (ev.kind === 'crush') {
      const pl = world.players.get(ev.id);
      const key = ev.id;
      if (!pl || pl.dead || (ev.item.hitCd[key] || 0) > world.time) continue;
      ev.item.hitCd[key] = world.time + 0.5;
      const dmg = Math.min(60, ev.speed * Math.sqrt(ev.item.mass) * 1.2 - 10);
      if (dmg <= 3) continue;
      pl.vel = vec.add(pl.vel, vec.add(vec.mul(ev.vel, 0.5), [0, 4, 0]));
      world.events.push({ type: 'crush', id: pl.id, pos: playerCenter(pl) });
      if (pl.blockT <= 0) damage(world, pl, dmg, null, { pos: playerCenter(pl) });
    }
  }

  for (const it of P.items) {
    if (it.type !== 'ball' || it.held) continue;
    // wrecking ball plows through players (they're not in its collision mask)
    const c = A(it.body.position), v = A(it.body.velocity), speed = vec.len(v);
    for (const pl of world.players.values()) {
      if (pl.dead || speed < 3 || (it.hitCd[pl.id] || 0) > world.time) continue;
      const pb = playerBox(pl);
      const q = [0, 1, 2].map((i) => Math.max(pb.min[i], Math.min(c[i], pb.max[i])));
      if (vec.len(vec.sub(q, c)) > it.r) continue;
      it.hitCd[pl.id] = world.time + 0.6;
      pl.vel = vec.add(pl.vel, vec.add(vec.mul(vec.norm(v), Math.min(18, speed * 1.2)), [0, 6, 0]));
      world.events.push({ type: 'ballHit', id: it.id, pos: q });
      if (pl.blockT <= 0) damage(world, pl, Math.min(70, speed * 5), null, { pos: q });
    }
  }

  // drop anything that fell out of the world
  for (const b of [...P.cw.bodies]) if (b.type === CANNON.Body.DYNAMIC && b.position.y < -40) P.cw.removeBody(b);
}
