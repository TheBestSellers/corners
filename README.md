# Corners

A browser 3D shooter with blocky characters, toy blasters and a floating-platform arena.
Every time you die you pick a power, and powers stack.

This is milestone 1: single player against a training dummy that fires back, across 5 levels.

## Play locally

It's plain static files, no build step. Serve the folder and open it:

```
python3 -m http.server 8000
# open http://localhost:8000
```

Controls: WASD move, mouse aim, click shoot, right-click or Q block, Space jump, R reload, V first/third person,
F / M / B toggle dummy shooting / moving / blocking, K self-destruct (to test the power pick), H show controls.

## Rules

- A round ends when only one player is left standing. The next round starts on a random different level (5 levels in `src/level.js`).
- Levels have real physics props (cannon-es): columns and crates that get knocked around and tip over edges, breakable walls (50 HP, cracks show damage), and wrecking balls held by a 10 HP pin that swing through the level once the pin is shot. Players shove props by walking into them, and heavy things moving fast hurt.
- Every 2 rounds you lose, you're offered 5 random powers and pick one. Powers stack.
- Bullets have gravity and arc, so aim above far targets.
- Semi-auto: one shot per click, 3 shots, then an automatic reload. Machine Gun is the only way to hold-to-fire.
- Block (right-click or Q): a short shield. Any bullet that hits it is thrown back on an arc that lands on the shooter. Blocking also ignores explosions.

## Level editor

Open it from the start screen. Top, front, side and 3D views; place platforms, crates, columns, breakable walls, wrecking balls and both spawns; select, drag, rotate (R), copy (Ctrl+D), delete, undo/redo, and edit exact values in the side panel. Levels save to your browser, can be copied/pasted as JSON, and play-tested instantly. Saved levels join the random rotation unless you turn that off. The editor writes the same raw format as `src/level.js`, so a level can be pasted into the code to make it built-in.

## Powers

32 powers, with stats modelled on Rounds cards as a starting point. Base stats also follow Rounds:
100 HP, 55 damage, 3 ammo, 2 s reload, 0.3 s between shots, 4 s block cooldown.

The full list with every stat line is in `src/upgrades.js`. Each card is data (`mods`), so tuning is a one-line change.

## Layout

| File | What it does |
|---|---|
| `src/sim.js` | The whole game simulation: movement, collision, bullets, damage, death, upgrades. No three.js and no DOM. |
| `src/level.js` | Level boxes, spawn points and props (data only). |
| `src/props.js` | Physics props: columns, crates, breakable walls, wrecking balls (cannon-es, runs inside the sim). |
| `src/upgrades.js` | Power list and stat math. |
| `src/bot.js` | Training dummy. Produces the same input command a human sends. |
| `src/render.js` | three.js scene, characters, effects. Reads sim state, never writes it. |
| `src/main.js` | Input, fixed 60 Hz loop, HUD. |
| `src/sound.js` | Synthesized sound effects. |
| `src/editor.js` | Level editor. |
| `vendor/OrbitControls.js` | three.js orbit/pan camera controls (MIT). |
| `vendor/three.module.min.js` | three.js r170 (MIT). |
| `vendor/cannon-es.js` | cannon-es 0.20 physics (MIT). |

## Path to online multiplayer

The split above is deliberate:

1. **Hosting:** deploy this folder to Cloudflare Pages (connect this repo, no build command, output dir `/`).
2. **Rooms:** a Cloudflare Worker + Durable Object per match imports `sim.js` and `level.js` and runs `step()` at 60 Hz.
   Clients send the `cmd` objects that `main.js` already builds; the room broadcasts world snapshots over WebSocket.
   The client swaps its local `step()` call for "apply latest snapshot + predict my own player".
3. **Sign-in:** Google OAuth handled in the Worker (or Cloudflare Access), issuing a session cookie that the
   WebSocket upgrade checks. Display name and stats can live in D1.
