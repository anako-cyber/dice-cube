# DICE-CUBE Edge

Public beta adapter for the original Rust game engine. The game rules execute in Rust/Wasm; the Worker hosts HTTP/HTML and persists shared room state with D1 revision compare-and-swap, media with private R2 objects. There are no client-generated dice or movement outcomes.

## Build / test
Install Rust stable and run:
```sh
rustup target add wasm32-unknown-unknown
cargo test --locked
cargo build --release --target wasm32-unknown-unknown --locked
node scripts/build.mjs
node scripts/test-edge.mjs
```
Node 22+ required for the SQLite test harness. The game uses the existing Vanilla HTML/CSS/JS frontend. The hosted build requires an ES module Worker with the bundled Wasm module, DB (D1) and BUCKET (R2) bindings; apply SQL files in drizzle/ in order. The manifest's project ID is account-specific. The public build expires 24 hours from build (modify only if another test window is authorized). Native server and Docker support remain separate.

### Beta scope
- Polling triggers the Rust turn timer, not a background service while everyone is offline.
- Replay cap 1200 events to keep room state under D1 row limits; native version retains 20,000.
- Room inactivity expiration one hour, generated maps 30 minutes, media up to 5 MB per file/24 MB per room.
- Mystery Box contents hidden in server snapshots for all players before choice; Keep reveals to owner, Use applies, Discard is blind. Inventory can use one item or Clear All; no individual discard. Gravity direction is randomly resolved on activation.
- Backend anonymous users use private reconnect tokens; no actual user account identity required.
