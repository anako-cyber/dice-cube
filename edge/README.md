# DICE-CUBE Edge

Cloudflare Worker adapter for the authoritative native Rust game. The Rust/Wasm
engine and browser assets track the Native edition, including room-scoped guest
name suffixes, mobile setup gestures, turn ordering, Hardcore queue rotation,
power-up/reward presentation, and ordinary/overshoot/stationary trap resolution.
The Worker persists room state through D1 revision compare-and-swap and holds
chat media in private R2 objects. Dice and movement outcomes remain server-owned.

## Build / test / local preview

Install Rust stable and Node 22+:

```sh
rustup target add wasm32-unknown-unknown
cargo test --locked
cargo build --release --target wasm32-unknown-unknown --locked
node scripts/test-edge.mjs
node scripts/preview-edge.mjs
```

The local HTTP preview uses the actual Worker/Wasm and SQLite/R2 stand-ins on
`127.0.0.1:8788` (override PORT if necessary); it is not a production deployment.
Existing Native browser tests can exercise that URL where they do not require
Native-only WebSocket behavior. A hosted bundle additionally needs the
account-specific `.openai/hosting.json` (see example), DB (D1) and BUCKET (R2)
bindings, and all SQL files in `drizzle/` applied in order. Run
`node scripts/build.mjs` only after configuring the hosting manifest.

### Transport and storage differences

- Edge uses HTTP polling and D1 CAS, not Native's WebSocket push. A common
  server-clock animation schedule is retained, but high polling latency may
  cause peers to begin a visual timeline at different times. Native WebSocket
  timing guarantees cannot be assumed here. Polling advances server turn timers
  only while somebody is polling; there is no background match tick.
- Replay cap remains 1,200 events (Native 20,000); recent motion frames are retained.
  D1 room state has a 1.75 MB guard; historical replay may be shortened to preserve live matches. Room inactivity expires after one hour, generated
  maps after 30 minutes; media is capped at 5 MB/file and 24 MB/room.
- Private reconnect tokens, pending rewards, action acknowledgements, rates and
  inventory remain private. Reward choices and receipt privacy use the current
  engine's sealed/owner-only presentation rules. R2 media requires room auth.
- Legacy V8 stored rooms can deserialize the new fields with defaults and update
  their version, join-order and receipt baseline without replacing player
  tokens/identity. In-flight legacy matches use current gameplay semantics after
  loading; a clean/new room is preferred for visual parity, not a reset of old
  stored data. Old replay frames lack new presentation metadata; do not treat old
  history as newly animated motion.
- The original public beta build expires 24 hours from build. Keep this policy
  unless the owner authorizes a different window. Native/Docker stays separate.

Cloudflare production hosting is not assumed deployed merely by a successful
local Rust/Wasm build or local adapter test.
