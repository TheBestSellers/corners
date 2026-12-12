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

Controls: WASD move, mouse aim, click shoot, right-click or Q block, Space jump, R reload, V first/third person,
F / M / B toggle dummy shooting / moving / blocking, K self-destruct (to test the power pick), H show controls.

## Rules

- Bullets have gravity and arc, so aim above far targets.
- Semi-auto: one shot per click, 3 shots, then an automatic reload. Machine Gun is the only way to hold-to-fire.
- Block (right-click or Q): a short shield. Any bullet that hits it is thrown back on an arc that lands on the shooter. Blocking also ignores explosions.
- When you die you're offered 5 random powers and pick one. Powers stack.

## Powers

| Power | Effect per stack |
|---|---|
| Bouncy Bullets | +2 ricochets off floors and walls |
| Explosive Bullets | Bullets burst on impact |
| Parasite | 30% life steal and poison for 3 s |
| Large | +30% size and +75% max health |
| Grow | Slower shots with floatier arcs that swell up in flight: +10% damage per 0.1 s airborne, +250% size per second |
| Machine Gun | Hold to fire, much faster, +7 ammo, less damage per bullet |
| Buckshot | +2 pellets in a spread, less damage per pellet |
| Homing | Bullets curve toward the nearest enemy |
| Heavy Rounds | +60% damage, bigger bullets, slower and droppier |
| Fast Bullets | 50% faster with a flatter arc |
| Quick Hands | 40% faster reload |
| Extra Jump | +1 mid-air jump |
| Deflector | Block recharges 40% faster and lasts longer |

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
