# V12 candidate — turn order and animation rhythm

Review build only. Base V11: `2be8c4314f77ff1749944bb9a8191eb22c6ea5e2`.

- New room option `turnOrder`: `random` (default; existing clients/presets remain compatible) or `join` (current host first, other humans by their server join order, then bots). Random mode shuffles all players with OS RNG on the server each fresh match. The established cyclic order remains until the next match, skipping inactive players. Later joins append to the active list.
- Server publishes shared `openingUntilMs`, blocks gameplay API while opening is displayed, and extends first-player deadline by the opening duration. Opening shows a compact actual turn-order reveal on the board for 2.6s; six avatars are staggered by 140ms with first seat highlighted. No pretend random outcome, no per-client RNG. Players panel shows join order before start, real turn order after start. The new room setting persists in saved presets (legacy presets default random).
- Base dice and movement durations / tempo modes unchanged. Post-movement landing settle is 340ms (was 170ms), real effect announcement 1250ms (was 900ms). Deferred Double/Heavy/Reverse activation policy remains unchanged. Podium followers hop 250ms with 90ms gap and 70ms lead (was 185/42/40); server reserves sufficient time for all six seats, including return and swap. All significant events remain authoritative and ordered; no gameplay advantage from animation.

## QA

- 36 Rust tests passed, including legacy settings, host-human-bot order, cyclic progression, fresh random shuffles, opening clock allowance and podium cadence.
- Full local HTTP integration passed: six independent players; first roll rejected during opening; exact 5MB media; maps and hazards; isolation and authoritative actions.
- Real browser with host + guest and four bots: join at 390px and 1440px; random at 320px; same order on both clients, no horizontal overflow, first human roll allowed only after opening; desktop and mobile lobby interactions remained usable.
- Podium fixtures with six avatars, 320/390/1440px: sequential vacancy filling, fixed start marker, return from mine, mid-motion snapshot preservation; GIF captured from local browser compositor.
- Actual browser render with deterministic public timelines uses new announcement and settle values: 320/390/1440px snake and trap transitions, compact landing protection and transfer cues. Five representative effect GIFs (shield, freeze trap, gravity, double dice, land mine). These are fixture-driven rare events, not live production RNG or six connected humans.
- No production edits or push prior to review. GitHub main stays V11. One working branch only; future deployment must sync exact source commit to Altare and verify main before cutover.

## Follow-up review: explicit chain landing pause

User requested a visibly stationary beat on a triggering tile before the next event, especially Gravity down → ladder up. The server now extends the preceding movement's settle window to at least **750 ms** only when a later visible movement/effect is already being scheduled in the same turn. This applies to any sequential trigger, not just portals, and preserves the previous live event while the pawn stands still. Ordinary movement retains its 340 ms settle; an already longer podium budget is never shortened. The two simultaneous Swap motions remain simultaneous and receive a consistent extended settle if they trigger another stage. The same shared timestamps gate client rendering and server commands; no extra client-only delay consumes decision or turn time.

- Added server regression test: Gravity → ladder → snake and Teleport → blocked snake; previous frame and replay each carry correct 750 ms settle across all three tempos. 37 Rust tests pass.
- Dedicated browser regression `browser_chain_pause.py` measures stationary screen coordinates, actual visible event text, and interval before subsequent motion/notice for Gravity → ladder, dice → mine → ladder and dice → shield. Capture uses real compositor timestamps and preserves elapsed time in the GIFs.

Measured in browser (320/390/1440 px): 735–768 ms stationary; 9 scenarios passed. Release HTTP integration passed. GIFs preserve measured compositor timestamps.
