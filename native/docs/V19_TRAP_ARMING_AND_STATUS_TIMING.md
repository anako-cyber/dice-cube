# V19 – Trap activation and status timing

Native/Edge share the same gameplay and UI rules. An unarmed placed Land Mine
or Freeze Trap has independent `ownerSafe` protection. The first **opponent's
valid roll** arms fresh opponent traps at dice completion, before any pawn
movement. The owner stays protected, including during a Freeze skip. It also
arms on an eligible opponent contact caused by an independent power-up or
portal. The owner releases protection upon moving away or a valid stationary
roll (which re-lands logically and may trigger a trap immediately). No hit
from merely passing a tile or for automatic skipped turns. Arena traps start
armed, unprotected. If an owner leaves, their placement is left armed.

Server sends the board snapshot on the dice presentation frame; the browser
applies it after dice rotation, never at the beginning of the roll. Counters
and actual hits are unchanged; the shield, snake, ladder, bomb, freeze,
reward chain priority is preserved. `ownerSafe` defaults safely for previously
persisted traps: legacy unarmed traps acquire owner protection on arming;
legacy already armed traps remain fully active.

Lucky Charm still has a Use popup and two roll charges. After actual landing
and movement chains, an authoritative 260ms badge pulse indicates the Lucky
Box probability check. No new popup for a miss; a success retains the regular
Mystery Box notification. Heavy and Reverse show the first applicable roll
notification beforehand; Shield/Trap Shield/Break Ladders notify on Use and
actual block only. Anchor expires at next personal turn start. Swap excludes
Anchor-protected targets, and if all otherwise valid targets are protected,
it announces failure without an invented target or teleport animation.
Double Dice and Friendly Fire retain the tested V18 timing.
