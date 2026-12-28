# RUNG Motion V5 — gameplay motion and efficiency

The V4 artwork, five maps, room settings, 16 power-up mechanics, server RNG and anti-cheat remain in place. The server gained only bounded structured movement metadata and an unchanged-state polling fast path; it still exclusively determines game results.

## Motion
- Each server movement event publishes player ID, origin, destination and source, with monotonic sequence. Last 48 frames are retained even after the replay archive reaches its cap.
- Client uses a motion queue, not a guessed final-position transition. Dice roll face uses actual server result; regular movement moves through each zigzag tile with a gentle hop. Ladders use the ladder endpoints; snakes use the same centerline as the illustrated snake. Teleport fades across positions; Swap animates paired moves simultaneously; other effects receive distinct short feedback. All 16 item activations can display their title/feedback.
- Tokens are stable nodes in a compositor-only transform layer. Board textures and portal SVG remain cached across turns; item markers update only when their data changes. Motion uses CSS transform/opacity and native Web Animations, not animated left/top or full-board redraw.
- Visual queue speeds up when behind and snaps to authoritative state if backlog exceeds 14, the event window is missed, the board is resized, or the page goes into background. Resizing/reconnect/reduced motion never leaves the displayed token at an obsolete position. Roll and inventory actions are visually disabled for the short motion sequence; pending item dialog appears when motion finishes.
- Reduced-motion preference is honored; when motion is disabled, the same authoritative final state is displayed. Mobile drawer entry uses a short transform/opacity transition.

## Verification
- 13 Rust tests passed, including structured motion frame ordering/bounded buffer; 70 simulations from prior engine regression run in the suite.
- HTTP integration test: 6 independent sessions, strict anti-cheat unchanged, motion payload authoritative and ordered, media and replay round-trip.
- Sample full state at six-player room: 5,003 JSON bytes; unchanged-state response: 31 bytes (sample payload only, not a universal bandwidth or measured FPS claim). Browser polling now requests current state version and receives compact unchanged response when appropriate.
- Browser QA: created a validated chain map where any initial die result triggers dice → ladder → snake. Observed live motion phase selectors for dice, Tangga, and Ular; player final visual positions matched server history (0→1→21→15, and bot 0→3→41→35). After motion ended, Roll was enabled on the correct turn and there were no application-origin console errors. Original arena layout remained visible.
- Physical-device FPS and long-running production load are not yet benchmarked; no fixed FPS guarantee.
