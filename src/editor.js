// editor.js — level editor. Works directly on the raw level format from level.js,
// so anything you build here plays exactly like the built-in levels.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { LEVELS_RAW, normalizeRaw, beamFor } from './level.js';
import { rayBox } from './sim.js';
import { tileMaterial, shade, crackTexture, stripeTexture, makeCharacter, box } from './render.js';

const $ = (id) => document.getElementById(id);
const SNAP = 0.5;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const STORE = 'corners.levels';

export const THEMES = {
  Grass: { top: '#5fd35f', side: '#c88a4e' },
  Sun: { top: '#ffd447', side: '#d9824a' },
  Berry: { top: '#ff6fa8', side: '#a8607e' },
  Sky: { top: '#5cc8ff', side: '#4a7fa8' },
  Mint: { top: '#6ff0c0', side: '#3f9c86' },
  Plum: { top: '#b98cff', side: '#6f55a8' },
  Stone: { top: '#e9e4f5', side: '#a89fc2' },
  Brick: { top: '#fff1d6', side: '#ff9f6b' },
};
const themeOf = (b) => Object.keys(THEMES).find((k) => THEMES[k].top === b.top) || 'Custom';

const PALETTE = [
  { kind: 'block', label: 'Platform', key: '1' },
  { kind: 'crate', label: 'Crate', key: '2' },
  { kind: 'column', label: 'Column', key: '3' },
  { kind: 'wall', label: 'Breakable wall', key: '4' },
  { kind: 'ball', label: 'Wrecking ball', key: '5' },
  { kind: 'spawn0', label: 'Your spawn', key: '6' },
  { kind: 'spawn1', label: 'Dummy spawn', key: '7' },
];

// ---------- storage ----------
export function loadSaved() {
  try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; }
}
function saveAll(list) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch { return false; }
}

function blankLevel() {
  return {
    name: 'My level', sky: '#8fd8ff',
    spawns: [{ pos: [0, 0, 8], yaw: 0 }, { pos: [0, 0, -8], yaw: Math.PI }],
    boxes: [{ c: [0, -0.5, 0], s: [12, 1, 22], ...THEMES.Grass }],
    props: [], walls: [],
  };
}

// ---------- entries: a flat view over the level for picking / moving ----------
function entries(lvl) {
  const out = [];
  lvl.boxes.forEach((o) => out.push({ kind: 'block', o, list: lvl.boxes }));
  lvl.props.forEach((o) => out.push({ kind: o.type, o, list: lvl.props }));
  lvl.walls.forEach((o) => out.push({ kind: 'wall', o, list: lvl.walls }));
  lvl.spawns.forEach((o, i) => out.push({ kind: 'spawn', o, i }));
  return out;
}

function bounds(e) {
  const o = e.o;
  const bx = (c, s) => ({ min: [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2] });
  switch (e.kind) {
    case 'block': case 'wall': return bx(o.c, o.s);
    case 'crate': return bx([o.pos[0], o.pos[1] + 0.6, o.pos[2]], [1.2, 1.2, 1.2]);
    case 'column': return bx([o.pos[0], o.pos[1] + (o.h || 4) / 2, o.pos[2]], [o.w || 1, o.h || 4, o.w || 1]);
    case 'spawn': return bx([o.pos[0], o.pos[1] + 0.8, o.pos[2]], [0.9, 1.6, 0.9]);
    case 'ball': {
      const r = o.r || 1, low = o.anchor[1] - o.len;
      return { min: [o.anchor[0] - r, low - r, o.anchor[2] - r], max: [o.anchor[0] + r, o.anchor[1], o.anchor[2] + r] };
    }
  }
}
// The point that sits on the ground for each kind (what placing/moving snaps).
function baseOf(e) {
  const o = e.o;
  switch (e.kind) {
    case 'block': case 'wall': return [o.c[0], o.c[1] - o.s[1] / 2, o.c[2]];
    case 'ball': return [o.anchor[0], o.anchor[1] - o.len - 1.4, o.anchor[2]];
    default: return [...o.pos];
  }
}
function setBase(e, b) {
  const o = e.o;
  switch (e.kind) {
    case 'block': case 'wall': o.c = [b[0], b[1] + o.s[1] / 2, b[2]]; break;
    case 'ball': o.anchor = [b[0], b[1] + 1.4 + o.len, b[2]]; break;
    default: o.pos = [...b];
  }
}

function newItem(kind, base, last) {
  const [x, y, z] = base;
  switch (kind) {
    case 'block': return { list: 'boxes', o: { c: [x, y + last.blockSize[1] / 2, z], s: [...last.blockSize], ...THEMES[last.theme] } };
    case 'crate': return { list: 'props', o: { type: 'crate', pos: [x, y, z] } };
    case 'column': return { list: 'props', o: { type: 'column', pos: [x, y, z], w: 1, h: 4 } };
    case 'wall': return { list: 'walls', o: { c: [x, y + 1.25, z], s: [3, 2.5, 0.5], color: '#ffd8a8' } };
    case 'ball': return { list: 'props', o: { type: 'ball', anchor: [x, y + 1.4 + 6.5, z], len: 6.5, axis: 'x', start: 1.1, r: 1 } };
  }
}

// ---------- the editor ----------
export class Editor {
  constructor({ onPlay, onExit }) {
    this.onPlay = onPlay;
    this.onExit = onExit;
    this.canvas = $('editor-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#6a7fb0', 1.6));
    const sun = new THREE.DirectionalLight('#fff4d6', 2);
    sun.position.set(18, 30, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 100 });
    this.scene.add(sun);
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);

    // cameras: one per view, each with its own controls (right-drag, middle-drag, wheel)
    this.cams = {
      '3d': new THREE.PerspectiveCamera(55, 1, 0.1, 500),
      top: new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200),
      front: new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200),
      side: new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200),
    };
    this.cams['3d'].position.set(22, 20, 26);
    this.cams.top.position.set(0, 50, 0); this.cams.top.up.set(0, 0, -1); this.cams.top.lookAt(0, 0, 0);
    this.cams.front.position.set(0, 3, 50); this.cams.front.lookAt(0, 3, 0);
    this.cams.side.position.set(50, 3, 0); this.cams.side.lookAt(0, 3, 0);
    this.controls = {};
    for (const [k, cam] of Object.entries(this.cams)) {
      const c = new OrbitControls(cam, this.canvas);
      c.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: k === '3d' ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
      c.enableRotate = k === '3d';
      c.screenSpacePanning = true;
      c.target.set(0, k === 'top' ? 0 : 3, 0);
      if (k !== '3d') cam.zoom = 1;
      c.enabled = false;
      c.update();
      this.controls[k] = c;
    }

    // grids for each view
    const grid = () => { const g = new THREE.GridHelper(120, 120, '#ffffff', '#ffffff'); g.material.transparent = true; g.material.opacity = 0.25; return g; };
    this.grids = { ground: grid(), front: grid(), side: grid() };
    this.grids.front.rotation.x = Math.PI / 2;
    this.grids.side.rotation.z = Math.PI / 2;
    Object.values(this.grids).forEach((g) => this.scene.add(g));

    this.ghost = new THREE.Group();
    this.scene.add(this.ghost);
    this.selBox = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#ffe156'));
    this.selBox.visible = false;
    this.scene.add(this.selBox);

    this.view = '3d';
    this.tool = 'place';
    this.kind = 'block';
    this.depth = 0;
    this.last = { blockSize: [4, 1, 4], theme: 'Grass' };
    this.undoStack = [];
    this.redoStack = [];
    this.sel = null;
    this.drag = null;
    this.open = false;
    this.savedId = null;

    this.buildUi();
    this.bindInput();
    this.setLevel(blankLevel(), null);
    addEventListener('resize', () => this.resize());
  }

  // ----- level state -----
  setLevel(raw, id) {
    this.lvl = normalizeRaw(raw);
    this.savedId = id;
    this.sel = null;
    this.undoStack = [];
    this.redoStack = [];
    this.rebuild();
    this.syncMeta();
  }
  snapshot() { return JSON.stringify(this.lvl); }
  commit(before) {
    this.undoStack.push(before);
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = [];
    this.rebuild();
  }
  change(fn) {
    const before = this.snapshot();
    fn();
    this.commit(before);
  }
  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.snapshot());
    this.lvl = JSON.parse(this.undoStack.pop());
    this.sel = null;
    this.rebuild();
  }
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.snapshot());
    this.lvl = JSON.parse(this.redoStack.pop());
    this.sel = null;
    this.rebuild();
  }

  // ----- meshes -----
  rebuild() {
    const g = this.levelGroup;
    for (const m of [...g.children]) g.remove(m);
    this.meshFor = new Map();
    for (const e of entries(this.lvl)) {
      const m = this.makeMesh(e);
      g.add(m);
      this.meshFor.set(e.o, m);
    }
    for (const b of this.lvl.props.filter((p) => p.type === 'ball')) {
      const beam = beamFor(b);
      g.add(blockMesh(beam.c, beam.s, beam.top, beam.side));
    }
    this.scene.background = new THREE.Color(this.lvl.sky);
    this.updateSelection();
    this.renderList();
  }

  makeMesh(e, ghost = false) {
    const o = e.o;
    let m;
    switch (e.kind) {
      case 'block': m = blockMesh(o.c, o.s, o.top, o.side, o.crate); break;
      case 'crate': m = box(1.2, 1.2, 1.2, tileMaterial('#ffb347', 1, 1, true), o.pos[0], o.pos[1] + 0.6, o.pos[2]); break;
      case 'column': {
        const h = o.h || 4, w = o.w || 1;
        m = new THREE.Group();
        m.add(box(w * 0.85, h - 0.4, w * 0.85, tileMaterial('#f1ecff', w, h, false, true), 0, h / 2, 0));
        const trim = new THREE.MeshLambertMaterial({ color: '#b9a8e8' });
        m.add(box(w, 0.2, w, trim, 0, 0.1, 0), box(w, 0.2, w, trim, 0, h - 0.1, 0));
        m.position.set(...o.pos);
        break;
      }
      case 'wall': m = box(...o.s, new THREE.MeshLambertMaterial({ map: crackTexture(o.color || '#ffd8a8', 0) }), ...o.c); break;
      case 'ball': {
        m = new THREE.Group();
        const r = o.r || 1;
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshLambertMaterial({ color: '#3a3a52' }));
        const held = [o.anchor[0] + (o.axis === 'z' ? 0 : Math.sin(o.start) * o.len), o.anchor[1] - Math.cos(o.start) * o.len, o.anchor[2] + (o.axis === 'z' ? Math.sin(o.start) * o.len : 0)];
        sphere.position.set(...held);
        m.add(sphere);
        // faint ball at the bottom of its swing, so you can see where it'll hit
        const low = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: '#3a3a52', transparent: true, opacity: 0.25 }));
        low.position.set(o.anchor[0], o.anchor[1] - o.len, o.anchor[2]);
        m.add(low);
        const chain = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...o.anchor), new THREE.Vector3(...held)]), new THREE.LineBasicMaterial({ color: '#4a4a66' }));
        m.add(chain);
        // swing arc
        const pts = [];
        for (let a = -Math.abs(o.start); a <= Math.abs(o.start) + 1e-6; a += 0.05) {
          pts.push(new THREE.Vector3(o.anchor[0] + (o.axis === 'z' ? 0 : Math.sin(a) * o.len), o.anchor[1] - Math.cos(a) * o.len, o.anchor[2] + (o.axis === 'z' ? Math.sin(a) * o.len : 0)));
        }
        m.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.3, gapSize: 0.2 })));
        m.children[m.children.length - 1].computeLineDistances();
        const off = Math.sign(o.start) * (r + 0.4);
        const pin = box(0.6, 0.6, 0.6, new THREE.MeshLambertMaterial({ map: stripeTexture() }), held[0] + (o.axis === 'z' ? 0 : off), held[1], held[2] + (o.axis === 'z' ? off : 0));
        m.add(pin);
        break;
      }
      case 'spawn': {
        const ch = makeCharacter(e.i === 0 ? '#ff5d73' : '#4f8cff');
        m = ch.root;
        ch.armR.rotation.x = ch.armL.rotation.x = Math.PI / 2;
        m.position.set(...o.pos);
        m.rotation.y = o.yaw || 0;
        break;
      }
    }
    m.traverse((c) => { if (c.isMesh) { c.castShadow = !ghost; c.receiveShadow = !ghost; } });
    const ghostMat = (mat) => { const g = mat.clone(); g.transparent = true; g.opacity = 0.45; g.depthWrite = false; return g; };
    if (ghost) m.traverse((c) => { if (c.material) c.material = Array.isArray(c.material) ? c.material.map(ghostMat) : ghostMat(c.material); });
    return m;
  }

  updateSelection() {
    if (!this.sel || !this.meshFor.has(this.sel.o)) { this.selBox.visible = false; this.sel = null; this.renderInspector(); return; }
    const b = bounds(this.sel);
    this.selBox.box.set(new THREE.Vector3(...b.min).subScalar(0.05), new THREE.Vector3(...b.max).addScalar(0.05));
    this.selBox.visible = true;
    this.renderInspector();
  }

  // ----- picking & placement -----
  ray(ev) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.cams[this.view]);
    return { o: rc.ray.origin.toArray(), d: rc.ray.direction.toArray() };
  }

  pick(ev, skip) {
    const { o, d } = this.ray(ev);
    let best = null;
    for (const e of entries(this.lvl)) {
      if (skip && e.o === skip) continue;
      const b = bounds(e);
      const h = rayBox(o, d, 1000, b.min, b.max);
      if (h && (!best || h.t < best.t)) best = { ...h, e };
    }
    return best;
  }

  planePoint(ev, axis, value) {
    const { o, d } = this.ray(ev);
    if (Math.abs(d[axis]) < 1e-6) return null;
    const t = (value - o[axis]) / d[axis];
    return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  }

  // Where a new thing would sit for the cursor, per view.
  placeBase(ev) {
    if (this.view === 'front') { const p = this.planePoint(ev, 2, this.depth); return p && [snap(p[0]), snap(p[1]), this.depth]; }
    if (this.view === 'side') { const p = this.planePoint(ev, 0, this.depth); return p && [this.depth, snap(p[1]), snap(p[2])]; }
    const hit = this.pick(ev);
    if (hit) {
      const { o, d } = this.ray(ev);
      const p = [o[0] + d[0] * hit.t, o[1] + d[1] * hit.t, o[2] + d[2] * hit.t];
      if (hit.n[1] > 0.5) return [snap(p[0]), bounds(hit.e).max[1], snap(p[2])];
      // side face: put it beside, resting at the same height as what you clicked
      const b = bounds(hit.e);
      return [snap(p[0] + hit.n[0] * 0.75), b.min[1], snap(p[2] + hit.n[2] * 0.75)];
    }
    const p = this.planePoint(ev, 1, 0);
    return p && [snap(p[0]), 0, snap(p[2])];
  }

  // ----- input -----
  bindInput() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    addEventListener('pointerup', () => this.onUp());
    addEventListener('keydown', (e) => this.onKey(e));
  }

  onMove(ev) {
    if (!this.open) return;
    this.lastEv = ev;
    if (this.drag) return this.dragTo(ev);
    this.ghost.clear();
    if (this.tool !== 'place') return;
    const base = this.placeBase(ev);
    if (!base) return;
    $('ed-cursor').textContent = `x ${base[0]}  y ${base[1]}  z ${base[2]}`;
    let e;
    if (this.kind.startsWith('spawn')) { const i = +this.kind.slice(5); e = { kind: 'spawn', i, o: { pos: base, yaw: this.lvl.spawns[i].yaw } }; }
    else { const it = newItem(this.kind, base, this.last); e = { kind: this.kind, o: it.o }; }
    this.ghost.add(this.makeMesh(e, true));
  }

  onDown(ev) {
    if (!this.open || ev.button !== 0) return;
    if (this.tool === 'place') {
      const base = this.placeBase(ev);
      if (!base) return;
      if (this.kind.startsWith('spawn')) {
        const i = +this.kind.slice(5);
        this.change(() => { this.lvl.spawns[i].pos = base; });
        this.sel = { kind: 'spawn', i, o: this.lvl.spawns[i] };
      } else {
        const it = newItem(this.kind, base, this.last);
        this.change(() => this.lvl[it.list].push(it.o));
        this.sel = entries(this.lvl).find((x) => x.o === it.o);
      }
      this.updateSelection();
      return;
    }
    const hit = this.pick(ev);
    if (this.tool === 'erase') {
      if (hit) this.remove(hit.e);
      return;
    }
    // select / move
    this.sel = hit ? hit.e : null;
    this.updateSelection();
    if (!hit) return;
    const b0 = baseOf(hit.e);
    const axis = this.view === 'front' ? 2 : this.view === 'side' ? 0 : 1;
    const plane = this.view === 'front' ? b0[2] : this.view === 'side' ? b0[0] : b0[1];
    const vertical = this.view === '3d' && ev.shiftKey;
    this.drag = { e: hit.e, b0, axis, plane, vertical, start: vertical ? this.planePoint(ev, 2, b0[2]) : this.planePoint(ev, axis, plane), before: this.snapshot(), moved: false };
  }

  dragTo(ev) {
    const d = this.drag;
    const p = d.vertical ? this.planePoint(ev, 2, d.b0[2]) : this.planePoint(ev, d.axis, d.plane);
    if (!p || !d.start) return;
    const delta = [p[0] - d.start[0], p[1] - d.start[1], p[2] - d.start[2]];
    const nb = [...d.b0];
    if (d.vertical) nb[1] = snap(d.b0[1] + delta[1]);
    else for (let i = 0; i < 3; i++) if (i !== d.axis) nb[i] = snap(d.b0[i] + delta[i]);
    setBase(d.e, nb);
    d.moved = true;
    this.rebuild();
  }

  onUp() {
    if (this.drag) {
      if (this.drag.moved) { this.undoStack.push(this.drag.before); this.redoStack = []; }
      this.drag = null;
    }
  }

  onKey(e) {
    if (!this.open) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); this.redo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); this.duplicate(); return; }
    const pal = PALETTE.find((p) => p.key === k);
    if (pal) { this.setKind(pal.kind); return; }
    if (k === 'q') this.setTool('select');
    else if (k === 'e') this.setTool('erase');
    else if (k === 'b') this.setTool('place');
    else if (k === 'r') this.rotate();
    else if (k === 'delete' || k === 'backspace') { if (this.sel) this.remove(this.sel); }
    else if (k === 'escape') { this.sel = null; this.updateSelection(); }
    else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'pageup', 'pagedown'].includes(k) && this.sel) {
      e.preventDefault();
      const mv = { arrowleft: [-SNAP, 0, 0], arrowright: [SNAP, 0, 0], arrowup: [0, 0, -SNAP], arrowdown: [0, 0, SNAP], pageup: [0, SNAP, 0], pagedown: [0, -SNAP, 0] }[k];
      if (this.view === 'front' && (k === 'arrowup' || k === 'arrowdown')) { mv[2] = 0; mv[1] = k === 'arrowup' ? SNAP : -SNAP; }
      if (this.view === 'side') { if (k === 'arrowup' || k === 'arrowdown') { mv[2] = 0; mv[1] = k === 'arrowup' ? SNAP : -SNAP; } else { mv[2] = mv[0]; mv[0] = 0; } }
      this.change(() => { const b = baseOf(this.sel); setBase(this.sel, [b[0] + mv[0], b[1] + mv[1], b[2] + mv[2]]); });
      this.updateSelection();
    } else if (['1', '2', '3', '4'].includes(k) && e.altKey) this.setView(['3d', 'top', 'front', 'side'][+k - 1]);
  }

  remove(e) {
    if (e.kind === 'spawn') { this.toast('Spawns can be moved but not deleted'); return; }
    this.change(() => e.list.splice(e.list.indexOf(e.o), 1));
    if (this.sel && this.sel.o === e.o) this.sel = null;
    this.updateSelection();
  }

  duplicate() {
    const e = this.sel;
    if (!e || e.kind === 'spawn') return;
    const copy = JSON.parse(JSON.stringify(e.o));
    const ne = { kind: e.kind, o: copy, list: e.list };
    const b = baseOf(e);
    setBase(ne, [b[0] + 2, b[1], b[2] + 2]);
    this.change(() => e.list.push(copy));
    this.sel = entries(this.lvl).find((x) => x.o === copy);
    this.updateSelection();
  }

  rotate() {
    const e = this.sel;
    if (!e) return;
    this.change(() => {
      const o = e.o;
      if (e.kind === 'block' || e.kind === 'wall') o.s = [o.s[2], o.s[1], o.s[0]];
      else if (e.kind === 'ball') o.axis = o.axis === 'z' ? 'x' : 'z';
      else if (e.kind === 'spawn') o.yaw = ((o.yaw || 0) + Math.PI / 2) % (Math.PI * 2);
    });
    this.sel = entries(this.lvl).find((x) => x.o === e.o);
    this.updateSelection();
  }

  // ----- UI -----
  buildUi() {
    $('ed-palette').innerHTML = PALETTE.map((p) => `<button data-kind="${p.kind}"><span class="k">${p.key}</span>${p.label}</button>`).join('');
    $('ed-palette').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.setKind(b.dataset.kind); });
    $('ed-tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.setTool(b.dataset.tool); });
    $('ed-views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.setView(b.dataset.view); });
    $('ed-undo').onclick = () => this.undo();
    $('ed-redo').onclick = () => this.redo();
    $('ed-rotate').onclick = () => this.rotate();
    $('ed-dup').onclick = () => this.duplicate();
    $('ed-del').onclick = () => this.sel && this.remove(this.sel);
    $('ed-depth').oninput = (e) => { this.depth = snap(+e.target.value); $('ed-depth-val').textContent = this.depth; this.placeGrids(); };
    $('ed-name').onchange = (e) => this.change(() => { this.lvl.name = e.target.value || 'Untitled'; });
    $('ed-sky').oninput = (e) => { this.lvl.sky = e.target.value; this.scene.background = new THREE.Color(this.lvl.sky); };
    $('ed-sky').onchange = () => this.commit(this.snapshot());
    $('ed-new').onclick = () => { this.setLevel(blankLevel(), null); this.toast('New level'); };
    $('ed-save').onclick = () => this.save();
    $('ed-open').onchange = (e) => this.openChoice(e.target.value);
    $('ed-delete').onclick = () => this.deleteSaved();
    $('ed-export').onclick = () => this.showJson(true);
    $('ed-import').onclick = () => this.showJson(false);
    $('ed-json-close').onclick = () => $('ed-json').classList.add('hide');
    $('ed-json-copy').onclick = async () => { try { await navigator.clipboard.writeText($('ed-json-text').value); this.toast('Copied'); } catch { $('ed-json-text').select(); this.toast('Press Ctrl+C to copy'); } };
    $('ed-json-load').onclick = () => {
      try {
        const raw = JSON.parse($('ed-json-text').value);
        if (!raw.spawns || raw.spawns.length < 2) throw new Error('needs 2 spawns');
        this.setLevel(raw, null);
        $('ed-json').classList.add('hide');
        this.toast('Level loaded');
      } catch (err) { this.toast(`That isn't a valid level (${err.message})`); }
    };
    $('ed-play').onclick = () => this.onPlay(JSON.parse(this.snapshot()));
    $('ed-exit').onclick = () => this.onExit();
    $('ed-rotation').checked = localStorage.getItem('corners.rotation') !== 'off';
    $('ed-rotation').onchange = (e) => { try { localStorage.setItem('corners.rotation', e.target.checked ? 'on' : 'off'); } catch {} this.toast(e.target.checked ? 'Your saved levels join the random rotation (reload to apply)' : 'Only built-in levels in rotation (reload to apply)'); };
    $('ed-inspector').addEventListener('change', (e) => this.onInspector(e));
    this.setKind('block');
    this.setTool('place');
  }

  setKind(kind) {
    this.kind = kind;
    this.setTool('place');
    for (const b of $('ed-palette').children) b.classList.toggle('on', b.dataset.kind === kind);
  }
  setTool(tool) {
    this.tool = tool;
    this.ghost.clear();
    for (const b of $('ed-tools').children) b.classList.toggle('on', b.dataset.tool === tool);
    this.canvas.style.cursor = tool === 'erase' ? 'not-allowed' : tool === 'select' ? 'pointer' : 'crosshair';
  }
  setView(v) {
    this.view = v;
    for (const b of $('ed-views').children) b.classList.toggle('on', b.dataset.view === v);
    for (const [k, c] of Object.entries(this.controls)) c.enabled = k === v && this.open;
    $('ed-depth-box').classList.toggle('hide', v !== 'front' && v !== 'side');
    $('ed-depth-label').textContent = v === 'front' ? 'Depth (z)' : 'Depth (x)';
    this.placeGrids();
    this.resize();
  }
  placeGrids() {
    this.grids.ground.visible = this.view === '3d' || this.view === 'top';
    this.grids.front.visible = this.view === 'front';
    this.grids.side.visible = this.view === 'side';
    this.grids.front.position.z = this.view === 'front' ? this.depth : 0;
    this.grids.side.position.x = this.view === 'side' ? this.depth : 0;
  }

  syncMeta() {
    $('ed-name').value = this.lvl.name;
    $('ed-sky').value = this.lvl.sky;
    const saved = loadSaved();
    $('ed-open').innerHTML = '<option value="">Open…</option>' +
      '<optgroup label="Built-in (opens a copy)">' + LEVELS_RAW.map((l, i) => `<option value="b${i}">${esc(l.name)}</option>`).join('') + '</optgroup>' +
      (saved.length ? '<optgroup label="My levels">' + saved.map((l) => `<option value="s${l.id}">${esc(l.name)}</option>`).join('') + '</optgroup>' : '');
    $('ed-delete').disabled = !this.savedId;
  }

  openChoice(v) {
    $('ed-open').value = '';
    if (!v) return;
    if (v[0] === 'b') { const raw = LEVELS_RAW[+v.slice(1)]; this.setLevel({ ...raw, name: `${raw.name} copy` }, null); }
    else { const l = loadSaved().find((x) => String(x.id) === v.slice(1)); if (l) this.setLevel(l, l.id); }
    this.toast(`Opened ${this.lvl.name}`);
  }

  save() {
    const list = loadSaved();
    const id = this.savedId || Date.now();
    const rec = { ...JSON.parse(this.snapshot()), id };
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    if (saveAll(list)) { this.savedId = id; this.syncMeta(); this.toast(`Saved "${this.lvl.name}"`); }
    else this.toast('Saving is blocked in this browser. Use Copy JSON to keep your level.');
  }

  deleteSaved() {
    if (!this.savedId) return;
    if ($('ed-delete').dataset.armed !== '1') { $('ed-delete').dataset.armed = '1'; $('ed-delete').textContent = 'Really delete?'; setTimeout(() => { $('ed-delete').dataset.armed = ''; $('ed-delete').textContent = 'Delete'; }, 2500); return; }
    saveAll(loadSaved().filter((x) => x.id !== this.savedId));
    $('ed-delete').dataset.armed = '';
    $('ed-delete').textContent = 'Delete';
    this.savedId = null;
    this.syncMeta();
    this.toast('Deleted from your levels');
  }

  showJson(exporting) {
    $('ed-json').classList.remove('hide');
    $('ed-json-title').textContent = exporting ? 'Copy your level' : 'Paste a level';
    $('ed-json-text').value = exporting ? JSON.stringify(this.lvl) : '';
    $('ed-json-copy').classList.toggle('hide', !exporting);
    $('ed-json-load').classList.toggle('hide', exporting);
    if (!exporting) $('ed-json-text').focus();
  }

  renderList() {
    const n = { block: 0, crate: 0, column: 0, wall: 0, ball: 0 };
    for (const e of entries(this.lvl)) if (n[e.kind] !== undefined) n[e.kind]++;
    $('ed-count').textContent = `${n.block} platforms · ${n.crate} crates · ${n.column} columns · ${n.wall} walls · ${n.ball} wrecking balls`;
  }

  renderInspector() {
    const e = this.sel;
    const el = $('ed-inspector');
    if (!e) { el.innerHTML = '<p class="muted">Select something to edit it. Place with the palette, Q to select, E to erase.</p>'; return; }
    const o = e.o;
    const num = (key, label, val, step = SNAP) => `<label>${label}<input type="number" step="${step}" data-f="${key}" value="${+val.toFixed(2)}"></label>`;
    const xyz = (key, arr, labels = ['x', 'y', 'z']) => arr.map((v, i) => num(`${key}.${i}`, labels[i], v)).join('');
    let html = `<h3>${{ block: 'Platform', crate: 'Crate', column: 'Column', wall: 'Breakable wall', ball: 'Wrecking ball', spawn: e.i === 0 ? 'Your spawn' : 'Dummy spawn' }[e.kind]}</h3>`;
    if (e.kind === 'block') {
      html += `<div class="grid3">${xyz('c', o.c)}</div><div class="grid3">${xyz('s', o.s, ['width', 'height', 'depth'])}</div>`;
      html += `<label>Look<select data-f="theme">${Object.keys(THEMES).map((t) => `<option ${themeOf(o) === t ? 'selected' : ''}>${t}</option>`).join('')}${themeOf(o) === 'Custom' ? '<option selected>Custom</option>' : ''}</select></label>`;
    } else if (e.kind === 'wall') {
      html += `<div class="grid3">${xyz('c', o.c)}</div><div class="grid3">${xyz('s', o.s, ['width', 'height', 'thickness'])}</div><p class="muted">Breaks into pieces at 50 damage.</p>`;
    } else if (e.kind === 'crate') {
      html += `<div class="grid3">${xyz('pos', o.pos)}</div>`;
    } else if (e.kind === 'column') {
      html += `<div class="grid3">${xyz('pos', o.pos)}</div><div class="grid3">${num('h', 'height', o.h || 4)}${num('w', 'width', o.w || 1)}</div>`;
    } else if (e.kind === 'ball') {
      html += `<p class="muted">Hangs from the anchor. The pin (10 HP) holds it at the start angle.</p><div class="grid3">${xyz('anchor', o.anchor, ['anchor x', 'anchor y', 'anchor z'])}</div>`;
      html += `<div class="grid3">${num('len', 'chain', o.len)}${num('start', 'start angle', o.start, 0.05)}<label>swings along<select data-f="axis"><option ${o.axis !== 'z' ? 'selected' : ''}>x</option><option ${o.axis === 'z' ? 'selected' : ''}>z</option></select></label></div>`;
    } else if (e.kind === 'spawn') {
      html += `<div class="grid3">${xyz('pos', o.pos)}</div><label>Facing<select data-f="yaw">${[0, 90, 180, 270].map((d) => `<option value="${d}" ${Math.round(((o.yaw || 0) * 180) / Math.PI) % 360 === d ? 'selected' : ''}>${d}°</option>`).join('')}</select></label>`;
    }
    el.innerHTML = html;
  }

  onInspector(ev) {
    const f = ev.target.dataset.f;
    if (!f || !this.sel) return;
    const o = this.sel.o;
    const v = ev.target.value;
    this.change(() => {
      if (f === 'theme') { if (THEMES[v]) { Object.assign(o, THEMES[v]); this.last.theme = v; } }
      else if (f === 'axis') o.axis = v;
      else if (f === 'yaw') o.yaw = (+v * Math.PI) / 180;
      else if (f.includes('.')) {
        const [k, i] = f.split('.');
        o[k][+i] = +v;
        if (k === 's') { o.s[+i] = Math.max(0.25, +v); if (this.sel.kind === 'block') this.last.blockSize = [...o.s]; }
      } else o[f] = Math.max(f === 'start' ? -1.5 : 0.25, Math.min(f === 'start' ? 1.5 : 100, +v));
    });
    this.updateSelection();
  }

  toast(t) {
    const el = $('ed-toast');
    el.textContent = t;
    el.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => el.classList.remove('on'), 2200);
  }

  // ----- lifecycle -----
  show() {
    this.open = true;
    $('editor').classList.remove('hide');
    this.setView(this.view);
    this.syncMeta();
    this.resize();
    const loop = () => {
      if (!this.open) return;
      this.controls[this.view].update();
      this.renderer.render(this.scene, this.cams[this.view]);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  hide() {
    this.open = false;
    for (const c of Object.values(this.controls)) c.enabled = false;
    $('editor').classList.add('hide');
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    for (const [k, cam] of Object.entries(this.cams)) {
      if (k === '3d') cam.aspect = w / h;
      else { const s = 16; cam.left = (-s * w) / h; cam.right = (s * w) / h; cam.top = s; cam.bottom = -s; }
      cam.updateProjectionMatrix();
    }
  }
}

function blockMesh(c, s, top, side, crate) {
  const t = tileMaterial(top, s[0], s[2], crate);
  const sx = tileMaterial(side, s[2], s[1], crate, true);
  const sz = tileMaterial(side, s[0], s[1], crate, true);
  const bottom = new THREE.MeshLambertMaterial({ color: shade(side, -0.3) });
  const m = new THREE.Mesh(new THREE.BoxGeometry(...s), [sx, sx, t, bottom, sz, sz]);
  m.position.set(...c);
  return m;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
