# RUNG V6 — Random Arena & tempo

## Map presets
- Five fixed maps are directly selectable in Create Room. No editor required.
- Random Arena calls the server RNG. Each click generates a new layout and theme: 7–10 snakes, 7–10 ladders, 2–4 initial land mines, and 1–2 initial freeze traps. Unique trigger/endpoint squares, vertically directed portals, bounded horizontal span, no portal cycles, every square can reach exact 100. Random generator retries invalid candidates rather than delivering broken boards.
- Both home board and inline preview show the selected map; random trap markers are previewed in Power Ups. Classic remains pure snakes/ladders and never spawns traps/boxes.
- Generated layout is retained server-side by a random ID for 30 minutes. Creating a room uses exactly the selected map and hazard positions, not another random roll. Expired previews prompt regeneration. The generation registry is bounded and rate-limited; user-provided custom maps have hazard fields stripped.
- Initial mines and freeze traps are armed. Bomb Landing optional rule controls mine durability as before. Regular Mystery Box and all 16 items remain unchanged. Saving a Random room preset saves the random selection plus settings; loading generates a fresh map.
- The five themes retain V4 artwork and Motion V5 paths. Original fixed maps are unchanged.

## Tempo
| Tempo | Bot window | Human window | Reward decision | Animation duration multiplier versus V5 |
|---|---:|---:|---:|---:|
| Santai (default) | 6s | 60s | 28s | 1.75x |
| Normal | 4s | 45s | 20s | 1.25x |
| Cepat | 2s | 30s | 15s | 0.90x |

- Santai adds a brief 90ms beat between motion segments when not catching up.
- Current Turn stays on the event's player during animated movement. Timer displays an ellipsis until movement completes; then resumes real server countdown. Server remains authoritative, and visuals do not alter RNG or game outcomes.
- Old presets/clients without tempo default to Santai. Room settings become immutable for match; every client shares the same tempo.

## Actual verification
- 15 Rust tests passed, including 200 independently generated, distinct, reachable random layouts and trap/tempo invariants.
- HTTP suite passed: random preview exactly matches room geometry and hazards; two random button responses differ; Classic no traps; custom payload cannot inject initial traps; tempo deadlines validated; existing six-session, anti-cheat, chat, replay, and motion tests pass.
- Browser QA before final polish: clicked Random twice and inspected different IDs, snake/ladder counts, trap markers and theme. Started selected random Power Ups room with matching 7 snakes, 9 ladders, 4 mines and 1 freeze trap. Santai bot timer displayed 6 seconds; during player animation, current-turn name stayed fixed, roller disabled, and timer displayed ellipsis. After animation, current turn became Bot. No app-origin console errors.
- Final generator further bounds horizontal portal span and UI shows inline map preview. The same automated tests rerun successfully.
- No public deployment; demo is temporary Rust server in cloud browser.
