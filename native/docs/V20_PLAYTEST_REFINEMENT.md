# V20: ordinary-player playtest refinement
Based on the actual Native V19 match played on mobile emulation, without
forcing dice (Haru #1 after 19 rolls; full match 203 turns). V20 is a local
candidate, not a release. Native and Edge gameplay/UI stay aligned.

- Dash range tapers with position: 0–79 -> 3–8, 80–89 -> 3–6,
  90–94 -> 2–4, 95–99 -> 1–3. Clamped to 100, able to finish. Only
  Hardcore Lock or an already finished position makes Dash invalid. A
  rejected Use leaves the reward sealed, pending, and unconsumed; the
  owner sees the actual reason and can choose Keep if space exists or
  Discard. Full inventory never silently discards on an invalid Keep.
  Held Dash and locked Gravity remain in inventory upon a rejected Use.
  Automatically drawn invalid movement (non-tactical/bot) reports a no-op
  without animating a fake activation. Normal dice still requires exact finish; Dash can reach 100 directly.
  Reward weights and draw behavior are unchanged. Only random outcomes
  are position-biased: Shield/Shield Trap 2 charges and Freeze Trap vs
  Self Freeze share the existing movement-direction probability curve
  (90% favorable at 0–10, 50% at 41–59, 10% at 90–99). Fixed durations,
  global Friendly Fire, and Land Mine durability remain unchanged.
- A player card's tile, roll counter, winner/effect flags and ranking are
  presented from the same public motion-frame clock as the pawn; the server
  remains authoritative. Final ranking/Continue wait until the last
  presentation settles. The public frame now contains public stats/ranks,
  not inventory content or player secrets.
- Live Events retains the planned dice portal line but does not duplicate
  it at walk start; the actual portal/block event updates it at contact.
  Complete Game History remains unchanged.
- Bot thinking time is 2/1/1 seconds (Relaxed/Normal/Fast). Normal human
  turn, reward decisions, motion and chain pause durations are unchanged.
  The timer says Roll/Aksi/Bot during those stages instead of exposing a
  future phase's countdown; human actionable countdowns remain visible.
- Finish is a short 720 ms shared cue after the pawn lands at tile 100,
  with a tiny winner bounce and rank label. Continue's clock starts after
  the final presentation. Existing exact-finish and rank rules remain.
- Friendly Fire still sends the victim to **0**. The existing global
  counter sits on the top rim, with a continuous flame ring outside
  all four edges and the corners, leaving the wooden border uncovered.
  A reserved gutter prevents layout shifts and protects every playable tile.
  Its actual first-landing decrement, collision, and bomb/swap effects
  are unmodified.
- A private count on the mobile Inventory button shows how many sealed
  gifts remain; it never reveals contents to observers.
