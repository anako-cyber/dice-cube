# V15 preview: transform the used gift into its map notice

V14 stays production until the user reviews and approves the new preview.

- A blind Board/Lucky gift remains sealed until the private server acknowledgement. In the owner's browser the icon at the former gift dialog crossfades into the actual received item, then flies to the reserved icon slot of the existing map notification above the avatar.
- Immediate effects reuse exactly the canonical actor-anchored shared notification. Its name remains readable during the existing notice duration; no second bottom-screen toast and no additional server motion time. The owner flight lands before the canonical icon transfers onward, with a safe ordinary-notice fallback if the cue is already late.
- When an item waits for a future roll/turn with no immediate public cue, the owner sees a compact private balloon by their avatar, labeled “Giliran berikutnya” or “Roll mendatang” when appropriate. It does not claim activation or change the real status counter. It is cleared if the canonical cue appears so notifications do not overlap.
- In reduced-motion mode immediate effects use the existing static canonical notification; deferred receipts display their private label without the flying icon.
- Observers receive no private receipt or gift morph animation, and see the same public map effect/movement and server-authoritative result. Keep remains sealed; Discard and known Inventory Use are unchanged.
- Tests check the owner-only receipt geometry and morph, shared cue and final position, private queued item label, consecutive boxes, bounds on small and large screens, reduced motion, and existing real acknowledgement privacy.

## Complete gift landings (follow-up)

- Double Dice queued after a roll, Reverse Dice and Heavy Dice now continue from the private map notice into the measured existing badge slot. A newly acquired owner's badge reserves its layout invisibly until the glyph lands, then becomes visible in the correct pending/active style. Existing badges remain visible; if the compact status strip is full the private glyph lands on its +N group instead.
- The Double Dice pre-first-roll activation is a canonical shared notice despite its different event text; the owner receipt connects to that real notice and continues to the bright active badge at the original server timing.
- The private second flight cannot modify effect counters, player turns, server motion schedules or observer presentation. Reduced-motion or interrupted transitions immediately preserve the actual badge and remove temporary visuals.
- The dedicated full-gift browser suite records 20 separate representative owner-visible outcomes (all 16 power-ups plus Freeze Self/Trap, Shield Trap protection variants, Double Dice before/after roll and Break Ladders variants), with the existing motion and effect assertions. The Mystery Box acquisition-only scene stays covered by the old power-up and gift suites.

## Second visual and balance pass

The owner opens the saved gift in Inventory (one slot-to-detail transition)
and uses the now-known item icon from that detail panel to the map notice.
Only the owner sees the inventory. The existing authoritative notice starts
on the shared clock; the mobile drawer closes rather than blocking the map.
An initial status transfers into its real badge once. Refresh/activation with
an existing badge uses a bounded accent and counter update, with no second
falling emoji. Immediate movement (Gravity, Teleport, Swap) and Cleanse
use their distinct local accent and motion; their notices last 520ms. Dash alone drops a small transient side icon, which travels with its one movement and fades on landing; not a status. Mine and
Freeze Trap still land on the real cell. Friendly Fire displays the global
banner at activation; contact burns on the victim at the start of the
authoritative knockback, not as a travelling icon. Both Swap avatars retain
their independent movement accents.

Shield and Shield Trap now use charge semantics like Break Ladders: decrement
once per completed roll regardless of contact, or once per independent move
chain only if that shield actually blocks. A reward acquired after that roll
does not retroactively spend a charge. Status caps: Shield/Shield Trap 2,
Break Ladders/Reverse/Lucky Charm 2, Heavy 1, Double 2 bonus rolls per personal
turn, Freeze 2 skipped turns, Anchor 1 active and global Friendly Fire 16 rolls. Friendly Fire spends one per actual completed roll, including Double Dice bonus rolls; skipped turns and independent item movement do not spend one. Newly acquired post-roll Friendly Fire is not retroactively decremented.
A capped known item remains in inventory. A capped sealed reward may still
be kept or discarded; the generic rejection does not reveal its identity.
The private inventory slot's server-supplied validation is displayed in the
disabled Use button's explanation.

Swap: both real swap participants receive a small transient icon at the same cue, animated during their paired movement and faded on landing; no icon for a failed swap. The existing movement paths remain unchanged.

Gravity: a transient side icon follows the real upward/downward gravity movement, stretches gently in its direction and collapses on landing before a chained portal action. It is not a durable status.

Latest trap visual revision: a single Land Mine or Freeze Trap uses the
same moderate-size, slightly right-hand cell slot so the owner does not
hide it. Co-located objects occupy separate slots. Both unarmed icons
use the same dim opacity. The foreground notification glyph reaches its
final size in midair, then hands off by exact coordinate/size to the
actual tile glyph behind the pawn, which completes the descent without
a second scale animation. The small durability count appears at landing.
Detonation still occurs at that actual glyph's center.
