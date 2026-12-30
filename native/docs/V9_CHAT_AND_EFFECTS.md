# V9 — Independent chat and readable power-up effects

## Independent request lanes
- The browser has one gameplay action lock and a separate chat action lock.
  Text, quick chat, emotes and media use the latter. Chat can be sent while
  a roll is pending; a pending chat does not disable any otherwise legal roll
  button, die click, Space shortcut, inventory or room action.
- The server keeps the snapshot version for ordering, and gameplayVersion for
  the last gameplay mutation. A non-chat action with a revision in that
  inclusive interval is valid: chat alone cannot make the action stale.
  Any actual gameplay mutation still invalidates older gameplay requests.
- The authenticated player receives separate ackActionId and ackChatId;
  chat cannot overwrite the private gameplay reward receipt. The two lanes
  have independent bounded action ID deduplication and rate limits.
- WSS snapshots continue while chat is in flight, and stale HTTP responses
  cannot overwrite newer snapshots. Results, RNG, phases, motion gate,
  identity and media validation remain server-authoritative.

## Power-up presentation
- Each of all 16 power-up activations inserts a 900ms synchronized effect
  introduction in the shared server event timeline. A timed notice in the
  fixed Live Events strip appears first, without covering the board.
- The movement animation for Swap, Gravity, Teleport and Dash starts only
  after the introduction; simultaneous Swap still schedules both pawns
  together. Land Mine and Friendly Fire triggers also announce before
  movement; status and trap changes are presented after the shared queue.
- The active Reverse Dice and Heavy Dice effects are announced before
  the affected roll. Freeze, shield blocks, Break Ladders blocks, extra
  roll and Mystery Box notifications are readable timed events. Skipped
  motion respects client preference; the server still gates actions.
- The private Use receipt (which may contain the outcome or final position)
  is displayed after the shared effect finishes. Keep/Discard receipts remain
  responsive and sealed-inventory rules are unchanged.
- History and Live Events use semantic emoji and bold names, positions and
  readable item names, with raw event text retained for correct scroll
  deduplication. No markup from chat or names is interpreted.

## Verification
- 27 Rust tests including an exhaustive test of all 16 power-ups, notice
  durations and notice-before-movement ordering.
- HTTP integration asserts that a roll composed before a chat update
  remains valid, whereas stale gameplay versions still fail.
- Browser concurrency: text, animated emote and GIF upload held concurrently
  with a real roll; gameplay and chat WSS acks are private and independent,
  reversed HTTP replies do not duplicate or regress state.
- Real Gravity reward in two browser sessions: 900ms notices end about 1ms
  apart and actual pawn movement starts after the notice in both browsers.
- History icon/scroll tests at 1440, 820 and 390px, media and existing shared
  motion, input, history and reward regression checks.
