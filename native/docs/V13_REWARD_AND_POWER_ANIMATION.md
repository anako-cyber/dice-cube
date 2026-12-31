# V13 reward and power-up presentation

V12 remains live; this candidate stays on the existing local review branch until approval.

## Reward paths
- Newly spawned map boxes enter with a short drop, one small landing bounce and a subtle glint; initial board rendering, unchanged snapshots and reconnect never replay spawn.
- Board acquisition starts from the real gift glyph in its numbered tile: a tiny pre-lift cap/glint, then a continuous flight to the measured attachment on the recipient.
- Lucky Roll starts from the gift emoji in the map notification; keep the bubble layout while the emoji travels. Both public variants share the server timeline across viewers. Exact source/destination rectangles determine the flight, with no change to game state or timer.
- Use, Keep and Discard are handled only after private server acknowledgement. A noninteractive exit copy softens the old dialog disappearing. Use hands off to the authoritative power cue; Keep's closed gift travels briefly via the recipient to inventory; Discard tosses the box away and reveals the existing private receipt only to the owner. No additional public reveal and no duplicated Use toast.
- Mine and placed Freeze Trap go to the tile, not the avatar. The real unarmed trap appears at visual landing; the trap triggers from the existing server rules.

## Individually distinguishable visual styles
Gift glint, Friendly Fire ember, Shield barrier, trap shield crossed barrier, Swap crossing arrows/pair motion, Teleport spiral, Freeze crystal/thaw, Break Ladders cracked rungs, Gravity downward tug or upward lift, Reverse Dice curved arrow, Double Dice two squares, Land Mine small tile placement/burst, Dash acceleration/trail, Anchor weight and lift, Lucky Charm clover, Heavy Dice weight, Cleanse sweep. All accents bounded to the pawn or tile; shared timing, final positions, status counts and RNG stay authoritative. Reduced motion stays respected.

## Direct contact versus chained effects
Ordinary dice landing directly at a snake head or ladder foot (including Shield/Break Ladders blocking it) uses a 150 ms contact beat. The next Live Event and motion start together; the snake slide/ladder travel duration remains unchanged. Gravity/Teleport/mine or other effect-caused chains retain the 750 ms landing pause; ordinary mine contact remains 180 ms with burst and recoil simultaneous. Podium queue allowance is never shortened.

## Tests
Retain all previous tests and add browser reward flow, two-browser observer gift source and privacy check, direct portal contact tests and Rust blind-payload comparison. Deterministic browser fixtures exercise public presentation without claiming they are stochastic live matches; the real WSS reward tests remain the authoritative server integration coverage.

User review: tighten Dash without making its speed feel slow. Maximum avatar stretch is 1.08 instead of 1.18; the 10–17px trail and activation accent remain bounded and rotate to the direction of movement. Original server duration and landing coordinates are unchanged. Dedicated desktop/320/390px regression measures all animation scales, actual trail width and exact destination.

Double Dice / visual-bound review: the user approved the normal Dash flash and Teleport's disappearance/reappearance; keep these movement styles intact. For the ten durable statuses, measure the future icon slot from an invisible strip before flight; the transfer now arrives precisely there. Animate the item's distinct tiny vector inside that actual badge slot, retaining its number and frame, and never leave a second floating icon overlapping the counter. The seven transient motifs use compact dimensions and bounded travel; Teleport retains its approved scale. Audit all seventeen motifs on 320/390/1440px, including visible counters and notice-icon containment.

Foreground transfer review: launch the traveling glyph in a layer above its notification, without moving the notification itself. Keep the exact board-coordinate endpoints; validate actual compositor stacking by hit-testing the overlapping glyph and notice across 320/390/1440px.
