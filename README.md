# skyward-rings

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/achalyn/skyward-rings/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/achalyn/skyward-rings/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**SKYWARD RINGS** — an original chase-view flight game: **5 courses · 60 glowing target rings · 3 modes** (Course, Time Attack, Free Flight), flown from dawn through sunset and night to a storm crown over patchwork fields, a winding river, coast, mountains, a lit town and a home runway.

Thread the gold rings in sequence — centre hits pay 1,000 and grow your combo, near misses break it. The full instrument HUD shows altitude and speed tapes, a heading tape, a flight-director pitch ladder, throttle/fuel/hull bars, round dials, a minimap and a next-ring arrow. Mind the stall, the terrain, wind gusts and your fuel gauge; finish a course to unlock the next, earn up to three stars, and grease a runway touchdown for a landing bonus. Procedural WebAudio engine, wind and ring chimes; no assets, no network — every shape and sound is generated in code.

Controls: ←→ / A D bank and turn · ↑↓ / W S pitch (pull ↓ to climb) · Shift/Ctrl throttle · Space boost · B brake · mouse steers · P pause · M mute · R restart · Enter take off.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

The entry program (Node 22, standard library only) copies `game/` and `screenshots/` to the output directory and writes the judge's `dossier.json`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=tvfbjxfd&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
