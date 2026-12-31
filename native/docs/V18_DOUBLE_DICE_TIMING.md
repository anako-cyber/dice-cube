# Double Dice: reserve, main roll, extra roll

Both Native and Edge use the same authoritative rule and frontend. A bonus can
be reserved from a kept item or a pre-roll gift for the current personal turn;
a post-roll gift waits until the next playable personal turn. Freeze does not
consume reservations. The maximum of two bonus rolls per turn is unchanged.

- Reserve: the badge is visible but muted, without a shared activation popup.
  The private acquisition receipt still identifies the item to its owner.
- Main roll: badge remains muted throughout the dice, movement, chained
  landings, traps, and pending reward decisions.
- After all main roll resolution completes: server schedules one shared
  activation cue; the existing badge lights and animates in place. No repeated
  falling icon. `extraReady` distinguishes a playable/in-flight bonus from the
  still-reserved `extra` count; the displayed number includes the active bonus.
- Extra rolls: keep badge lit, reduce count as each bonus completes; do not
  repeat the activation popup for an uninterrupted stack. Win/turn end clears
  the active marker. A new post-roll gift remains reserved for next turn.
- Reverse and Heavy retain their existing notice at the first applicable roll;
  Shield/Shield Trap/Break Ladders have immediate armed status, actual block
  notices at contact, and existing consumption rules. Lucky Charm is an
  immediate probability buff, not a second roll. Friendly Fire is global,
  and Freeze skips personal turns instead of rolling.

Regression: server tests cover pre/post-roll gifts, frozen turns, two stacked
bonuses, main-roll snake/ladder chain plus pending reward, and no duplicate
activation. Browser tests verify the queued badge through the main movement,
activation at the landing position, bonus badge retained through motion, and
fade at completion, plus separate owner receipt and observer scenes.

## Friendly Fire landing counter

The dice animation retains the old global count; its first landing frame (or
stationary-roll resolution after the dice stops) decrements the global banner
and all pawn counters together. The current collision retains its eligibility
even on the last charge. Chains, including portal/trap displacement and gift
processing, continue unchanged and do not decrement again. Bonus rolls are
independent rolls; a skipped turn or item-only movement spends nothing.
