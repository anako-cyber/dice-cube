# DICE-CUBE — Native recovery candidate, 30 Dec 2026

## Provenance and scope
The original deployed native executable (release 32618f6) was saved and used as
a read-only local behavioral oracle. Its exact Rust source checkout was not
recoverable. This candidate is a new, reproducible native Rust revision
reconstructed from source 350adc7. It is not binary-identical to 32618f6.
Production has not been restarted or modified by this recovery.

## Recovered behavior
- 2–6 player rooms, five map themes and five scaled trap difficulties; custom
  maps, server-generated random presets, practice bots.
- Stable player identity and ordered seats, server-controlled irreversible Ready,
  per-room color allocation, late join, invite status and slot counts, bounded
  departed player records, host migration and room cleanup.
- Same-room Continue, original-participant eligibility and host gate, reset
  per-round state, carry-over inventory and win counters.
- 16 power-ups, hidden queued rewards, private receipts, inventory sealing
  outside owner turn, Clear All, Freeze random branch, allowed trap tile 1,
  blocked 0 and 100, auto-roll 30s and server reward decision timeout.
- Authenticated REST mutations and realtime WebSocket state push, cookie-bound
  short-lived one-use ticket, origin validation, rate and message boundaries,
  server RNG, turn and version validation, idempotency and replay protection.
  Transport encryption in production requires HTTPS/WSS; browser payloads are
  not secrets. Server validates the action regardless of how a client creates it.
- GIF/WebP authenticated chat media, paste resize/conversion, 5 MB upper bound,
  fixed chat/history layout, timer/motion synchronization and profile customization.

## Newly integrated frontend
Home layout tightened for desktop and mobile; buttons keep geometry while
loading, use three-dot feedback and reject duplicate interactions; a resolved
Mystery Box closes before the receipt and subsequent box; timeout label reflects
inventory capacity. Dice Studio preview supports pointer hover, drag, swipe,
keyboard rotation and reset across five silhouettes. Gameplay roll via dice,
button and Space remains the same server-authoritative action.

## Evidence
- 24 Rust tests passed. Existing HTTP integration suite passed against both
  the original binary and the rebuilt native server, then the static release.
- Contract suite passed against both original and reconstructed servers:
  admission, Ready, profile, late join, forfeit, cleanup, Continue, rotation
  history, cookie, Origin, one-use ticket, heartbeat and realtime chat.
- Inactive room held at 290 seconds and deleted at 302 seconds in both binaries;
  invite preflight did not extend lifetime.
- Real Chromium 1440/390 and 390/1024 two-client test passed on the original
  frontend and integrated candidate: Ready, start, realtime chat, no redundant
  idle polling, duplicate roll suppression and genuine new-socket reconnect.
- Browser media test: pasted 11.5 MB PNG converted to WebP and resized to
  2048×1365, image fit on desktop/mobile, GIF bytes preserved, no JS errors.
- Earlier isolated UI fixture verified eight viewport sizes from 320 to 1920,
  accessible button states, sequential reward card/receipt, failed decision,
  timeout display and all five die gestures.
- All five maps checked for reachability and 3,000 simulations per map, with
  25 theme/difficulty combinations validated by HTTP tests.
- Linux x86_64 musl release build is a stripped static PIE; about 2.9 MiB.

No test proves that every random path, timing edge case or original internal
implementation is identical. Legacy edge/Wasm remains a historical adapter,
not a replacement for this native realtime release. Public production rollout
requires a backup, explicit room reset approval, and post-deploy HTTPS/WSS
smoke verification. This repository contains no private production player data,
server credentials, or original proprietary production executable.
