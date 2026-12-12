// upgrades.js — the power list and how stacks turn into stats.
// Numbers are modelled on the Rounds card stats as a starting point.
//
// Each card has `mods` applied once per stack:
//   hp: max-health change (+0.3 = +30%)   hpMul: health multiplier   dmg: damage change
//   atk: attack speed change (+0.25 = 25% faster fire, -1 = half as fast)
//   reload: seconds added to reload   reloadMul: reload time change
//   ammo, bounces, pellets: added      speed: bullet speed change   size: bullet size change
//   blockCd: seconds added to block cooldown   blockCdMul: block cooldown change
//   lifeSteal: fraction of damage dealt returned as health
//   anything else is a counter the sim reads by name (explosive, grow, poison, ...)
// `lines` are the stat rows shown on the card: [text, good?].
export const UPGRADES = [
  // ----- bullets -----
  { id: 'bouncy', name: 'Bouncy', color: '#3ec5ff', icon: 'M3 20 L9 6 L14 15 L21 4',
    desc: 'Bullets bounce.', mods: { bounces: 2, dmg: 0.25, reload: 0.25 },
    lines: [['+2 Bounces', 1], ['+25% Damage', 1], ['+0.25s Reload time', 0]] },
  { id: 'explosive', name: 'Explosive Bullet', color: '#ff7a2f', icon: 'M12 2 L14 9 L21 8 L15 13 L19 20 L12 16 L5 20 L9 13 L3 8 L10 9 Z',
    desc: 'Bullets explode on impact.', mods: { explosive: 1, atk: -1, reload: 0.25 },
    lines: [['Explosion on impact', 1], ['-100% Attack speed', 0], ['+0.25s Reload time', 0]] },
  { id: 'parasite', name: 'Parasite', color: '#8be04e', icon: 'M12 3 C17 8 19 12 19 15 A7 7 0 0 1 5 15 C5 12 7 8 12 3 Z',
    desc: 'Bullet damage is dealt over 5 seconds and heals you.', mods: { parasite: 1, lifeSteal: 0.5, hp: 0.3, dmg: 0.25, reload: 0.25 },
    lines: [['+50% Life steal', 1], ['+30% HP', 1], ['+25% Damage', 1], ['Damage over 5s', 0], ['+0.25s Reload time', 0]] },
  { id: 'grow', name: 'Grow', color: '#ffd447', icon: 'M4 12 A2 2 0 1 0 8 12 A2 2 0 1 0 4 12 Z M11 12 A3.5 3.5 0 1 0 18 12 A3.5 3.5 0 1 0 11 12 Z',
    desc: 'Bullets swell as they fly: +10% damage every 0.1 seconds.', mods: { grow: 1, atk: -0.5, reload: 0.25 },
    lines: [['+10% Damage per 0.1s flying', 1], ['Bullets grow', 1], ['-50% Attack speed', 0], ['+0.25s Reload time', 0]] },
  { id: 'poison', name: 'Poison', color: '#b6ff6a', icon: 'M8 3 H16 V6 L19 20 H5 L8 6 Z M10 12 A1 1 0 1 0 10.01 12 Z',
    desc: 'Bullet damage is dealt over 3 seconds.', mods: { poison: 1, dmg: 0.6, reloadMul: 0.3 },
    lines: [['+60% Damage', 1], ['Damage over 3s', 0], ['+30% Reload time', 0]] },
  { id: 'trickster', name: 'Trickster', color: '#ff6fa8', icon: 'M3 18 L8 6 L13 18 L18 6 L21 12',
    desc: 'Bullets get stronger every time they bounce.', mods: { trickster: 1, bounces: 2, dmg: -0.2, reload: 0.5 },
    lines: [['+80% Damage per bounce', 1], ['+2 Bounces', 1], ['-20% Damage', 0], ['+0.5s Reload time', 0]] },
  { id: 'seeker', name: 'Target Bounce', color: '#f15bb5', icon: 'M12 4 A8 8 0 1 0 12.01 4 Z M12 9 A3 3 0 1 0 12.01 9 Z',
    desc: 'After bouncing, bullets lock on to the closest player they can see, you included.', mods: { seek: 1, bounces: 1, dmg: -0.2, reload: 0.25 },
    lines: [['Homing after bounce (anyone in sight)', 1], ['+1 Bounce', 1], ['-20% Damage', 0], ['+0.25s Reload time', 0]] },
  { id: 'homing', name: 'Homing', color: '#ff70a6', icon: 'M4 20 C4 8 14 4 20 4 M16 4 H20 V8',
    desc: 'Bullets curve toward the closest player they can see. Careful: that can be you.', mods: { homing: 1, dmg: -0.25, reload: 0.25 },
    lines: [['Bullets home on anyone in sight', 1], ['-25% Damage', 0], ['+0.25s Reload time', 0]] },
  { id: 'remote', name: 'Remote', color: '#00f5d4', icon: 'M4 18 L10 12 L14 15 L20 6 M16 6 H20 V10',
    desc: 'Hold fire to steer your bullets with the mouse, like a tiny flight sim.', mods: { remote: 1, speed: -0.4, reload: 0.25 },
    lines: [['Steer bullets while holding fire', 1], ['-40% Bullet speed', 0], ['+0.25s Reload time', 0]] },
  { id: 'mayhem', name: 'Mayhem', color: '#00bbf9', icon: 'M2 16 L6 6 L10 16 L14 6 L18 16 L22 6',
    desc: 'Lots of bounces.', mods: { bounces: 5, dmg: -0.15, reload: 0.5 },
    lines: [['+5 Bounces', 1], ['-15% Damage', 0], ['+0.5s Reload time', 0]] },
  { id: 'bigbullet', name: 'Big Bullet', color: '#9b5de5', icon: 'M12 3 A9 9 0 1 0 12.01 3 Z',
    desc: 'Much bigger bullets, easier to land.', mods: { size: 0.75, reload: 0.25 },
    lines: [['Bigger bullets', 1], ['+0.25s Reload time', 0]] },
  // ----- gun -----
  { id: 'machinegun', name: 'Machine Gun', color: '#ff5d73', icon: 'M3 9 H17 V13 H3 Z M17 10 H21 V12 H17 Z M6 13 V17 H9 V13 Z',
    desc: 'Hold to spray. The only way to get rapid fire.', mods: { auto: 1, atk: 10, ammo: 12, dmg: -0.75, spread: 0.035, reload: 0.25 },
    lines: [['+1000% Attack speed', 1], ['+12 Ammo', 1], ['-75% Damage', 0], ['Less accurate', 0], ['+0.25s Reload time', 0]] },
  { id: 'buckshot', name: 'Buckshot', color: '#ff9f1c', icon: 'M4 12 L20 5 M4 12 L20 12 M4 12 L20 19',
    desc: 'Fire a spread of bullets.', mods: { pellets: 4, ammo: 5, dmg: -0.6, spread: 0.06, reload: 0.25 },
    lines: [['+4 Bullets', 1], ['+5 Ammo', 1], ['-60% Damage', 0], ['+0.25s Reload time', 0]] },
  { id: 'fastball', name: 'Fastball', color: '#2ec4b6', icon: 'M3 12 H15 M9 7 L15 12 L9 17 M15 7 L21 12 L15 17',
    desc: 'Very fast, flat bullets.', mods: { speed: 2.5, atk: -0.5, reload: 0.25 },
    lines: [['+250% Bullet speed', 1], ['-50% Attack speed', 0], ['+0.25s Reload time', 0]] },
  { id: 'steady', name: 'Steady Shot', color: '#43aa8b', icon: 'M4 12 H20 M12 4 V20 M12 8 A4 4 0 1 0 12.01 8 Z',
    desc: 'Faster bullets and more health.', mods: { hp: 0.4, speed: 1, reload: 0.25 },
    lines: [['+40% HP', 1], ['+100% Bullet speed', 1], ['+0.25s Reload time', 0]] },
  { id: 'combine', name: 'Combine', color: '#7b2cbf', icon: 'M5 8 H11 V16 H5 Z M13 6 H19 V18 H13 Z',
    desc: 'Fewer, harder-hitting bullets.', mods: { dmg: 1, ammo: -2, reload: 0.5 },
    lines: [['+100% Damage', 1], ['-2 Ammo', 0], ['+0.5s Reload time', 0]] },
  { id: 'careful', name: 'Careful Planning', color: '#577590', icon: 'M5 4 H19 V20 H5 Z M8 9 H16 M8 13 H16 M8 17 H12',
    desc: 'Slow, heavy shots.', mods: { dmg: 1, atk: -1, reload: 0.5 },
    lines: [['+100% Damage', 1], ['-100% Attack speed', 0], ['+0.5s Reload time', 0]] },
  { id: 'glass', name: 'Glass Cannon', color: '#caf0f8', icon: 'M8 3 H16 L14 12 L16 21 H8 L10 12 Z',
    desc: 'Double damage, half health.', mods: { dmg: 1, hpMul: 0.5, reload: 0.25 },
    lines: [['+100% Damage', 1], ['-50% HP', 0], ['+0.25s Reload time', 0]] },
  { id: 'quickreload', name: 'Quick Reload', color: '#7ef08a', icon: 'M12 4 A8 8 0 1 1 4.5 9 M4 4 V9 H9',
    desc: 'Reload much faster.', mods: { reloadMul: -0.7 },
    lines: [['-70% Reload time', 1]] },
  { id: 'scavenger', name: 'Scavenger', color: '#90be6d', icon: 'M4 18 L12 4 L20 18 Z M12 10 V14',
    desc: 'Each hit gives you a bullet back.', mods: { scavenger: 1, reload: 0.5 },
    lines: [['Hits reload ammo', 1], ['+0.5s Reload time', 0]] },
  // ----- body -----
  { id: 'large', name: 'Large', color: '#c58bff', icon: 'M4 4 H20 V20 H4 Z M8 8 V16 H16 V8 Z',
    desc: 'You get bigger and much tougher.', mods: { hp: 0.75, scale: 0.3 },
    lines: [['+75% HP', 1], ['Bigger body', 0]] },
  { id: 'leech', name: 'Leech', color: '#e63946', icon: 'M6 12 C6 6 18 6 18 12 C18 18 6 18 6 12 Z M9 12 H15',
    desc: 'Heal from every bullet.', mods: { lifeSteal: 0.75, hp: 0.3 },
    lines: [['+75% Life steal', 1], ['+30% HP', 1]] },
  { id: 'tank', name: 'Tank', color: '#6c757d', icon: 'M3 14 H21 V18 H3 Z M7 10 H15 V14 H7 Z M15 11 H21',
    desc: 'Huge health, slower gun.', mods: { hp: 1, atk: -0.25, reload: 0.5 },
    lines: [['+100% HP', 1], ['-25% Attack speed', 0], ['+0.5s Reload time', 0]] },
  { id: 'decay', name: 'Decay', color: '#b5838d', icon: 'M12 3 V12 L18 18 M12 3 A9 9 0 1 0 12.01 3 Z',
    desc: 'Damage you take is spread out over 4 seconds.', mods: { decay: 1, hp: 0.5 },
    lines: [['Damage taken over 4s', 1], ['+50% HP', 1]] },
  { id: 'chase', name: 'Chase', color: '#f9844a', icon: 'M3 12 H13 M9 7 L14 12 L9 17 M17 6 V18',
    desc: 'Run much faster toward your opponent.', mods: { chase: 1 },
    lines: [['+60% Speed toward enemy', 1]] },
  { id: 'taste', name: 'Taste of Blood', color: '#d00000', icon: 'M12 3 C16 9 18 12 18 15 A6 6 0 0 1 6 15 C6 12 8 9 12 3 Z M4 20 H20',
    desc: 'Dealing damage makes you faster for 3 seconds.', mods: { taste: 1 },
    lines: [['+50% Speed after dealing damage', 1]] },
  // ----- block -----
  { id: 'defender', name: 'Defender', color: '#e9e4f5', icon: 'M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z',
    desc: 'Block more often.', mods: { blockCdMul: -0.3, hp: 0.3 },
    lines: [['-30% Block cooldown', 1], ['+30% HP', 1]] },
  { id: 'tactical', name: 'Tactical Reload', color: '#a2d2ff', icon: 'M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z M9 12 H15',
    desc: 'Blocking reloads your gun.', mods: { tactical: 1, blockCd: 0.25 },
    lines: [['Block reloads', 1], ['+0.25s Block cooldown', 0]] },
  { id: 'refresh', name: 'Refresh', color: '#bde0fe', icon: 'M4 12 A8 8 0 0 1 18 7 M20 12 A8 8 0 0 1 6 17 M18 3 V7 H14 M6 21 V17 H10',
    desc: 'Hitting someone recharges your block.', mods: { refresh: 1 },
    lines: [['Hits reset block', 1]] },
  { id: 'empower', name: 'Empower', color: '#ffbe0b', icon: 'M13 2 L5 14 H11 L10 22 L19 9 H13 Z',
    desc: 'Blocking powers up your next shot.', mods: { empower: 1, blockCd: 0.25 },
    lines: [['Next shot after block: x2 damage', 1], ['+0.25s Block cooldown', 0]] },
  { id: 'teleport', name: 'Teleport', color: '#4cc9f0', icon: 'M4 12 H8 M10 12 H14 M16 12 H20 M16 8 L20 12 L16 16',
    desc: 'Blocking teleports you forward.', mods: { teleport: 1, blockCdMul: -0.3 },
    lines: [['Block teleports you', 1], ['-30% Block cooldown', 1]] },
  { id: 'shockwave', name: 'Shockwave', color: '#48cae4', icon: 'M12 12 A1 1 0 1 0 12.01 12 Z M12 7 A5 5 0 1 0 12.01 7 Z M12 3 A9 9 0 1 0 12.01 3 Z',
    desc: 'Blocking blasts nearby enemies away.', mods: { shockwave: 1, hp: 0.5, blockCd: 0.25 },
    lines: [['Block pushes enemies away', 1], ['+50% HP', 1], ['+0.25s Block cooldown', 0]] },
  { id: 'overpower', name: 'Overpower', color: '#ef476f', icon: 'M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z',
    desc: 'Blocking hurts enemies near you for 15% of your max health.', mods: { overpower: 1, hp: 0.3, blockCd: 0.25 },
    lines: [['Block damages nearby enemies', 1], ['+30% HP', 1], ['+0.25s Block cooldown', 0]] },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const OFFER_SIZE = 5;

export const BASE = {
  maxHp: 100, bulletDmg: 55, fireInterval: 0.3, mag: 3, reload: 2,
  bulletSpeed: 32, bulletGravity: 20, bulletSize: 1, bounces: 0, pellets: 1, spread: 0,
  blockCooldown: 4, blockTime: 0.35, lifeSteal: 0, scale: 1, move: 7.5,
};

export function computeStats(up = {}) {
  let hp = 1, hpMul = 1, dmg = 1, atkMul = 1, reloadAdd = 0, reloadMul = 1, ammo = 0, speed = 1, size = 1;
  let bounces = 0, pellets = 0, spread = 0, blockAdd = 0, blockMul = 1, lifeSteal = 0, scale = 1;
  const flags = {};
  for (const card of UPGRADES) {
    const n = up[card.id] || 0;
    for (let i = 0; i < n; i++) {
      for (const [k, v] of Object.entries(card.mods)) {
        switch (k) {
          case 'hp': hp += v; break;
          case 'hpMul': hpMul *= v; break;
          case 'dmg': dmg *= 1 + v; break;
          case 'atk': atkMul *= v < 0 ? 1 - v : 1 / (1 + v); break;
          case 'reload': reloadAdd += v; break;
          case 'reloadMul': reloadMul *= 1 + v; break;
          case 'ammo': ammo += v; break;
          case 'speed': speed += v; break;
          case 'size': size += v; break;
          case 'bounces': bounces += v; break;
          case 'pellets': pellets += v; break;
          case 'spread': spread = Math.max(spread, v); break;
          case 'blockCd': blockAdd += v; break;
          case 'blockCdMul': blockMul *= 1 + v; break;
          case 'lifeSteal': lifeSteal += v; break;
          case 'scale': scale += v; break;
          default: flags[k] = (flags[k] || 0) + v;
        }
      }
    }
  }
  const f = (k) => flags[k] || 0;
  return {
    ...BASE,
    maxHp: Math.max(1, Math.round(BASE.maxHp * hp * hpMul)),
    bulletDmg: BASE.bulletDmg * dmg,
    fireInterval: BASE.fireInterval * atkMul,
    mag: Math.max(1, BASE.mag + ammo),
    reload: Math.max(0.2, (BASE.reload + reloadAdd) * reloadMul),
    bulletSpeed: BASE.bulletSpeed * speed,
    bulletSize: BASE.bulletSize * size,
    bounces, pellets: 1 + pellets, spread,
    blockCooldown: Math.max(0.5, (BASE.blockCooldown + blockAdd) * blockMul),
    lifeSteal, scale,
    auto: f('auto') > 0,
    remote: f('remote') > 0,
    explodeRadius: f('explosive') ? 3 + 0.75 * (f('explosive') - 1) : 0,
    explodeFrac: f('explosive') ? 0.6 : 0, // explosion deals this fraction of bullet damage
    growDmg: 1.0 * f('grow'), // +100% damage per second of flight = +10% per 0.1 s
    growSize: 5 * f('grow'), // +500% size per second of flight
    dotTime: f('parasite') ? 5 : f('poison') ? 3 : 0,
    trickster: 0.8 * f('trickster'),
    seek: 6 * f('seek'),
    homing: 4 * f('homing'),
    flags,
  };
}
