# V15 preview: reveal the used reward

V14 stays the production release until the user reviews this visual change.

- A blind Board or Lucky gift remains sealed until the server acknowledges Use.
- The brief private gift exit becomes one compact reveal of the acknowledged item icon and name. It stays fully readable for about 720 ms (940 ms total), then fades. The owner-only reveal is non-interactive and positioned above the mobile controls, away from the map.
- Double Dice or Self Freeze scheduled for a later personal turn is labeled “GILIRAN BERIKUTNYA”; no false active badge or earlier shared notification is created. Reduced motion displays the same reveal without animation.
- The observer sees only the existing shared map cue and the same authoritative movement. Keep stays sealed; Discard, Inventory Use, server deadlines, movement tempo and gameplay rules stay unchanged.
- Existing deterministic gift/observer fixtures now also check the reveal's identity, duration, privacy, viewport bounds, consecutive gifts and reduced motion. The real two-player reward effect test checks that only the acknowledged owner sees the revealed item.
