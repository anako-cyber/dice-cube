# DICE-CUBE recovery checkpoint

Source baseline awal native dan edge berasal dari exact commit
`350adc785203c2c7ad86b56191f1d21a94843c16`. Riwayat commit itu dipertahankan.
Server live tetap menggunakan binary Rust `32618f6` dan **tidak** diubah oleh
checkpoint ini. Source Rust exact rilis tersebut belum ditemukan.

- `live-32618f6/`: copy aset public frontend yang identik dengan executable
  produksi. Tidak termasuk token, credentials, game session maupun private state.
- `ui-refresh-2026-12-30/`: kandidat perubahan Home, micro-interactions tombol,
  urutan receipt/reward, timer hadiah, interaksi rotasi preview dadu. Kandidat
  sudah diuji di browser lokal dengan config rilis dan fixture, belum live.
  `preview.html` dapat dibuka offline; tidak menghubungi backend live.
- Binary produksi dan backup lengkap disimpan terpisah dengan checksum; binary
  **tidak** dimasukkan ke repo publik. Jangan menganggap zip source lama sebagai
  source rilis 32618f6.

## Rencana recovery yang telah dijalankan
Rebuild backend dari baseline pada branch recovery; gunakan executable asli
sebagai oracle perilaku di lingkungan terisolasi. Pulihkan kontrak dan aturan
server sebelum memasang aset terbaru: Ready locked, late join / invite status,
same-room Continue dan carry-over berbasis ID, original creator admission gate,
room cleanup dan reconnect, auto-roll/decision timeout, hidden items dan Freeze
random, REST+WSS autentikasi/heartbeat, server clock, rate/duplicate protections.
Uji semua perubahan melawan oracle. Hasilnya commit baru, bukan klaim restorasi
bit-identical dari source hilang. Jangan deploy server baseline, jangan reset
room selama recovery, dan jangan mengubah credential atau state produksi.

## Release gate
Setiap perubahan yang lulus test harus di-commit, push, dan verifikasi exact
remote commit. Buat backup source (Git bundle terverifikasi) dan binary
terpisah dengan checksum sebelum deployment. Jangan memasukkan credentials
atau data pemain ke Git. Production deployment hanya dari source revision yang
dapat dipulihkan sepenuhnya.

## Provenance
Code asli / baseline: DICE-CUBE V8. Current live browser assets extracted
from own running project and cross-checked byte-for-byte against the saved
production executable. Latest UI: local Chromium tests, eight viewports,
mouse/touch/keyboard controlled dice preview, deterministic synthetic reward
receipt and failure fixture. Live game test confirmed auto-Keep at reward
timeout with free inventory. Full-inventory discard documented, not separately
verified on production. No deployment, new binary, or complete backend parity
is asserted by this checkpoint.

## Hasil terbaru
Native telah direkonstruksi dan UI refresh diintegrasikan. Lihat [hasil verifikasi, cakupan dan batasan](RECOVERY-REPORT.md). Edge tetap baseline historis; production tidak berubah.
