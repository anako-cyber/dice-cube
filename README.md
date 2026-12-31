> **Riwayat recovery · 30 Desember 2026:** Native Rust direkonstruksi dan dites terhadap binary produksi lama `32618f6`. Ini source revision baru, bukan source asli yang hilang. Native Rust kemudian dirilis sebagai V12 dan dilanjutkan ke V13. Lihat [laporan recovery](recovery/RECOVERY-REPORT.md). Riwayat Edge V8 telah disinkronkan kembali dengan engine dan UI Native; transport Edge tetap HTTP polling, bukan WebSocket Native.

# DICE-CUBE

Game ular tangga multiplayer web 2–6 pemain. Rust server authoritative, lima tema arena, lima tingkat kesulitan, animasi Frog Hop, Mystery Box rahasia, inventory, GIF/WebP chat, practice bots dan Map Lab.

**Produksi:** https://dice.tch.my.id/ (native Rust). Source V16 menambahkan [home dengan artwork arena asli dan setup tiga tab](native/docs/V16_HOME_CONCEPT.md). Pembaruan berikutnya memperbaiki swipe pengaturan, nama tamu, overshoot yang memicu jebakan dalam roll yang sama, dan antrean Hardcore. Rilis V15 mencakup [reward dan power-up](native/docs/V15_REWARD_USE_REVEAL.md), [aturan aktivasi power-up V14](native/docs/V14_ROLL_ACTIVATION.md), dan [perbaikan animasi V13](native/docs/V13_REWARD_AND_POWER_ANIMATION.md); versi yang berjalan mengikuti deployment VM.

## Mulai bermain
1. Di Home pilih Main solo, Buat room, atau Join room. Atur Classic/Power Ups, arena, pemain dan aturan khusus melalui tiga tab; tombol Buat Room selalu tersedia.
2. Klik Buat Room; teman masuk dengan kode room yang sama. Tambahkan bot untuk bermain sendiri.
3. Pemain lain klik Ready lalu host Mulai Game. Roll saat giliran dan capai petak 100 tepat.
4. Mystery Box menutupi isi sebelum keputusan. Use Now membuka + memakai; Keep menyimpan hadiah tersegel; Discard membuang; detail inventory hanya dapat dibuka saat giliran pemilik. Inventori bisa memakai satu item, tetapi menghapus item hanya dengan Clear All. Gravity menyembunyikan arah sampai digunakan: peluang naik 0–100% diacak setiap aktivasi, jarak maksimal 35, tidak langsung mencapai 100.
5. Buka tab Panduan untuk aturan, level dan FAQ. Self Freeze melewati giliran pribadi berikutnya, bukan roll saat ini. Double Dice memberikan satu roll tambahan pada giliran saat ini jika digunakan sebelum roll pertama sendiri; jika sudah roll atau bukan giliran sendiri, bonus menunggu giliran pribadi berikutnya yang bisa dimainkan. Break Ladders langsung memblokir tangga. Jatah dua berkurang setiap roll, atau sekali jika gerak item terpisah benar-benar memblokir tangga. Satu rangkaian hanya mengurangi satu jatah.

## Struktur
- `native/` — **aktif / produksi**: Rust/Axum executable, frontend, aset dan tes, Windows/Linux/macOS atau Docker. Jalankan `cd native && cargo run --release --locked`; buka localhost:8080. Windows: `native/start-windows.bat`.
- `edge/` — **adapter Cloudflare, bukan runtime VM produksi**: Rust/Wasm Worker dengan frontend yang sama. Backend Durable Objects SQLite memakai siklus penghapusan room seperti Native (tanpa D1/R2); D1/R2 tetap merupakan opsi kompatibilitas. Jalankan preview dan deployment sesuai [README Edge](edge/README.md). HTTP polling, batas replay, dan masa beta berbeda dari Native.
- `recovery/` — **arsip, bukan runtime**: laporan pemulihan, source/aset historis, dan bukti parity dari 30 Desember 2026. Tidak perlu dibangun atau dijalankan untuk memainkan native.
- Native mempertahankan replay 20.000 event; hosted beta 1.200 untuk batas data D1. Room, token, dan gambar tidak ada di repository ini.
- Semua media/emote aset original dan source tersedia; tidak memerlukan GitHub token untuk menjalankan game.

## Verifikasi native (aktif)
```sh
cd native
cargo test --locked
cargo build --locked
python tests/integration.py ./target/debug/ular-tangga-v3
node --check web/app.js
```

Verifikasi Edge lokal (bukan deployment Cloudflare atau Native):
```sh
cd edge
rustup target add wasm32-unknown-unknown
cargo test --locked
cargo build --release --target wasm32-unknown-unknown --locked
node scripts/test-edge.mjs
node scripts/preview-edge.mjs
```
61 tes unit Native dan Edge; 200 random maps; 25 theme/level combos, private sessions and inventory, blind gift, Clear All only, bidirectional gravity, media validation, and multiplayer HTTP/Worker integration tests.
