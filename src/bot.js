// bot.js — the training dummy. It produces the same `cmd` a human client sends,
// so bots and real players go through the exact same simulation code.
import { forwardOf, rightOf, playerCenter, muzzlePos, raycastLevel, ballisticDir, vec } from './sim.js';

export function createBotBrain(home) {
  return { home, phase: Math.random() * 10, jumpT: 2 + Math.random() * 3, shootT: 3, burst: 0, gap: 0 };
}

export function botCommand(world, bot, brain, target, opts, dt) {
  const cmd = { mx: 0, mz: 0, jump: false, fire: false, firePressed: false, block: false, yaw: bot.yaw, pitch: bot.pitch };
  if (bot.dead) return cmd;
  brain.phase += dt;
  const st = bot.stats;

  const tgtAlive = target && !target.dead;
  if (tgtAlive) {
    const d = vec.sub(playerCenter(target), playerCenter(bot));
    const h = Math.hypot(d[0], d[2]);
    const wantYaw = Math.atan2(-d[0], -d[2]);
    let dy = wantYaw - bot.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    cmd.yaw = bot.yaw + dy * Math.min(1, 6 * dt);
    cmd.pitch = Math.atan2(d[1], h);
  }

  if (opts.move) {
    // strafe side to side around its home spot
    const side = Math.sin(brain.phase * 0.7) * 2.5;
    const want = [brain.home[0] + side, 0, brain.home[2] + Math.cos(brain.phase * 0.45) * 1.5];
    const to = vec.sub(want, bot.pos);
    to[1] = 0;
    if (Math.hypot(to[0], to[2]) > 0.4) {
      const n = vec.norm(to);
      cmd.mz = vec.dot(n, forwardOf(cmd.yaw));
      cmd.mx = vec.dot(n, rightOf(cmd.yaw));
    }
    if ((brain.jumpT -= dt) <= 0) { cmd.jump = cmd.jumpPressed = true; brain.jumpT = 2 + Math.random() * 3; }
  }

  // block when an enemy bullet is about to arrive
  if (opts.block && bot.blockCd <= 0) {
    const c = playerCenter(bot);
    for (const b of world.bullets) {
      if (b.owner === bot.id) continue;
      const rel = vec.sub(c, b.pos);
      const dist = vec.len(rel);
      const closing = vec.dot(rel, b.vel) / (dist || 1);
      if (closing > 0 && dist / closing < 0.18) { cmd.block = Math.random() < 0.6; break; }
    }
  }

  if (opts.shoot && tgtAlive) {
    brain.shootT -= dt;
    brain.gap -= dt;
    const from = muzzlePos(bot);
    const goal = playerCenter(target);
    const blocked = raycastLevel(from, vec.norm(vec.sub(goal, from)), vec.len(vec.sub(goal, from)));
    if (!blocked && brain.shootT <= 0 && bot.reloadT <= 0) {
      // the dummy only takes the odd shot so you have time to play around
      brain.burst = st.auto ? 4 : 1;
      brain.shootT = 4 + Math.random() * 3;
    }
    if (brain.burst > 0 && bot.fireT <= 0 && brain.gap <= 0 && bot.reloadT <= 0) {
      const dir = ballisticDir(from, goal, st.bulletSpeed, st.bulletGravity);
      const spread = 0.04;
      cmd.aim = vec.norm(dir.map((v) => v + (Math.random() - 0.5) * spread * 2));
      cmd.fire = cmd.firePressed = true;
      brain.burst--;
      brain.gap = st.auto ? 0 : 0.45;
    }
  }
  return cmd;
}
