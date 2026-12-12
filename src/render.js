// render.js — everything three.js. Reads the sim's world state, never changes it.
import * as THREE from 'three';
import { LEVEL, LEVELS, LEVEL_INDEX } from './level.js';
import { lookDir, rightOf, raycastLevel, bulletScale } from './sim.js';

export class Renderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fd8ff');
    this.scene.fog = new THREE.Fog('#8fd8ff', 45, 120);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
    this.camera.rotation.order = 'YXZ';
    this.chars = new Map();
    this.bullets = new Map();
    this.fx = [];
    this.firstPerson = false;
    this.buildWorld();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  buildWorld() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#ffffff', '#6a7fb0', 1.6));
    const sun = new THREE.DirectionalLight('#fff4d6', 2.2);
    sun.position.set(18, 30, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 90 });
    sun.shadow.bias = -0.0005;
    s.add(sun);

    this.levelGroup = new THREE.Group();
    s.add(this.levelGroup);
    this.loadLevel(LEVELS[LEVEL_INDEX]);

    // sea far below + blocky clouds for depth
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: '#3aa7e0' }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -30;
    s.add(sea);
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    const rnd = mulberry(7);
    for (let i = 0; i < 26; i++) {
      const g = new THREE.Group();
      const a = rnd() * Math.PI * 2, r = 45 + rnd() * 60;
      g.position.set(Math.cos(a) * r, 8 + rnd() * 22, Math.sin(a) * r);
      for (let j = 0; j < 3 + rnd() * 3; j++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(3 + rnd() * 5, 1.5 + rnd() * 2, 3 + rnd() * 4), cloudMat);
        c.position.set((rnd() - 0.5) * 7, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 4);
        g.add(c);
      }
      s.add(g);
    }
    // little floating decoration cubes
    const deco = [['#ffd447', -14, 6, -16], ['#ff6fa8', 15, 7, -14], ['#5cc8ff', -16, 5, 8], ['#5fd35f', 16, 4, 9]];
    this.decos = deco.map(([c, x, y, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), tileMaterial(c, 1, 1, false));
      m.position.set(x, y, z);
      m.castShadow = true;
      s.add(m);
      return m;
    });
  }

  loadLevel(level) {
    const g = this.levelGroup;
    for (const m of [...g.children]) {
      g.remove(m);
      m.geometry.dispose();
      for (const mat of [].concat(m.material)) { mat.map?.dispose(); mat.dispose(); }
    }
    for (const b of level.boxes) {
      const top = tileMaterial(b.top, b.s[0], b.s[2], b.crate);
      const sideX = tileMaterial(b.side, b.s[2], b.s[1], b.crate, true);
      const sideZ = tileMaterial(b.side, b.s[0], b.s[1], b.crate, true);
      const bottom = new THREE.MeshLambertMaterial({ color: shade(b.side, -0.3) });
      const m = new THREE.Mesh(new THREE.BoxGeometry(...b.s), [sideX, sideX, top, bottom, sideZ, sideZ]);
      m.position.set(...b.c);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    this.clearProps();
    this.scene.background.set(level.sky);
    this.scene.fog.color.set(level.sky);
  }

  clearProps() {
    for (const m of (this.propMeshes || new Map()).values()) this.scene.remove(m.root);
    this.propMeshes = new Map();
    this.propsRef = null;
  }

  makeProp(it) {
    const root = new THREE.Group();
    this.scene.add(root);
    if (it.type === 'column' || it.type === 'crate') {
      const body = new THREE.Group();
      if (it.type === 'column') {
        const [w, h] = it.size;
        const stone = tileMaterial('#f1ecff', w, h, false, true);
        const trim = new THREE.MeshLambertMaterial({ color: '#b9a8e8' });
        body.add(box(w * 0.85, h - 0.4, w * 0.85, stone));
        body.add(box(w, 0.2, w, trim, 0, -h / 2 + 0.1, 0));
        body.add(box(w, 0.2, w, trim, 0, h / 2 - 0.1, 0));
        for (const y of [-h / 4, 0, h / 4]) body.add(box(w * 0.9, 0.08, w * 0.9, trim, 0, y, 0));
      } else {
        body.add(box(...it.size, tileMaterial('#ffb347', 1, 1, true)));
      }
      body.traverse((o) => (o.receiveShadow = true));
      root.add(body);
      return { root, sync: () => copyBody(body, it.body) };
    }
    if (it.type === 'wall') {
      const mats = [0, 1, 2].map((lvl) => new THREE.MeshLambertMaterial({ map: crackTexture(it.color, lvl) }));
      const pieces = it.pieces.map((pc) => {
        const m = box(...it.ps, mats[0]);
        m.receiveShadow = true;
        root.add(m);
        return m;
      });
      return {
        root,
        sync: () => {
          const lvl = it.hp > 35 ? 0 : it.hp > 15 ? 1 : 2;
          it.pieces.forEach((pc, i) => {
            const m = pieces[i];
            m.visible = !!pc.body.world;
            m.material = it.intact ? mats[lvl] : mats[2];
            copyBody(m, pc.body);
          });
        },
      };
    }
    // wrecking ball
    const metal = new THREE.MeshLambertMaterial({ color: '#4a4a66' });
    const ballM = new THREE.Mesh(new THREE.SphereGeometry(it.r, 18, 14), new THREE.MeshLambertMaterial({ color: '#3a3a52' }));
    ballM.castShadow = true;
    ballM.add(new THREE.Mesh(new THREE.TorusGeometry(it.r, 0.07, 6, 24), new THREE.MeshLambertMaterial({ color: '#ffd447' })));
    root.add(ballM);
    const links = [];
    const n = Math.max(6, Math.round(it.len / 0.5));
    for (let i = 0; i < n; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.06), metal);
      l.castShadow = true;
      root.add(l);
      links.push(l);
    }
    const pin = box(0.6, 0.6, 0.6, new THREE.MeshLambertMaterial({ map: stripeTexture() }));
    const ropeMat = new THREE.MeshLambertMaterial({ color: '#c8a26b' });
    const ropeA = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 5), ropeMat);
    const ropeB = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 5), ropeMat);
    root.add(pin, ropeA, ropeB);
    return {
      root,
      sync: () => {
        const p = it.body.position;
        const c = [p.x, p.y, p.z];
        copyBody(ballM, it.body);
        const d = new THREE.Vector3(c[0] - it.anchor[0], c[1] - it.anchor[1], c[2] - it.anchor[2]).normalize();
        links.forEach((l, i) => {
          const t = (i + 0.5) / n;
          l.position.set(it.anchor[0] + (c[0] - it.anchor[0]) * t, it.anchor[1] + (c[1] - it.anchor[1]) * t, it.anchor[2] + (c[2] - it.anchor[2]) * t);
          l.quaternion.setFromUnitVectors(UP, d);
          l.rotateY(i % 2 ? Math.PI / 2 : 0);
        });
        pin.visible = ropeA.visible = ropeB.visible = it.held;
        if (it.held) {
          pin.position.set(...it.pin);
          between(ropeA, it.pin, c);
          between(ropeB, it.pin, [it.pin[0], it.anchor[1] + 0.1, it.pin[2]]);
        }
      },
    };
  }

  syncProps(world) {
    if (this.propsRef !== world.props) { this.clearProps(); this.propsRef = world.props; }
    for (const it of world.props.items) {
      let m = this.propMeshes.get(it.id);
      if (!m) { m = this.makeProp(it); this.propMeshes.set(it.id, m); }
      m.sync();
    }
  }

  ensureChar(p) {
    let c = this.chars.get(p.id);
    if (!c) {
      c = makeCharacter(p.color);
      this.scene.add(c.root);
      this.chars.set(p.id, c);
    }
    return c;
  }

  // ----- per-frame -----
  update(world, localId, view, dt) {
    const t = world.time;
    for (const d of this.decos) { d.rotation.y += dt * 0.6; d.position.y += Math.sin(t * 1.5 + d.position.x) * dt * 0.3; }

    for (const p of world.players.values()) {
      const c = this.ensureChar(p);
      c.root.visible = !p.dead;
      if (p.dead) continue;
      const isMe = p.id === localId;
      const yaw = isMe ? view.yaw : p.yaw;
      const pitch = isMe ? view.pitch : p.pitch;
      c.root.position.set(...p.pos);
      c.root.rotation.y = yaw;
      c.root.scale.setScalar(p.stats.scale);
      c.walk += p.moving * dt * 1.6;
      const swing = p.onGround ? Math.sin(c.walk) * Math.min(1, p.moving / 4) * 0.8 : 0.5;
      c.legL.rotation.x = swing;
      c.legR.rotation.x = p.onGround ? -swing : -0.3;
      c.armR.rotation.x = Math.PI / 2 + pitch;
      c.armL.rotation.x = Math.PI / 2 + pitch - 0.15;
      c.body.rotation.x = pitch * 0.15;
      c.shield.visible = p.blockT > 0;
      if (c.shield.visible) c.shield.material.opacity = 0.2 + 0.25 * Math.sin(world.time * 40) ** 2;
      c.flash = Math.max(0, c.flash - dt * 4);
      c.poison = p.dots.length > 0;
      for (const m of c.tintable) {
        m.emissive.set(c.poison ? '#3cff3c' : '#ff2a2a');
        m.emissiveIntensity = c.poison ? 0.25 + c.flash * 0.6 : c.flash * 0.9;
      }
      c.recoil = Math.max(0, c.recoil - dt * 8);
      c.gun.position.z = 0.0;
      c.gun.position.y = -0.5 + c.recoil * 0.12;
      const fp = isMe && this.firstPerson;
      c.body.visible = c.legL.visible = c.legR.visible = !fp;
      c.armL.visible = !fp;
    }

    this.syncProps(world);
    this.syncBullets(world);
    this.updateFx(dt);
  }

  updateCamera(world, me, view) {
    const cam = this.camera;
    cam.rotation.set(view.pitch, view.yaw, 0);
    if (!me) return;
    if (view.fly) {
      // Remote: chase camera right behind the bullet you're flying
      const b = view.fly, v = b.vel, sp = Math.hypot(v[0], v[1], v[2]) || 1;
      const back = 2.2 + 0.25 * bulletScale(b);
      const want = new THREE.Vector3(b.pos[0] - v[0] / sp * back, b.pos[1] - v[1] / sp * back + 0.6, b.pos[2] - v[2] / sp * back);
      if (!this.flying) cam.position.copy(want);
      else cam.position.lerp(want, 0.35);
      this.flying = true;
      cam.fov !== 80 && ((cam.fov = 80), cam.updateProjectionMatrix());
      cam.lookAt(b.pos[0] + v[0] / sp * 4, b.pos[1] + v[1] / sp * 4, b.pos[2] + v[2] / sp * 4);
      return;
    }
    this.flying = false;
    const s = me.stats.scale;
    const dir = lookDir(view.yaw, view.pitch);
    if (this.firstPerson) {
      const f = [Math.sin(view.yaw), Math.cos(view.yaw)];
      cam.position.set(me.pos[0] + f[0] * 0.45 * s, me.pos[1] + 1.45 * s, me.pos[2] + f[1] * 0.45 * s);
      cam.fov !== 75 && ((cam.fov = 75), cam.updateProjectionMatrix());
      return;
    }
    cam.fov !== 68 && ((cam.fov = 68), cam.updateProjectionMatrix());
    const r = rightOf(view.yaw);
    const pivot = [me.pos[0] + r[0] * 1.0 * s, me.pos[1] + 1.95 * s, me.pos[2] + r[2] * 1.0 * s];
    let dist = 4.4 * s;
    const back = [-dir[0], -dir[1], -dir[2]];
    const hit = raycastLevel(pivot, back, dist + 0.3);
    if (hit) dist = Math.max(0.4, hit.t - 0.3);
    cam.position.set(pivot[0] + back[0] * dist, pivot[1] + back[1] * dist, pivot[2] + back[2] * dist);
  }

  syncBullets(world) {
    const seen = new Set();
    for (const b of world.bullets) {
      seen.add(b.id);
      let m = this.bullets.get(b.id);
      if (!m) {
        m = new THREE.Mesh(BULLET_GEO, BULLET_MATS[b.kind] || BULLET_MATS.plain);
        this.scene.add(m);
        this.bullets.set(b.id, m);
      }
      m.scale.setScalar(bulletScale(b));
      m.position.set(...b.pos);
      m.lookAt(b.pos[0] + b.vel[0], b.pos[1] + b.vel[1], b.pos[2] + b.vel[2]);
    }
    for (const [id, m] of this.bullets) if (!seen.has(id)) { this.scene.remove(m); this.bullets.delete(id); }
  }

  // ----- effects driven by sim events -----
  onEvent(e, world) {
    if (e.type === 'hit') {
      const c = this.chars.get(e.id);
      if (c) c.flash = e.poison ? 0.3 : 1;
      if (!e.poison) this.burst(e.pos, '#ffffff', 5, 4, 0.12);
    } else if (e.type === 'shot') {
      const c = this.chars.get(e.id);
      if (c) c.recoil = 1;
      this.flash(e.pos);
    } else if (e.type === 'explosion') {
      this.boom(e.pos, e.r);
    } else if (e.type === 'impact') {
      this.burst(e.pos, KIND_COLOR[e.kind] || '#fff7c2', 4, 3, 0.1);
    } else if (e.type === 'bounce') {
      this.burst(e.pos, KIND_COLOR.bouncy, 3, 2.5, 0.08);
    } else if (e.type === 'death') {
      const p = world.players.get(e.id);
      this.shatter(e.pos, e.vel, p ? p.color : '#fff', p ? p.stats.scale : 1);
    } else if (e.type === 'dotHit') {
      const c = this.chars.get(e.id);
      if (c) c.flash = 0.6;
      this.burst(e.pos, '#8be04e', 6, 4, 0.12);
    } else if (e.type === 'teleport') {
      this.burst([e.from[0], e.from[1] + 1, e.from[2]], '#4cc9f0', 16, 6, 0.16);
    } else if (e.type === 'blockwave') {
      this.wave(e.pos, e.r);
    } else if (e.type === 'wallHit') {
      this.burst(e.pos, '#ffd8a8', 6, 4, 0.12);
    } else if (e.type === 'wallBreak') {
      this.burst(e.pos, '#ffd8a8', 24, 9, 0.2);
      this.burst(e.pos, '#bfb3a0', 14, 6, 0.3);
    } else if (e.type === 'crush') {
      this.burst(e.pos, '#ffffff', 10, 6, 0.16);
    } else if (e.type === 'pinHit') {
      this.burst(e.pos, '#ff5d73', 5, 3, 0.1);
    } else if (e.type === 'pinBreak') {
      this.burst(e.pos, '#ff5d73', 14, 7, 0.14);
      this.burst(e.pos, '#ffffff', 10, 6, 0.12);
    } else if (e.type === 'ballHit') {
      this.burst(e.pos, '#ffd447', 14, 8, 0.16);
    } else if (e.type === 'deflect') {
      this.burst(e.pos, '#bff3ff', 12, 7, 0.12);
    } else if (e.type === 'spawn') {
      this.burst([e.pos[0], e.pos[1] + 1, e.pos[2]], '#ffffff', 14, 5, 0.18);
    }
  }

  addFx(mesh, life, update) {
    this.scene.add(mesh);
    this.fx.push({ mesh, life, max: life, update });
  }

  updateFx(dt) {
    this.fx = this.fx.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) { this.scene.remove(f.mesh); return false; }
      f.update(f, dt);
      return true;
    });
  }

  flash(pos) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true }));
    m.position.set(...pos);
    this.addFx(m, 0.06, (f) => { m.material.opacity = f.life / f.max; });
  }

  boom(pos, r) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true }));
    m.position.set(...pos);
    this.addFx(m, 0.35, (f) => {
      const k = 1 - f.life / f.max;
      m.scale.setScalar(0.3 + k * r);
      m.material.opacity = 0.85 * (1 - k);
      m.material.color.set(k < 0.3 ? '#fff2a8' : '#ff7a2f');
    });
    this.burst(pos, '#ff7a2f', 16, 9, 0.22);
    this.burst(pos, '#4a4a4a', 8, 4, 0.28);
  }

  wave(pos, r) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: '#48cae4', transparent: true, depthWrite: false }));
    m.position.set(...pos);
    this.addFx(m, 0.35, (f) => {
      const k = 1 - f.life / f.max;
      m.scale.setScalar(0.5 + k * r);
      m.material.opacity = 0.5 * (1 - k);
    });
  }

  burst(pos, color, n, speed, size) {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(CUBE, mat);
      m.scale.setScalar(size);
      m.position.set(...pos);
      const v = [(Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed];
      this.addFx(m, 0.3 + Math.random() * 0.3, (f, dt) => {
        v[1] -= 18 * dt;
        m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt;
        m.scale.setScalar(size * (f.life / f.max));
      });
    }
  }

  shatter(pos, vel, color, s) {
    const mats = [new THREE.MeshLambertMaterial({ color }), new THREE.MeshLambertMaterial({ color: '#1d1b3a' })];
    const parts = [[0.9, 0.9, 0.9, 1.15], [0.07, 0.5, 0.07, 1.0], [0.07, 0.5, 0.07, 1.0], [0.07, 0.72, 0.07, 0.36], [0.07, 0.72, 0.07, 0.36]];
    parts.forEach(([w, h, d, y], i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * s, h * s, d * s), mats[i ? 1 : 0]);
      m.castShadow = true;
      m.position.set(pos[0], pos[1] + y * s, pos[2]);
      const v = [vel[0] * 0.5 + (Math.random() - 0.5) * 8, 5 + Math.random() * 6, vel[2] * 0.5 + (Math.random() - 0.5) * 8];
      const spin = [Math.random() * 10, Math.random() * 10, Math.random() * 10];
      this.addFx(m, 2.2, (f, dt) => {
        v[1] -= 25 * dt;
        m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt;
        m.rotation.x += spin[0] * dt; m.rotation.y += spin[1] * dt; m.rotation.z += spin[2] * dt;
        if (f.life < 0.4) m.scale.setScalar(f.life / 0.4);
      });
    });
    this.burst([pos[0], pos[1] + 1, pos[2]], color, 18, 10, 0.2);
  }

  // Project a world point to screen pixels (for name tags, damage numbers).
  project(p) {
    const v = new THREE.Vector3(...p).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind: v.z > 1 };
  }

  render() { this.renderer.render(this.scene, this.camera); }
}

// ---------- characters ----------
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

// Stretch a unit-height cylinder between two points.
function between(mesh, a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length() || 0.001;
  mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  mesh.scale.set(1, l, 1);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
}

function copyBody(mesh, body) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

// Wall texture with cracks: 0 = clean bricks, 1 = cracked, 2 = badly cracked.
const crackCache = new Map();
export function crackTexture(color, lvl) {
  const key = color + lvl;
  if (crackCache.has(key)) return crackCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = shade(color, -0.12);
  g.lineWidth = 2;
  for (let y = 0; y <= 64; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); }
  for (let y = 0; y < 64; y += 16) for (let x = (y / 16) % 2 ? 16 : 0; x < 64; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); }
  // base hairline cracks are always there so you can tell it's breakable
  const rnd = mulberry(11 + lvl);
  const cracks = [3, 7, 14][lvl];
  g.strokeStyle = '#3b2a2a';
  for (let i = 0; i < cracks; i++) {
    g.lineWidth = lvl === 2 ? 2.5 : 1.5;
    let x = rnd() * 64, y = rnd() * 64;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4 + lvl * 2; k++) { x += (rnd() - 0.5) * 16; y += (rnd() - 0.3) * 12; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  crackCache.set(key, t);
  return t;
}

let stripeTex;
export function stripeTexture() {
  if (stripeTex) return stripeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#ff3b55';
  for (let i = -32; i < 64; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 6, 0); g.lineTo(i - 26, 32); g.lineTo(i - 32, 32); g.fill(); }
  stripeTex = new THREE.CanvasTexture(c);
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  stripeTex.magFilter = THREE.NearestFilter;
  return stripeTex;
}
const BULLET_GEO = new THREE.SphereGeometry(0.18, 12, 10);
const KIND_COLOR = { plain: '#fff7c2', grow: '#ffd447', bouncy: '#3ec5ff', explosive: '#ff7a2f', parasite: '#8be04e' };
const BULLET_MATS = Object.fromEntries(Object.entries(KIND_COLOR).map(([k, c]) => [k, new THREE.MeshBasicMaterial({ color: c })]));

export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export function makeCharacter(color) {
  const main = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: shade(color, -0.3) });
  const stick = new THREE.MeshLambertMaterial({ color: '#1d1b3a' });
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const black = new THREE.MeshBasicMaterial({ color: '#1b1b2a' });
  const root = new THREE.Group();

  // one square body; the face is on the front (-Z)
  const body = new THREE.Group();
  body.position.set(0, 1.15, 0);
  body.add(box(0.9, 0.9, 0.9, main));
  for (const sx of [-0.18, 0.18]) {
    body.add(box(0.2, 0.24, 0.02, white, sx, 0.12, -0.455));
    body.add(box(0.09, 0.12, 0.02, black, sx + 0.03, 0.1, -0.47));
  }
  body.add(box(0.3, 0.05, 0.02, dark, 0, -0.14, -0.455)); // mouth
  root.add(body);

  const limb = (x, y, h) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(box(0.07, h, 0.07, stick, 0, -h / 2, 0));
    root.add(pivot);
    return pivot;
  };
  const legL = limb(-0.2, 0.72, 0.72);
  const legR = limb(0.2, 0.72, 0.72);
  const armL = limb(-0.47, 1.2, 0.5);
  const armR = limb(0.47, 1.2, 0.5);
  armL.rotation.z = -0.5;

  const gun = makeGun();
  gun.position.set(0, -0.5, 0);
  gun.rotation.x = -Math.PI / 2;
  armR.add(gun);

  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#bff3ff', transparent: true, opacity: 0.35, depthWrite: false }));
  shield.position.set(0, 0.9, 0);
  shield.scale.setScalar(1.15);
  shield.visible = false;
  root.add(shield);

  return { root, body, legL, legR, armL, armR, gun, shield, walk: 0, flash: 0, recoil: 0, tintable: [main, dark] };
}

// A chunky toy blaster: orange body, teal barrel, bubbly purple tank, yellow tip.
function makeGun() {
  const g = new THREE.Group();
  const orange = new THREE.MeshLambertMaterial({ color: '#ff9f1c' });
  const teal = new THREE.MeshLambertMaterial({ color: '#2ec4b6' });
  const purple = new THREE.MeshLambertMaterial({ color: '#9b5de5', transparent: true, opacity: 0.9 });
  const yellow = new THREE.MeshBasicMaterial({ color: '#ffe156' });
  g.add(box(0.2, 0.24, 0.42, orange, 0, 0.02, -0.12));
  g.add(box(0.12, 0.22, 0.12, teal, 0, -0.16, 0.02)); // grip
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 10), teal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, -0.46);
  g.add(barrel);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), yellow);
  tip.rotation.x = Math.PI / 2;
  tip.position.set(0, 0.04, -0.62);
  g.add(tip);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), purple);
  tank.position.set(0, 0.2, -0.08);
  g.add(tank);
  g.add(box(0.04, 0.1, 0.16, teal, 0, 0.18, -0.3)); // fin sight
  g.traverse((o) => (o.castShadow = true));
  return g;
}

// ---------- textures ----------
const texCache = new Map();
export function tileMaterial(color, w, h, crate, side = false) {
  const key = color + crate + side;
  let tex = texCache.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, 64, 64);
    if (crate) {
      g.strokeStyle = shade(color, -0.35);
      g.lineWidth = 6;
      g.strokeRect(3, 3, 58, 58);
      g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.moveTo(58, 6); g.lineTo(6, 58); g.stroke();
    } else if (side) {
      g.fillStyle = shade(color, -0.12);
      g.fillRect(0, 32, 64, 32);
      g.fillStyle = shade(color, 0.12);
      for (let i = 0; i < 6; i++) g.fillRect((i * 23) % 60, (i * 37) % 60, 6, 4);
    } else {
      g.fillStyle = shade(color, -0.08);
      g.fillRect(0, 0, 32, 32);
      g.fillRect(32, 32, 32, 32);
      g.fillStyle = shade(color, 0.18);
      g.fillRect(0, 0, 64, 3);
    }
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    texCache.set(key, tex);
  }
  const t = tex.clone();
  t.needsUpdate = true;
  const unit = crate ? Math.max(w, h) : 2;
  t.repeat.set(Math.max(1, w / unit), Math.max(1, h / unit));
  return new THREE.MeshLambertMaterial({ map: t });
}

export function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
