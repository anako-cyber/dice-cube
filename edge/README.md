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

## Deploy directly to Cloudflare Workers

The recommended **Durable Objects SQLite** backend runs the V17 Rust/Wasm
engine without activating D1 or R2. The Worker serves the unchanged frontend,
and a private GameStore object serializes room updates using SQLite. Media is
stored in a separate SQLite object per room, as bounded binary chunks, and
served only after the existing Rust authentication and media validation.
The UI still uses HTTP polling (not Native's WebSocket transport).

The Durable Objects variant follows Native's room data lifecycle: the last
human leaving immediately removes the room record and its associated media;
an internal alarm removes idle rooms after five minutes and closes expired
60-second Continue windows even if nobody is polling. Failed media cleanup
is recorded and retried by an alarm. An active Continue preserves the chat
and carried inventory as in Native; starting the next match resets replay.
Media and room records are logically deleted; downloaded files, browser
caches and Cloudflare's platform-managed backups are outside this guarantee.
Edge retains its bounded replay limit because its room snapshots have a size
guard. The D1/R2 variant below remains a separate compatibility option.

With a scoped Workers Scripts Edit token (account ID supplied separately):

```sh
cargo test --locked
cargo build --release --target wasm32-unknown-unknown --locked
node scripts/test-edge.mjs
node scripts/build.mjs --durable-objects
# DICE_MINIFLARE points to the pinned Wrangler installation's Miniflare module.
node scripts/test-durable.mjs
node scripts/cloudflare-durable-config.mjs
wrangler deploy --dry-run --config dist/durable/wrangler.json
wrangler deploy --config dist/durable/wrangler.json
node scripts/cloudflare-smoke.mjs --durable-objects
```

The existing 24-hour beta is the default. Use `--persistent` only when the
owner opts into continuing public hosting. SQLite Durable Objects are available
on Workers Free within its request, compute and storage quotas; no paid plan
is enabled by this configuration. Do not change accounts, DNS or other
Workers. Use a different Worker name if an existing deployment uses D1/R2.

### Alternative: D1/R2

Use an account-scoped API token with Workers Scripts, D1 and R2 permissions
(and Account Settings read permission). Never commit the token or account-specific
config. The optional [manual GitHub Actions workflow template](docs/deploy-edge.workflow.example.yml)
can be copied into `.github/workflows/deploy-edge.yml` by the repository owner.
It uses the repository secret `CLOUDFLARE_API_TOKEN` and the account ID supplied at dispatch.
It tests and builds first, provisions dedicated database and bucket names, and
verifies the published Worker. It does not change Native or DNS.

Alternatively, with Wrangler installed and credentials supplied through the
environment (not command-line arguments):

```sh
cargo test --locked
cargo build --release --target wasm32-unknown-unknown --locked
node scripts/test-edge.mjs
node scripts/build.mjs --cloudflare
node scripts/cloudflare-config.mjs             # inspect only
node scripts/cloudflare-config.mjs --apply      # prepare D1, R2 and ignored config
wrangler deploy --dry-run --config dist/cloudflare/wrangler.json
wrangler deploy --config dist/cloudflare/wrangler.json
node scripts/cloudflare-smoke.mjs
```

The default worker name is `dice-cube-edge` (override `DICE_EDGE_WORKER`).
Direct Cloudflare builds retain the original 24-hour beta unless explicitly
built with `--cloudflare --persistent`. The latter is suitable only when the
owner authorizes ongoing public hosting. D1 and the R2 bucket must be available
in the Cloudflare account; no billing subscription is activated by these
scripts. Existing resources are never deleted. A matching dedicated Worker is
updated only when its two bindings match the named resources; unrecognized
collisions stop the deployment. If a previous first deployment created the
resources but did not publish a Worker, inspect them and opt in using
`DICE_EDGE_REUSE_RESOURCES=yes` for that retry. Public asset and multiplayer
smoke checks are needed after every deployment, not just a successful build.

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
