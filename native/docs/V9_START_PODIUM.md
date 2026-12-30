# V9 — Start podium and reward receipt sequencing

- Position zero is presented on individual player-identified podiums in
  the START rail. The rail is derived from the visual pawn positions, not
  immediately from the final server snapshot.
- When the shared roll movement starts, the moving pawn originates at the
  actual local podium avatar's geometry. Its first hop crosses the board
  edge and grows to map scale; the server adds 160ms to the 0↔map dice
  segment before tempo scaling, so all observers retain one timeline.
- Vacated podiums close the gap with a small 230ms hop. Hardcore players
  who did not qualify remain in their own seats. Unrelated state/chat
  updates preserve the podium nodes; a late observer uses the shared
  elapsed timeline. Returning to 0 reserves the player's own queue slot
  until the pawn lands, then reveals its podium. No fake shared state.
- On a successful server decision (Use/Keep/Discard), the resolved reward
  dialog is force-hidden before the in-map effect (Use) or private receipt
  toast (Keep/Discard) can paint; the next genuine
  reward or inventory dialog removes that presentation-only class.
  No reward is optimistically claimed. Server validation remains unchanged.

## Verification
- Browser visual fixture at 1440/390/320: middle Hardcore pawn departs
  while the others remain locked; launch keyframe originates below board,
  survivors hop to close the gap, chat snapshot preserves queue DOM, and
  a returning pawn reserves/restores its original position in the queue.
- Real two-browser roll (including a delayed observer) and a real chat
  during the start hop keep the shared timeline, correct podium membership
  and one chat acknowledgement.
- Actual mystery box Keep: computed dialog display is none before
  receipt paint, no overlap and no duplicate inventory.
- Browser status badge/armed/unarmed, effect notice, and HTTP integration
  regressions also passed.

## Land Mine presentation
A mine uses the existing 900ms server-timed Land Mine notice to blink at
its actual tile. At the movement frame it emits one small deterministic
ring and six brief sparks; the pawn follows a launch arc with a landing
squash/rebound. Both use the existing epoch/duration, with no delay added
by the client. If the mine sends the pawn to 0, the motion targets that
player's podium (not the same shared point as other pawns). The counter
and armed status remain consistent with the presented state until landing.
Reduced-motion mode skips these transient visuals.

Local middle-podium QA includes a tile-1 mine returning the pawn to 0:
blink starts first, burst follows after the notice, the target podium is
reserved, then the pawn and queue settle and the exhausted mine disappears.
