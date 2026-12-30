# V9 — Pawn status and trap durability

The map presents public, server-authoritative effect counters. No client-side
effect calculation, inventory reveal, or gameplay rule is introduced.

- Pawn annotation includes compact badges for Friendly Fire (on all active
  pawns), Freeze, Reverse Dice, Break Ladders, Heavy Dice, Shield,
  Shield Trap, Anchor, Lucky Charm, and queued Double Dice rolls.
- Icons show the exact remaining value from the server, with unit descriptions.
  Anchor's 1 denotes active until the owner's next turn; Double Dice counts
  queued extra rolls. Instant movement and Cleanse don't persist as buffs.
- The annotation travels with the pawn, including the start strip. Its name
  and status row are collision-laid out together; crowded tiles have a subtle
  color-matched leader to the actual pawn. Three chips are shown at most;
  additional effects are summarized by +N and listed in the Players card.
- Power presentation remains on the last visible snapshot until the
  authoritative motion queue is complete. On a roll, the counter does not
  decrement while the pawn is still animating. Reduced motion snaps to the
  final public state. Expired effects are removed, never fabricated.
- All Land Mine and Freeze Trap tiles display remaining hits, including 1.
  Unarmed traps use a muted icon, dashed lock/durability chip. Armed traps
  use solid colored counters. A trap's armed cue only flashes on its
  server-confirmed transition, after motion. The engine arms the trap only
  when its owner leaves its tile; another pawn cannot arm it. Zero-hit traps
  disappear. Existing map presets retain their preview traps.
- The status strip never exposes sealed inventory items. Historical replay
  does not display current/live effect counters as if they were historical.

## Verification
- 28 Rust tests, including exact owner-only trap arming, 2→1→removed mine
  durability, freeze consumption, and global turn counts across a skipped turn.
- Browser view-model fixtures (local only, no test endpoint): 1440, 820, 390,
  320px, six pawns with effects stacked on the map edge; twice randomized seat
  IDs, no overlapping/clipped annotation groups. Checks for sealed gifts,
  zero expiry, traps switching unarmed→armed after movement, decrement 12→11,
  and removal of zero-hit traps; actual rendered screenshot review.
- Existing real two-client shared motion, chat concurrency, power-up notice,
  and HTTP regression suite passed during development.
