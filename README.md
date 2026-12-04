# PERIHELION POST

[![PERIHELION POST](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![Reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/banakaba619-pecut/perihelion-post/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![Rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard)

**Run the last mail route in a dying star system.**

You are the only courier left in a system whose star is dimming. Buy low,
slingshot past planets for free speed, and deliver cargo to stranded
stations before their lights go out.

**6 SYSTEMS · 18 STATIONS · 8 CARGOES · 12 DELIVERIES TO WIN**

## How to play

- **Trade.** Every station buys and sells 8 cargoes at prices that drift
  every turn. Buy ICE cheap at Ashmoor Depot, sell it dear at Lantern Post.
  Green ▲ and red ▼ arrows show where each price is moving.
- **Slingshot.** A route that passes near a planet offers a free gravity
  arc: **SLINGSHOT +38 SPEED — FUEL 0**. The arc is a commitment — you
  cannot brake mid-swing — but it banks speed that shaves fuel off your
  next route.
- **Deliver.** Stations post contracts: a cargo, a quantity, a payout and
  a turn deadline. Accept one to pin it to the HUD. Deliver on time and
  the station lights up; miss the deadline and it goes dark forever,
  market and all.
- **Survive.** Every flight costs fuel and turns. Refuel at any lit
  station (6 credits a unit). Every fifth turn the system throws an
  event at you: solar flare, dust storm, derelict hauler, shortcut,
  comet harvest, or a bonus from the old postmaster.

**Win:** complete 12 deliveries before the star dims (40 turns).
**Lose:** out of fuel with no credits to refuel, or the star dims first.

## Controls

- **Mouse:** click a station to plot a route (`ROUTE: 3 FUEL · 2 TURNS`),
  click FLY or SLINGSHOT to go, click BUY / SELL in the market table.
- **Keyboard:** Enter flies the plotted route, P / Esc pauses, M toggles
  sound, R restarts the run.

## Files

- `game/index.html` — the page; `game/css/style.css` — dark starfield theme
- `game/js/main.js` — boot, turn engine, input, events, shot staging
- `game/js/map.js` — seeded star map rendering (canvas)
- `game/js/economy.js` — price drift, buy / sell / refuel
- `game/js/contracts.js` — delivery contracts, deadlines, lighting stations
- `game/js/ship.js` — routes and slingshot physics
- `game/js/hud.js` — HUD, market table, contract board, route ledger, log
- `game/js/save.js` — in-memory run state, seeded RNG (mulberry32)
- `game/js/data.js` — 6 systems, 36 planets, 18 stations, 8 goods,
  24 contracts, 46 log lines

Everything runs offline from static files — no network, no build step.
Open `game/index.html` in a desktop browser, or serve the folder with
`node serve.ts` and visit the printed address.

## Build

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes a
deterministic `dossier.json` with `buildDossier` from
`vendor/makefun-game.ts`:

```sh
node main.ts
```

## License

MIT — see `LICENSE`.
