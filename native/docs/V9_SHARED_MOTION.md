# V9 Shared presentation timeline and responsive actions

This change separates local feedback from shared gameplay presentation.

- On press, the requesting client gives immediate visual feedback and locks the
  control. It does not fabricate dice values, pawn locations, gift contents,
  Ready/Continue success, or game state. The dice has a tiny local press cue only.
- Each authoritative dice, movement or effect frame has a server epoch
  `motion.startAtMs` and `motion.durationMs`. A 280 ms shared lead allows
  delivery over WSS, then every full-animation client starts at the same time.
  A late snapshot seeks to elapsed keyframe time; expired events snap instead
  of replaying. Swap partners share one time window. Reduced-motion users may
  see the final snapshot sooner, but use the same server action gate.
- `motionUntilMs` is enforced by the native HTTP server for roll, use,
  decision, clear and continue. The next turn or decision keeps its full
  clock after the presentation window. No client timestamp or roll result is
  accepted as game authority.
- A private, viewer-only `ackActionId` and `ackRewardReceipt` lets WSS reconcile
  an accepted local action before a slower HTTP response, without duplicating
  the receipt or exposing mystery gifts to other players. Delayed or rejected
  requests preserve controls and report errors. The HTTP route remains the
  authoritative mutation path.
- Buttons respond instantly, with a loading overlay only after 550 ms.
  Text, emote and media chat get a local pending entry that is replaced by
  the actual server message or removed on rejection.
- Game History retains its fixed-size, top-first scroll behavior, with
  semantic accent bars and bold player names/numeric outcomes. Live Events
  sits above the board on desktop and mobile.

## Tests
`cargo test --locked`, `python tests/integration.py`,
`python tests/recovery_parity.py http://127.0.0.1:8781`,
`python tests/browser_shared_motion.py` (two real Chromium clients with an
artificial 460 ms observer delay and a held REST acknowledgement),
`python tests/browser_roll_response.py`, `python tests/browser_recovery.py`,
`python tests/browser_history.py` and `python tests/browser_media.py`.
The shared-clock test measures local and delayed clients' scheduled
end times and verifies the server refuses a premature next roll.
Network conditions and device rendering can cause real-world differences;
exact visual simultaneity on arbitrary networks cannot be promised.
