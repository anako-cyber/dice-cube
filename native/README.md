# DICE-CUBE — Frog Hop V8 — Ular Tangga Multiplayer Web (Rust)

Satu server Rust/Axum yang menyajikan frontend HTML/CSS/JavaScript dan seluruh game logic. Game dapat berjalan di browser tanpa instalasi frontend. Project baru dibangun dari spesifikasi V2 karena source game lama tidak diberikan.

## Jalankan di Windows (PC/laptop)
1. Instal Rust stable dari situs resmi https://rustup.rs (Rust MSVC biasanya meminta Microsoft C++ Build Tools; ikuti installer).
2. Ekstrak ZIP ke folder biasa, bukan dalam ZIP.
3. Klik dua kali `start-windows.bat`, atau pada PowerShell di folder project jalankan:
   ```powershell
   cargo run --release --locked
   ```
4. Tunggu tulisan `DICE-CUBE V8 — http://localhost:8080`. Buka **http://localhost:8080/**.
5. Biarkan terminal server terbuka. Untuk main solo, pilih kapasitas 2–6, bots 1–5, buat room dan mulai. Untuk teman pada LAN, mereka membuka `http://IP-PC-HOST:8080`, pilih nickname/token berbeda, join menggunakan kode room. Izinkan firewall untuk jaringan privat bila perlu. Tidak perlu install game pada setiap perangkat.

Linux/macOS: `./start.sh` atau `cargo run --release --locked`. Rust dapat mengompilasi kode ini di Windows juga; build Windows belum diuji di lingkungan Windows.

## Online dari jaringan berbeda
Jalankan server yang sama pada VPS/container dengan HTTPS reverse proxy dan firewall. Contoh Docker:
```sh
docker build -t rung-v3 .
docker run --rm -p 8080:8080 rung-v3
```
Gunakan TLS/reverse proxy untuk akses publik; jangan membagikan reconnect token. Server ini belum dipublikasikan di domain internet permanen. Hosting static biasa tidak dapat menjalankan executable Rust native. Room bersifat in-memory; restart server menghapus room, chat dan replay aktif. Jangan gunakan untuk turnamen berbayar/produksi besar tanpa hardening tambahan.

## Fitur V8 (termasuk V3–V7)
- Room 2–6 pemain dengan custom nickname, avatar, warna, bentuk pion, ready/kick/host migration/reconnect, per-room isolation.
- Classic dan Power Ups; Hardcore, Tactical Inventory, Bomb Landing; 16 item termasuk lima item V2: Dash, Anchor, Lucky Charm, Heavy Dice, Cleanse.
- Lima map bertekstur: empat map asli V2 (Emerald Meadow, Jungle Ruins, Frozen Peaks, Neon District) serta Volcanic Forge baru.
- Map Lab: mode Manual dan 5 template level otomatis yang dapat disunting, pasangan petak ular/tangga, preview, validasi server (no cycle, exact 100 reachable). Simpan custom map di browser dan pilih dari Create Room; server memvalidasi ulang dan mengunci map untuk match.
- Practice 1–5 bot. Bot membuat aksi legal di server; mode latihan sendiri ataupun campuran pemain dan bot.
- Room Preset disimpan di browser; Quick Chat preset dan pesan custom dapat disimpan; custom text chat, enam emote GIF animasi original.
- Paste/upload PNG, JPG, BMP, AVIF, GIF atau WebP. Foto/screenshot statis otomatis diubah ke WebP, diperkecil tanpa stretch sampai 2048 px, dan dikompres sebelum dikirim (maksimal 5 MB). GIF/animated WebP yang memenuhi limit dipertahankan agar animasi utuh. Preview, batal, klik untuk perbesar. Media privat untuk session room dan kuota 24 MB per room/128 MB server. URL luar diperlakukan sebagai teks, tidak di-fetch server.
- Panduan: aturan ringkas, tabel level dan FAQ dalam game.
- Match replay dari event snapshot, slider/auto-play/download JSON. Power-Up Codex menjelaskan seluruh 16 item.
- Tempo Santai default: pemain 60 s, reward 28 s, bot 6 s; Normal 45/20/4 dan Cepat 30/15/2. Server menambahkan allowance animasi agar clock berikutnya tidak habis saat gerakan. Reconnect via session token browser. State sync memakai HTTP polling 800 ms dan aksi state-versioned, bukan WebSocket. Lobby dan game berjalan pada server authoritative.
- UI arena V4: board asli bertekstur, ular/tangga ilustratif, rail simetris dan tanpa scroll pada match desktop. Mobile turn strip dan action dock. Diuji pada viewport 1024×774 dan 390×844 dalam browser; belum diuji perangkat fisik.

## Anti-cheat
Rust server menghasilkan semua RNG menggunakan OS randomness. Client mengirim jenis aksi dan parameters yang diizinkan, bukan hasil dadu/posisi. Session acak 128-bit, validasi actor/phase/turn/matchId/state version, idempotent action IDs, validasi schema unknown-field, rate limit, batas body, token tidak muncul di state, inventory lawan disembunyikan. CSP/no-sniff; chat text dipasang dengan textContent, file media diperiksa magic bytes dan dimensi; media private per room. Tidak ada DOM state yang digunakan server sebagai sumber kebenaran.
Browser tidak dapat andal mendeteksi atau memblokir semua Tampermonkey, DevTools, plugin, extension, macro, atau aplikasi pihak ketiga. Extension yang memodifikasi tampilan atau mengirim hasil palsu tidak berwenang menentukan hasil game. Script yang hanya mengotomasi klik legal masih mungkin; server membatasi spam. Tidak ada scanning proses/extension atau kernel anti-cheat invasif. Untuk public production, lakukan security audit, distributed rate-limit, TLS, persistent replay/auth, monitoring abuse, dan review media pipeline.

## Test
```sh
cargo test --locked
cargo build --locked
python3 tests/integration.py
node --check web/app.js
```
Test HTTP menjalankan binary lokal pada port ephemeral. Fixture WebP dan emote GIF sudah dibundel. `docs/TEST_REPORT.txt` dan `docs/INTEGRATION_REPORT.txt` adalah hasil eksekusi aktual. `docs/GAME_DESIGN_V2.md` mempertahankan baseline 24 bagian dan keputusan V2; `docs/V3_DECISIONS.md` mencatat tambahan/limit implementasi.

## Source
- `src/engine.rs`: Game state, rules, movement/landing resolver, inventory, bots, map validation, replay, unit/simulation tests.
- `src/main.rs`: Axum API, session/action validation, chat and media, asset serving.
- `src/arena.rs`: typed difficulty, generated arena and deterministic custom level hazards.
- `src/chat_media.rs`: media validation and bounds.
- `web/`: responsive UI dan GIF bawaan.
- `maps.json`, `powerups.json`: konfigurasi desain.
- `tests/integration.py`: HTTP regression.

## Redesign visual V4
Lihat docs/V4_DESIGN.md untuk kriteria layout, pengujian visual, dan status engine yang tidak berubah.

## Motion V5
Animasi gerakan berurutan dari event server, dadu, papan dan pion persisten, delta polling, efek item, dan reduced motion. Lihat docs/V5_MOTION.md.

## Frog Hop V8: tingkat kesulitan dan motion
Pilih salah satu dari lima preset tetap, atau pilih level dan tema untuk membuat Random Arena. Tingkat level juga tersedia sebagai template yang dapat diedit di Map Lab. Classic tidak memunculkan bom/freeze. Power Ups memiliki hazard awal sesuai tabel.

| Level | Ular | Bom | Freeze | Tangga template |
|---|---:|---:|---:|---:|
| Easy | 3 | 2 | 1 | 8 |
| Medium | 6 | 4 | 2 | 8 |
| Hard | 9 | 6 | 3 | 8 |
| Very Hard | 12 | 8 | 4 | 8 |
| Extreme | 15 | 10 | 5 | 8 |

Tempo Santai: sekitar 359 ms per petak, dadu 1,12 s, ular 1,38–2,77 s menurut jarak; Normal/Cepat tetap tersedia. Pion crouch, hop, landing, settle di setiap petak; dadu berputar dan menampilkan pips sementara sebelum hasil asli server. Room preset menyimpan level, tema dan tempo. Lihat docs/V8_HOP_DIFFICULTY.md.

