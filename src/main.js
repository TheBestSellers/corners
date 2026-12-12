// main.js — client glue: input, fixed-step loop, HUD, sound.
// Today the sim runs locally. For multiplayer, `localStep` becomes "send cmd to the room,
// apply snapshots from the server" and nothing else in the client needs to change shape.
import { Renderer } from './render.js';
import { LEVELS, SPAWNS, registerLevel, setInRotation } from './level.js';
import { Editor, loadSaved } from './editor.js';
import { createWorld, addPlayer, step, chooseUpgrade, kill, startRoundOn, TICK, LOSSES_PER_POWER, lookDir, muzzlePos, raycastLevel, rayBox, playerBox, eyePos, vec, rightOf } from './sim.js';
import { createBotBrain, botCommand } from './bot.js';
import { UPGRADES, UPGRADE_BY_ID } from './upgrades.js';
import { Sound } from './sound.js';
import { rayProps } from './props.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const R = new Renderer(canvas);
const sound = new Sound();

// your saved editor levels join the random rotation unless you turned that off
try {
  if (localStorage.getItem('corners.rotation') !== 'off') for (const l of loadSaved()) registerLevel(`custom:${l.id}`, l);
} catch {}

const world = createWorld();
const ME = 'you', DUMMY = 'dummy';
addPlayer(world, ME, { name: 'You', color: '#ff5d73', spawn: 0 });
addPlayer(world, DUMMY, { name: 'Dummy', color: '#4f8cff', bot: true, spawn: 1 });
const brain = createBotBrain([...SPAWNS[1].pos]);
const botOpts = { move: true, shoot: true, block: false };

// ---------- input ----------
const keys = new Set();
const view = { yaw: 0, pitch: 0 };
let mouseDown = false, jumpQueued = false, fireQueued = false, blockQueued = false, locked = false, started = false;
const SENS = 0.0024;

let editorOpen = false;
addEventListener('keydown', (e) => {
  if (e.repeat || editorOpen) return;
  keys.add(e.code);
  if (e.code === 'Space') { jumpQueued = true; e.preventDefault(); }
  if (e.code === 'KeyV') R.firstPerson = !R.firstPerson;
  if (e.code === 'KeyF') { botOpts.shoot = !botOpts.shoot; toast(`Dummy shooting ${botOpts.shoot ? 'on' : 'off'}`); }
  if (e.code === 'KeyQ') blockQueued = true;
  if (e.code === 'KeyB') { botOpts.block = !botOpts.block; toast(`Dummy blocking ${botOpts.block ? 'on' : 'off'}`); }
  if (e.code === 'KeyM') { botOpts.move = !botOpts.move; toast(`Dummy moving ${botOpts.move ? 'on' : 'off'}`); }
  if (e.code === 'KeyK') { const me = world.players.get(ME); if (!me.dead) kill(world, me, ME); }
  if (e.code === 'KeyH') $('help').classList.toggle('hide');
  const me = world.players.get(ME);
  if (me.awaitingUpgrade && /^Digit[1-9]$/.test(e.code) && me.offer[+e.code.slice(5) - 1]) pick(me.offer[+e.code.slice(5) - 1]);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('mousedown', (e) => {
  if (!locked || editorOpen) return;
  if (e.button === 0) { mouseDown = true; fireQueued = true; }
  if (e.button === 2) blockQueued = true;
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
addEventListener('blur', () => { keys.clear(); mouseDown = false; });
const steerAcc = [0, 0];
// Remote: while fire is held and one of your bullets is in the air, you're flying it.
function flyingBullet(me) {
  if (!mouseDown || !locked || !me || me.dead || !me.stats.remote) return null;
  let best = null;
  for (const b of world.bullets) if (b.owner === ME && b.remote && (!best || b.id > best.id)) best = b;
  return best;
}
addEventListener('mousemove', (e) => {
  if (!locked) return;
  const me = world.players.get(ME);
  if (flyingBullet(me)) {
    // flying your bullets: the mouse steers them and the camera chases the newest one
    steerAcc[0] -= e.movementX * SENS * 2.2;
    steerAcc[1] -= e.movementY * SENS * 2.2;
    return;
  }
  view.yaw -= e.movementX * SENS;
  view.pitch = Math.max(-1.4, Math.min(1.565, view.pitch - e.movementY * SENS));
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  updateOverlay();
});

function lock() {
  sound.unlock();
  started = true;
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => {});
  } catch {}
  updateOverlay();
}
$('start').addEventListener('click', (e) => { if (!e.target.closest('#editor-btn, .diag')) lock(); });
try { world.diagnostic = localStorage.getItem('corners.diag') === 'on'; } catch {}
$('diag').checked = world.diagnostic;
$('diag').addEventListener('change', (e) => {
  world.diagnostic = e.target.checked;
  try { localStorage.setItem('corners.diag', e.target.checked ? 'on' : 'off'); } catch {}
});

// ---------- level editor ----------
let editor = null;
function openEditor() {
  editorOpen = true;
  mouseDown = false;
  keys.clear();
  document.exitPointerLock?.();
  document.body.classList.add('editing');
  if (!editor) editor = new Editor({ onPlay: playTest, onExit: closeEditor });
  editor.show();
}
function closeEditor() {
  editor?.hide();
  editorOpen = false;
  document.body.classList.remove('editing');
  last = performance.now();
  updateOverlay();
}
function playTest(raw) {
  const idx = registerLevel('test', raw);
  setInRotation('test', false);
  startRoundOn(world, idx);
  for (const e of world.events) handleEvent(e);
  world.events.length = 0;
  closeEditor();
  banner('Testing your level', raw.name, 2);
}
$('editor-btn').addEventListener('click', (e) => { e.stopPropagation(); openEditor(); });
canvas.addEventListener('click', () => { if (!locked && !world.players.get(ME).awaitingUpgrade) lock(); });

// Aim: whatever is under the crosshair, then fire from the gun toward that point.
function aimDir(me) {
  const o = R.camera.position.toArray();
  const d = lookDir(view.yaw, view.pitch);
  let t = 200;
  const w = raycastLevel(o, d, t);
  if (w) t = w.t;
  const pr = rayProps(world, o, d, t);
  if (pr) t = pr.t;
  for (const p of world.players.values()) {
    if (p.id === ME || p.dead) continue;
    const b = playerBox(p);
    const h = rayBox(o, d, t, b.min, b.max);
    if (h) t = h.t;
  }
  const target = vec.add(o, vec.mul(d, t));
  const m = muzzlePos({ ...me, yaw: view.yaw, pitch: view.pitch });
  const dir = vec.sub(target, m);
  // if the target is basically inside the gun, just shoot straight
  return vec.len(dir) < 1.5 ? d : vec.norm(dir);
}

function localCommand(me) {
  const k = (c) => (keys.has(c) ? 1 : 0);
  const cmd = {
    mz: k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'),
    mx: k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'),
    jump: jumpQueued || keys.has('Space'),
    jumpPressed: jumpQueued,
    fire: mouseDown && locked,
    firePressed: fireQueued && locked,
    block: blockQueued,
    reload: keys.has('KeyR'),
    yaw: view.yaw,
    pitch: view.pitch,
  };
  if (cmd.fire || cmd.firePressed) cmd.aim = aimDir(me);
  if (cmd.fire && me.stats.remote) { cmd.steer = [steerAcc[0], steerAcc[1]]; steerAcc[0] = steerAcc[1] = 0; }
  jumpQueued = fireQueued = blockQueued = false;
  return cmd;
}

function pick(id) {
  if (chooseUpgrade(world, ME, id)) {
    const me = world.players.get(ME);
    view.yaw = me.yaw;
    view.pitch = 0;
    $('death').classList.add('hide');
    lock();
  }
}

// ---------- loop ----------
let acc = 0, last = performance.now();
function frame(now) {
  if (editorOpen) { requestAnimationFrame(frame); return; }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  const me = world.players.get(ME);
  const dummy = world.players.get(DUMMY);
  while (acc >= TICK) {
    acc -= TICK;
    const cmds = new Map();
    if (!me.dead) cmds.set(ME, localCommand(me));
    cmds.set(DUMMY, botCommand(world, dummy, brain, me, botOpts, TICK));
    step(world, cmds, TICK);
    for (const e of world.events) handleEvent(e);
    world.events.length = 0;
  }
  if (me.awaitingUpgrade && world.phase === 'picking' && $('death').classList.contains('hide')) showPick();
  R.update(world, ME, view, dt);
  view.fly = flyingBullet(me);
  R.updateCamera(world, me, view);
  R.render();
  drawHud(me, dummy, dt);
  requestAnimationFrame(frame);
}

function handleEvent(e) {
  R.onEvent(e, world);
  const near = (pos) => {
    const me = world.players.get(ME);
    return pos ? Math.max(0.15, 1 - vec.len(vec.sub(pos, me.pos)) / 40) : 1;
  };
  switch (e.type) {
    case 'shot': sound.shot(e.id === ME ? 1 : near(e.pos) * 0.7); break;
    case 'hit':
      if (!e.poison) {
        if (e.by === ME) { sound.hit(); hitmarker(); }
        if (e.id === ME) { sound.hurt(); hurtFlash(); }
      }
      if (e.by === ME || e.id === ME) damageNumber(e);
      break;
    case 'dotHit':
      if (e.by === ME) { sound.hit(); hitmarker(); }
      if (e.id === ME) { sound.hurt(); hurtFlash(); }
      break;
    case 'teleport': if (e.id === ME) sound.jump(); break;
    case 'blockwave': sound.boom(0.5); break;
    case 'wallHit': sound.bounce(near(e.pos)); break;
    case 'wallBreak': sound.boom(near(e.pos)); break;
    case 'crush': sound.hurt(); break;
    case 'pinHit': if (e.id !== undefined) sound.hit(); break;
    case 'pinBreak': sound.snap(); toast('Pin snapped! Wrecking ball incoming'); break;
    case 'ballHit': sound.boom(near(e.pos) * 0.6); break;
    case 'explosion': sound.boom(near(e.pos)); break;
    case 'bounce': sound.bounce(near(e.pos)); break;
    case 'jump': if (e.id === ME) sound.jump(); break;
    case 'block': if (e.id === ME) sound.block(); break;
    case 'deflect': sound.deflect(near(e.pos)); if (e.id === ME) toast('Blocked! Sent it back.'); break;
    case 'reload': if (e.id === ME) sound.reload(); break;
    case 'death':
      sound.death();
      if (e.id === ME) { mouseDown = false; lastDeath = e; }
      break;
    case 'roundEnd': onRoundEnd(e); break;
    case 'roundStart': onRoundStart(e); break;
    case 'upgrade':
      if (e.id === DUMMY) toast(`Dummy took ${UPGRADE_BY_ID[e.upgrade].name}`);
      if (e.id === ME) $('death').classList.add('hide');
      break;
  }
}

// ---------- rounds ----------
let lastDeath = null;
function onRoundEnd(e) {
  const me = world.players.get(ME);
  const won = e.winner === ME;
  const title = won ? 'You win the round!' : e.winner ? 'Dummy wins the round' : 'Nobody survived';
  let sub;
  if (e.earned.includes(ME)) sub = `That's ${LOSSES_PER_POWER} losses. Pick a power!`;
  else if (!won) sub = `${me.losses % LOSSES_PER_POWER} of ${LOSSES_PER_POWER} losses toward your next power`;
  else sub = e.earned.includes(DUMMY) ? 'The dummy earned a power' : 'Next level coming up';
  banner(title, sub, 2.2);
  sound[won ? 'hit' : 'death']();
}
function onRoundStart(e) {
  const me = world.players.get(ME);
  R.loadLevel(LEVELS[e.level]);
  brain.home = [...SPAWNS[1].pos];
  view.yaw = me.yaw;
  view.pitch = 0;
  lastDeath = null;
  banner(`Round ${e.round}`, LEVELS[e.level].name, 1.6);
}
let bannerT;
function banner(title, sub, secs) {
  $('banner-title').textContent = title;
  $('banner-sub').textContent = sub;
  $('banner').classList.add('on');
  clearTimeout(bannerT);
  bannerT = setTimeout(() => $('banner').classList.remove('on'), secs * 1000);
}

// ---------- HUD ----------
function showPick() {
  mouseDown = false;
  document.exitPointerLock?.();
  const me = world.players.get(ME);
  const all = me.offer.length > 6;
  $('cards').classList.toggle('compact', all);
  $('death-why').textContent = all ? 'Diagnostic mode: every power is on offer.' : `You've lost ${me.losses} rounds.`;
  $('cards').innerHTML = me.offer.map((id) => UPGRADE_BY_ID[id]).map((u, i) => {
    const n = me.upgrades[u.id] || 0;
    return `<button class="card" data-id="${u.id}" style="--c:${u.color}">
      <span class="key">${i + 1}</span>
      <svg viewBox="0 0 24 24"><path d="${u.icon}"/></svg>
      <b>${u.name}</b><span>${u.desc}</span>
      <ul>${u.lines.map(([t, good]) => `<li class="${good ? 'up' : 'down'}">${t}</li>`).join('')}</ul>
      <em>${n ? `You have ${n} · next is stack ${n + 1}` : 'New'}</em>
    </button>`;
  }).join('');
  $('death').classList.remove('hide');
}
$('cards').addEventListener('click', (e) => {
  const b = e.target.closest('.card');
  if (b) pick(b.dataset.id);
});

function updateOverlay() {
  const me = world.players.get(ME);
  $('start').classList.toggle('hide', locked || me.awaitingUpgrade || editorOpen);
  $('start-title').textContent = started ? 'Paused' : 'Corners';
  $('start-btn').textContent = started ? 'Click to resume' : 'Click to play';
}

const hud = { hp: $('hp-fill'), hpText: $('hp-text'), ammo: $('ammo'), score: $('score'), ups: $('ups'), tag: $('tag'), tagFill: $('tag-fill'), tagUps: $('tag-ups'), reload: $('reload'), mode: $('mode'), block: $('block-fill'), blockBox: $('block-box'), loss: $('loss') };
let lastUps = '', lastTagUps = '';
function drawHud(me, dummy, dt) {
  const st = me.stats;
  hud.hp.style.width = `${(Math.max(0, me.hp) / st.maxHp) * 100}%`;
  hud.hp.classList.toggle('poison', me.dots.length > 0);
  hud.hpText.textContent = `${Math.ceil(Math.max(0, me.hp))} / ${st.maxHp}`;
  hud.ammo.textContent = me.reloadT > 0 ? 'Reloading' : st.mag <= 6 ? '●'.repeat(me.ammo) + '○'.repeat(st.mag - me.ammo) : `${me.ammo} / ${st.mag}`;
  hud.block.style.width = `${(1 - me.blockCd / st.blockCooldown) * 100}%`;
  hud.blockBox.classList.toggle('ready', me.blockCd <= 0);
  hud.blockBox.classList.toggle('on', me.blockT > 0);
  hud.reload.style.width = me.reloadT > 0 ? `${(1 - me.reloadT / st.reload) * 100}%` : '0%';
  hud.score.textContent = `You ${me.wins}  ·  Dummy ${dummy.wins}`;
  const lp = me.losses % LOSSES_PER_POWER;
  hud.loss.textContent = `Power in ${LOSSES_PER_POWER - lp} loss${LOSSES_PER_POWER - lp > 1 ? 'es' : ''}`;
  hud.mode.textContent = R.firstPerson ? 'First person (V)' : 'Third person (V)';
  const ups = upChips(me);
  if (ups !== lastUps) { hud.ups.innerHTML = ups; lastUps = ups; }

  // dummy tag
  if (dummy.dead) hud.tag.style.display = 'none';
  else {
    const s = dummy.stats.scale;
    const p = R.project([dummy.pos[0], dummy.pos[1] + 2.25 * s, dummy.pos[2]]);
    hud.tag.style.display = p.behind ? 'none' : 'block';
    hud.tag.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    hud.tagFill.style.width = `${(dummy.hp / dummy.stats.maxHp) * 100}%`;
    hud.tagFill.classList.toggle('poison', dummy.dots.length > 0);
    const tu = upChips(dummy);
    if (tu !== lastTagUps) { hud.tagUps.innerHTML = tu; lastTagUps = tu; }
  }

  // floating numbers
  nums = nums.filter((n) => {
    n.t -= dt;
    n.pos[1] += dt * 1.2;
    const p = R.project(n.pos);
    if (n.t <= 0 || p.behind) { n.el.remove(); return n.t > 0; }
    n.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${0.8 + n.t * 0.4})`;
    n.el.style.opacity = Math.min(1, n.t * 2);
    return true;
  });
}

function upChips(p) {
  return UPGRADES.filter((u) => p.upgrades[u.id]).map((u) =>
    `<span class="chip" style="--c:${u.color}" title="${u.name}"><svg viewBox="0 0 24 24"><path d="${u.icon}"/></svg>${p.upgrades[u.id] > 1 ? `×${p.upgrades[u.id]}` : ''}</span>`).join('');
}

let nums = [];
let poisonAcc = new Map();
function damageNumber(e) {
  // poison ticks every frame; batch them into one number every ~0.5s
  if (e.poison) {
    const a = (poisonAcc.get(e.id) || 0) + e.amount;
    if (a < 3) { poisonAcc.set(e.id, a); return; }
    poisonAcc.set(e.id, 0);
    e = { ...e, amount: a };
  }
  const el = document.createElement('div');
  el.className = 'num' + (e.poison ? ' poison' : '') + (e.id === ME ? ' me' : '');
  el.textContent = Math.round(e.amount);
  $('nums').appendChild(el);
  nums.push({ el, t: 0.9, pos: [e.pos[0] + (Math.random() - 0.5) * 0.4, e.pos[1] + 0.3, e.pos[2]] });
}

function hitmarker() {
  const h = $('cross');
  h.classList.remove('hit');
  void h.offsetWidth;
  h.classList.add('hit');
}
function hurtFlash() {
  const h = $('hurt');
  h.classList.remove('on');
  void h.offsetWidth;
  h.classList.add('on');
}
let toastT;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2200);
}

// test hook for automated checks
window.__corners = { world, view, pick, R };
updateOverlay();
requestAnimationFrame(frame);
