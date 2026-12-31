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

## Follow-up review: small contact detonation

An armed mine is an immediate contact hazard, never a status attached to a pawn. Ordinary mine contact now reserves only 90ms after landing, then a 110ms detonation cue before bounce. The compact map notice remains readable during bounce, not as an extra 1.25s stop. The consumed mine fades at contact and the flash stays centered on the tile (4 tiny sparks, <= 270ms); no icon travels or attaches to the pawn. If a departing START pawn has an already longer reserved serial podium animation, that shared rail budget remains intact. Mine-bounce → another portal still uses the previously agreed 750ms stationary landing. Freeze/Shield/gift visual transfers remain unchanged, as do protected mine behavior and durability.

QA: 38 Rust tests pass. Controlled browser fixture: contact to explosion 80–96ms, explosion to bounce 96–98ms, max visible ring 25.1px vs 34.1px tile at 390px; 20.1px vs 27.1px tile at 320px; 35.8px vs 65.5px tile at 1440px. No mine transfer/attachment at any recorded point. Bounce-to-ladder stationary pause 737–752ms. 390px stage transfer/protection, mine return-to-podium and mine effect fixture regression pass. GIF playback uses actual compositor timestamps.

User clarified the blast must originate from the icon in its own board square, not the cell center or notification. Final variant transforms the actual bomb DOM glyph to 💥 in place; ring/sparks are anchored to that glyph's measured center. The normal notification uses a static 💥 icon with title “Bom meledak”, separate from the actual exploding board glyph. If durability remains, the bomb glyph is restored after the brief burst; a consumed icon fades away. Dedicated regression confirms the original icon and ring share the same coordinates (within 2px), with no avatar attachment. Measured max blast diameter: 18.9/34.1px tile at 390px, 15.1/27.1px at 320px, 28.1/65.5px at 1440px. Explosion → rebound approximately 94–96ms; rebound-to-ladder hold 736–740ms. Full and actual cropped detail GIF captured.

## Follow-up review: valid trap placement and preserving rewards

Portal resolution order stays as agreed: snakes/ladders first, then traps at the landing square. Land Mine placement is invalid at START/FINISH, a snake head, or an existing mine when Bomb Landing replacement is disabled. A stored mine rejected by the server remains stored (no action count, gameplay version, or used-item stat change). A blind Use Now reward at an invalid square is instead kept in a free normal inventory slot; if full or automatically used without tactical inventory, it is held in a server-private reserve and automatically places one on a later legal playable personal turn. The reserve does not exceed the three-item manual inventory, does not reroll rewards, and remains through Continue like other inventory. Bots skip trying invalid stored mines. Clear All removes the manual inventory and reserve. Freeze's pre-existing 50:50 random Self Freeze/Trap rule and invalid-trap self fallback remain unchanged.

Land Mine and Freeze Trap placement on ladder feet is valid; each placement now includes a contextual warning that the trap can only hit a pawn failing to climb. Traps at ladder tops or snake tails resolve after traversal. Private UI hint and invalid-use message retain the item; previous error messages are cleared when switching items. Added two engine tests for preservation (stored, new, full, auto, valid next turn, private reserve) and real portal/trap priority (regular and Break Ladders, mine and freeze, ladder top and snake tail). 40 Rust tests pass; local HTTP integration and controlled browser UI fixtures pass at 320/390 px. Browser receipt/error fixtures demonstrate presentation; the engine tests verify actual state changes.

## Follow-up review: synchronized blast and recoil; context-only inventory copy

The earlier mine cue is now superseded: avatar and armed mine both hold still for 180ms after ordinary contact. At the exact same server timestamp the icon bursts in its original position and recoil begins (zero-length cue; no separate pre-recoil segment). The recoil keyframes react immediately rather than spending the first 10% stationary; measured explosion/recoil onset offset 0ms in local 320/390/1440px browser traces, with visible recoil within 70ms, no attached bomb. The 750ms hold remains for the following ladder after recoil lands. Full and zoom real-time GIFs captured. Server unit and local HTTP integration pass; 390px regression for mine return, protection/trap transfers, and mine effect also passes.

Inventory modal shows just the short item effect at normal squares. A specific invalid-placement notice appears only when the current square is invalid; foot-of-ladder hint appears only while at that foot. Detailed placement restrictions live in the separate Power-ups catalog and FAQ. Browser screenshots confirm normal, snake-head rejection, and ladder-foot variants; 320/390px presentation fixtures pass.

## Follow-up: consistent action availability

All disabled action buttons now have a neutral gray surface, readable muted label, no colored gradient, no shadow, no pressed state. Invalid Land Mine Use Item remains visible but is disabled by native button semantics; the location-specific hint remains and server validation is independent. Roll active state remains gold, waiting/locked state is neutral gray. Dice face remains readable without active click elevation. Mobile toasts also sit above the action dock. See `docs/UI_INTERACTION_RULES.md` for project-wide acceptance rules.

## Follow-up: local Roll response, shared main motion, and illustrated dice

The local player gets immediate visual anticipation on press, without altering the previous official face or roll number. The Rust server schedules the canonical roll at a 150ms lead; observers start from that shared timestamp, and late observers seek forward to the same end. Rejected rolls cancel anticipation and restore the last authoritative face. Pending buttons are muted blue and block repeat clicks; a short press cue and delayed three-dot loader distinguish processing from unavailable gray. Reduced-motion preference is respected. Keep all original customization choices and saved styles; new defaults add rounded matte illustrated wood and carved pips, with an equivalent CSS fallback.

## Follow-up: illustrated START podiums

The six player seats use small individually carved wooden feet below their avatars, with compact names directly beneath each. No horizontal name boxes or card backgrounds. A permanent labeled 0 marker is centered below tile 1. The existing shared queue choreography, first-pawn travel through 0, return placeholder, and sequential follow-the-leader hop cadence stay unchanged. Tests cover six seats, alignment and visual geometry, locked avatars, mid-flight chat, mine recoil return, and sequential vacancy fill at 320, 390, and 1440px.

## Follow-up: Freeze expiry melt

An expired attached Freeze badge now uses its existing 400ms expiry window to soften and squash the ice icon as two tiny (2px and 1.6px) cyan droplets fall locally and fade. The badge never detaches from the player or covers the board. Shield/Shield Trap/Break Ladders retain the separate fracture cue; dice effects retain their tumble cue; other expirations retain their fade. No effect duration, counter, server rules or reduced-motion behavior changes. A dedicated browser regression checks nonzero count, actual animated CSS droplets, removal, and reduced motion for board and podium at 320, 390, and 1440px.

User review found the first shrink-and-droplet treatment looked like a shrinking sticker. The replacement shows a tiny illustrated ice block whose SVG silhouette morphs irregularly into a spreading cyan puddle, with visible droplets and no scaling of the ice body. The local overlay lasts at most 650ms, never changes turn timing, stays attached, and is removed immediately when the effect is restored or reduced motion is active. Tests verify the actual changed path geometry, visible puddle/drops, cancellation and removal on board and podium.

Final Freeze review: the existing badge shell and remaining-count label stay unchanged while only the ice icon morphs to water. The SVG sits inside the original icon slot; the number remains visible and the puddle stays at full opacity until the entire badge fades together. The local expiry is at most 710ms and does not delay gameplay. Dedicated browser tests require unchanged badge geometry/background/border/count throughout the melt, and verify the puddle and count stay visible during the grouped final fade.
