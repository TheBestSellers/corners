// upgrades.js — the power list and how stacks turn into stats.
// Adding a power = add an entry here + handle its stat in sim.js.
export const UPGRADES = [
  {
    id: 'bouncy',
    name: 'Bouncy Bullets',
    desc: 'Bullets ricochet off floors and walls. +2 bounces per stack.',
    color: '#3ec5ff',
    icon: 'M4 20 L10 6 L14 14 L20 4',
  },
  {
    id: 'explosive',
    name: 'Explosive Bullets',
    desc: 'Bullets burst on impact and hurt everything in the blast.',
    color: '#ff7a2f',
    icon: 'M12 2 L14 9 L21 8 L15 13 L19 20 L12 16 L5 20 L9 13 L3 8 L10 9 Z',
  },
  {
    id: 'parasite',
    name: 'Parasite',
    desc: 'Hits steal 30% as health and poison the target for 3 seconds.',
    color: '#8be04e',
    icon: 'M12 3 C17 8 19 12 19 15 A7 7 0 0 1 5 15 C5 12 7 8 12 3 Z',
  },
  {
    id: 'large',
    name: 'Large',
    desc: 'You get bigger and gain 75% more max health.',
    color: '#c58bff',
    icon: 'M4 4 H20 V20 H4 Z M8 8 V16 H16 V8 Z',
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export function computeStats(up = {}) {
  const n = (k) => up[k] || 0;
  return {
    maxHp: Math.round(100 * (1 + 0.75 * n('large'))),
    scale: 1 + 0.3 * n('large'),
    bounces: 2 * n('bouncy'),
    explodeRadius: n('explosive') ? 2.6 + 0.8 * (n('explosive') - 1) : 0,
    explodeDmg: 14 * n('explosive'),
    lifeSteal: 0.3 * n('parasite'),
    poisonDps: 6 * n('parasite'),
    poisonTime: 3,
    bulletDmg: 18,
    bulletSpeed: 55,
    fireInterval: 0.16,
    mag: 10,
    reload: 1.3,
  };
}
