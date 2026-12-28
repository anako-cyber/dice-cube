# RUNG Frog Hop V8

## Difficulty
- Easy = 3 snakes, 2 land mines, 1 freeze trap; Medium, Hard, Very Hard, Extreme = 2×–5× exactly. Eight ladders stay constant for random layouts. Five original fixed map presets remain as authored, independent of the five scalable levels. Choose any of five themes or random theme with any level.
- Level selector generates immediately; Random Arena rerolls the current level/theme. Room presets retain these settings. Preview and room use the exact server-registered randomized map.
- In Map Lab choose Manual (free layout, no initial hazards) or a level and Isi template level. Edit ladder/snake pairs, custom name and palette. Exact snake count required for chosen level. Server rederives stable hazard coordinates from validated geometry; submitted hazard coordinates are discarded. Save persists the map locally; create revalidates it. Classic mode never activates mines or freeze traps.
- Random layouts: unique trigger and endpoint cells, bounded horizontal span, no cycles, guaranteed possible finish via exact 100 from any square.

## Motion
- Santai: 205 ms baseline per numeric hop × 1.75 = 358.75 ms. Six hops about 2.15 s plus rendering overhead, previously about 1 s. Each hop has crouch squash, takeoff stretch, raised apex and landing squash/settle. Reverse dice uses the same route backwards.
- Dice tumbles for 640 ms × 1.75 (~1.12 s), changes decorative faces and settles on the authoritative number. Snake travel follows the same 37-point centerline as the artwork; arc-length timing, smooth slowdown, 1.38–2.77 s on Santai. Mine knockback and ladder climb are also smoother. Transform-only WAAPI (no per-frame board relayout).
- Server adds a bounded animation allowance to the next turn/reward deadline, including poll latency. Client gates controls through the actual sequence, keeps current turn label stable, respects reduced motion and resyncs on resize/background. Dice and positions remain server-authoritative.

## Verification
- 17 Rust unit/simulation tests pass; 200 distinct generated layouts across all five levels.
- 25 theme × level HTTP configurations, exact trap counts, server preview parity, custom level validation, crafted-trap rejection/recomputation, Classic exclusions, extended next clock, V7 chat 5 MB, multiplayer and anti-cheat regressions all pass.
- Chromium cloud test used identical production code plus a temporary isolated test-only harness. Verified visible UI across all five levels and selected theme, Classic trap removal, custom Extreme preview and saving; six hops measured 2207 ms; snake path measured 1383 ms for the test distance; actual roll displayed tumbling and the correct server number, controls gated, final visual positions matched server. No game-origin console errors. No physical mobile or cross-network multiplayer performance claim.
- To reproduce browser harness, make an isolated source copy, append tests/browser_v8_harness.js to web/app.js, compile that copy, open in Chromium with a fresh local session. Never append it to a production build; the harness creates QA game data.
