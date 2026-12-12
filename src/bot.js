// bot.js — the training dummy. It produces the same `cmd` a human client sends,
// so bots and real players go through the exact same simulation code.
import { forwardOf, rightOf, playerCenter, muzzlePos, raycastLevel, vec } from './sim.js';

export function createBotBrain(home) {
  return { home, phase: Math.random() * 10, jumpT: 2 + Math.random() * 3, shootT: 1.5, burst: 0 };
}

export function botCommand(world, bot, brain, target, opts, dt) {
  const cmd = { mx: 0, mz: 0, jump: false, fire: false, yaw: bot.yaw, pitch: bot.pitch };
  if (bot.dead) return cmd;
  brain.phase += dt;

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
    const side = Math.sin(brain.phase * 0.7) * 4;
    const want = [brain.home[0] + side, 0, brain.home[2] + Math.cos(brain.phase * 0.45) * 2];
    const to = vec.sub(want, bot.pos);
    to[1] = 0;
    if (Math.hypot(to[0], to[2]) > 0.4) {
      const n = vec.norm(to);
      cmd.mz = vec.dot(n, forwardOf(cmd.yaw));
      cmd.mx = vec.dot(n, rightOf(cmd.yaw));
    }
    if ((brain.jumpT -= dt) <= 0) { cmd.jump = true; brain.jumpT = 2 + Math.random() * 3; }
  }

  if (opts.shoot && tgtAlive) {
    brain.shootT -= dt;
    const from = muzzlePos(bot);
    const to = vec.sub(playerCenter(target), from);
    const dist = vec.len(to);
    const blocked = raycastLevel(from, vec.norm(to), dist);
    if (!blocked && brain.shootT <= 0) {
      brain.burst = 3;
      brain.shootT = 1.8 + Math.random();
    }
    if (brain.burst > 0 && bot.fireT <= 0) {
      const spread = 0.05 + dist * 0.003;
      const aim = vec.norm([
        to[0] / dist + (Math.random() - 0.5) * spread * 2,
        to[1] / dist + (Math.random() - 0.5) * spread * 2,
        to[2] / dist + (Math.random() - 0.5) * spread * 2,
      ]);
      cmd.fire = true;
      cmd.aim = aim;
      brain.burst--;
    }
  }
  return cmd;
}
