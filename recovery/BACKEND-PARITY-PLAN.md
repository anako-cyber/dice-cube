# Backend recovery contract (new revision, not original source)
Oracle is the preserved 32618f6 executable. Local-only synthetic rooms. Never
deploy baseline during recovery. Changes isolated to native; legacy edge must
remain distinctly labeled unless retested and reconciled.
- Room metadata: original creator, previous humans, stable join order, departed,
  continuing, wins, Continue deadline, continuedSession. Server room membership
  controls admission, color allocation, Ready, retention and cleanup.
- Reward: private RewardReceipt with outcome/item/source/number/remaining/detail;
  owner inventory sealed outside eligible pre-roll. Queue order/source, Freeze
  random activation, timeout and exact finish/walkover.
- Native HTTP: restricted payload actions, server clock, invite minimal view;
  session browser binding via HttpOnly Secure SameSite Strict cookie.
- WSS: 20s one-use ticket scoped room/player/browser, strict same origin, private
  state snapshots and JSON ping/pong, no mutation, bounded connections/messages.
  No state lock held across await. REST remains authoritative.
- Separate tests for admission, turn/end, privacy, continued room, reward,
  expiry, wrong/duplicate actions, socket authorization, reconnect, frontend.

## Verified local checkpoint
The original binary and rebuilt native server both passed the HTTP integration
suite (including 25 theme/difficulty combinations, 5 MB media boundary, strict
action envelopes, idempotent rolls and room isolation) and the dedicated recovery
contract suite (Ready, colors, late join, forfeits, immediate empty room removal,
Continue, rotation limit, cookie-bound WebSocket tickets, replay rejection and
realtime chat). Native Rust tests: 24 passed. Real Chromium: two pairs of desktop
and mobile viewports with original frontend, join/Ready/start, WSS chat, no idle
REST polling, duplicate roll suppression and reconnect. The release source
remains a behavioral reconstruction; these tests do not prove binary identity.
Production remains untouched.
