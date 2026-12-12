// upgrades.js — the power list and how stacks turn into stats.
// Adding a power = add an entry here + use its stat in sim.js.
export const UPGRADES = [
  { id: 'bouncy', name: 'Bouncy Bullets', color: '#3ec5ff',
    desc: 'Bullets ricochet off floors and walls. +2 bounces per stack.',
    icon: 'M3 20 L9 6 L14 15 L21 4' },
  { id: 'explosive', name: 'Explosive Bullets', color: '#ff7a2f',
    desc: 'Bullets burst on impact and hurt everything in the blast.',
    icon: 'M12 2 L14 9 L21 8 L15 13 L19 20 L12 16 L5 20 L9 13 L3 8 L10 9 Z' },
  { id: 'parasite', name: 'Parasite', color: '#8be04e',
    desc: 'Hits steal 30% as health and poison the target for 3 seconds.',
    icon: 'M12 3 C17 8 19 12 19 15 A7 7 0 0 1 5 15 C5 12 7 8 12 3 Z' },
  { id: 'large', name: 'Large', color: '#c58bff',
    desc: 'You get bigger and gain 75% more max health.',
    icon: 'M4 4 H20 V20 H4 Z M8 8 V16 H16 V8 Z' },
  { id: 'grow', name: 'Grow', color: '#ffd447',
    desc: 'Slower shots that swell up as they fly: +10% damage every 0.1 seconds in the air.',
    icon: 'M4 12 A2 2 0 1 0 8 12 A2 2 0 1 0 4 12 Z M11 12 A3.5 3.5 0 1 0 18 12 A3.5 3.5 0 1 0 11 12 Z' },
  { id: 'machinegun', name: 'Machine Gun', color: '#ff5d73',
    desc: 'Hold to spray. Much faster fire and +7 ammo, but each bullet hits softer.',
    icon: 'M3 9 H17 V13 H3 Z M17 10 H21 V12 H17 Z M6 13 V17 H9 V13 Z' },
  { id: 'buckshot', name: 'Buckshot', color: '#ff9f1c',
    desc: 'Fire a spread of 3 pellets (+2 per stack). Each pellet does less damage.',
    icon: 'M4 12 L20 5 M4 12 L20 12 M4 12 L20 19' },
  { id: 'homing', name: 'Homing', color: '#ff6fa8',
    desc: 'Bullets curve toward the nearest enemy.',
    icon: 'M4 20 C4 8 14 4 20 4 M16 4 H20 V8' },
  { id: 'heavy', name: 'Heavy Rounds', color: '#9b5de5',
    desc: '+60% damage and bigger bullets, but they fly slower and drop harder.',
    icon: 'M12 4 A8 8 0 1 0 12.01 4 Z' },
  { id: 'fast', name: 'Fast Bullets', color: '#2ec4b6',
    desc: 'Bullets fly 50% faster with a flatter arc.',
    icon: 'M3 12 H15 M9 7 L15 12 L9 17 M15 7 L21 12 L15 17' },
  { id: 'reload', name: 'Quick Hands', color: '#7ef08a',
    desc: 'Reload 40% faster.',
    icon: 'M12 4 A8 8 0 1 1 4.5 9 M4 4 V9 H9' },
  { id: 'jump', name: 'Extra Jump', color: '#5cc8ff',
    desc: 'One more jump in mid-air per stack.',
    icon: 'M12 3 L19 11 H15 V14 H9 V11 H5 Z M9 17 H15 V20 H9 Z' },
  { id: 'deflector', name: 'Deflector', color: '#e9e4f5',
    desc: 'Block recharges 40% faster and lasts a little longer.',
    icon: 'M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z' },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const OFFER_SIZE = 5;

export function computeStats(up = {}) {
  const n = (k) => up[k] || 0;
  const mg = n('machinegun');
  return {
    maxHp: Math.round(100 * (1 + 0.75 * n('large'))),
    scale: 1 + 0.3 * n('large'),
    bounces: 2 * n('bouncy'),
    explodeRadius: n('explosive') ? 2.6 + 0.8 * (n('explosive') - 1) : 0,
    explodeDmg: 16 * n('explosive'),
    lifeSteal: 0.3 * n('parasite'),
    poisonDps: 8 * n('parasite'),
    poisonTime: 3,
    growDmg: 1.0 * n('grow'), // +100% damage per second of flight (10% per 0.1 s)
    growSize: 2.5 * n('grow'), // +250% size per second of flight
    pellets: 1 + 2 * n('buckshot'),
    spread: n('buckshot') ? 0.07 : 0,
    homing: 3 * n('homing'), // turn rate, rad/s
    bulletDmg: 34 * Math.pow(1.6, n('heavy')) * (mg ? 0.4 : 1) * (n('buckshot') ? 0.55 : 1),
    bulletSize: 1 * Math.pow(1.4, n('heavy')),
    bulletSpeed: 32 * Math.pow(1.5, n('fast')) * Math.pow(0.85, n('heavy')) * Math.pow(0.55, n('grow')),
    // Grow's slower bullets get lighter gravity too, so they keep roughly the same range
    bulletGravity: 20 * Math.pow(0.5, n('fast')) * Math.pow(1.25, n('heavy')) * Math.pow(0.3, n('grow')),
    auto: mg > 0,
    fireInterval: mg ? 0.1 / Math.sqrt(mg) : 0.3,
    mag: 3 + 7 * mg,
    reload: 1.5 * Math.pow(0.6, n('reload')),
    airJumps: n('jump'),
    blockCooldown: 4 * Math.pow(0.6, n('deflector')),
    blockTime: 0.35 + 0.1 * n('deflector'),
  };
}
