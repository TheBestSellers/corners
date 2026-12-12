# Corners

A browser 3D shooter with blocky characters, toy blasters and a floating-platform arena.
Every time you die you pick a power, and powers stack.

This is milestone 1: single player against a training dummy that fires back.

## Play locally

It's plain static files, no build step. Serve the folder and open it:

```
python3 -m http.server 8000
# open http://localhost:8000
```

Controls: WASD move, mouse aim, click shoot, Space jump, R reload, V first/third person,
F toggle dummy shooting, M toggle dummy moving, K self-destruct (to test the power pick), H show controls.

## Powers

| Power | Effect per stack |
|---|---|
| Bouncy Bullets | +2 ricochets off floors and walls |
| Explosive Bullets | Bullets burst on impact (14 damage, radius grows with stacks) |
| Parasite | 30% life steal and 6 dps poison for 3 s |
| Large | +30% size and +75% max health |

Add a power by adding it to `src/upgrades.js` and handling its stat in `src/sim.js`.

## Layout

| File | What it does |
|---|---|
| `src/sim.js` | The whole game simulation: movement, collision, bullets, damage, death, upgrades. No three.js and no DOM. |
| `src/level.js` | Level boxes and spawn points (data only). |
| `src/upgrades.js` | Power list and stat math. |
| `src/bot.js` | Training dummy. Produces the same input command a human sends. |
| `src/render.js` | three.js scene, characters, effects. Reads sim state, never writes it. |
| `src/main.js` | Input, fixed 60 Hz loop, HUD. |
| `src/sound.js` | Synthesized sound effects. |
| `vendor/three.module.min.js` | three.js r170 (MIT). |

## Path to online multiplayer

The split above is deliberate:

1. **Hosting:** deploy this folder to Cloudflare Pages (connect this repo, no build command, output dir `/`).
2. **Rooms:** a Cloudflare Worker + Durable Object per match imports `sim.js` and `level.js` and runs `step()` at 60 Hz.
   Clients send the `cmd` objects that `main.js` already builds; the room broadcasts world snapshots over WebSocket.
   The client swaps its local `step()` call for "apply latest snapshot + predict my own player".
3. **Sign-in:** Google OAuth handled in the Worker (or Cloudflare Access), issuing a session cookie that the
   WebSocket upgrade checks. Display name and stats can live in D1.
