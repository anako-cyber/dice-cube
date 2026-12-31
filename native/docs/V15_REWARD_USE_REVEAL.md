# V15 preview: transform the used gift into its map notice

V14 stays production until the user reviews and approves the new preview.

- A blind Board/Lucky gift remains sealed until the private server acknowledgement. In the owner's browser the icon at the former gift dialog crossfades into the actual received item, then flies to the reserved icon slot of the existing map notification above the avatar.
- Immediate effects reuse exactly the canonical actor-anchored shared notification. Its name remains readable during the existing notice duration; no second bottom-screen toast and no additional server motion time. The owner flight lands before the canonical icon transfers onward, with a safe ordinary-notice fallback if the cue is already late.
- When an item waits for a future roll/turn with no immediate public cue, the owner sees a compact private balloon by their avatar, labeled “Giliran berikutnya” or “Roll mendatang” when appropriate. It does not claim activation or change the real status counter. It is cleared if the canonical cue appears so notifications do not overlap.
- In reduced-motion mode immediate effects use the existing static canonical notification; deferred receipts display their private label without the flying icon.
- Observers receive no private receipt or gift morph animation, and see the same public map effect/movement and server-authoritative result. Keep remains sealed; Discard and known Inventory Use are unchanged.
- Tests check the owner-only receipt geometry and morph, shared cue and final position, private queued item label, consecutive boxes, bounds on small and large screens, reduced motion, and existing real acknowledgement privacy.
