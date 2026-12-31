# V11 — lobby mobile dan notifikasi efek tertunda

Basis: 7c5a5f1 (V10 live sebelumnya).

## Lobby
- Pada viewport ≤899px, tombol asli Ready/Start dipindahkan secara fisik ke dock bawah (tidak ada salinan handler atau status). Host tetap hanya dapat mulai bila minimal dua pemain dan semua non-host ready. Tamu tetap menggunakan Ready yang ada.
- Dock: Mulai/Ready, Pemain (jumlah/kapasitas), Chat. Panel pemain dan chat tertutup secara default; Riwayat dapat dibuka dari panel pemain. Ranking dan turn panel disembunyikan sebelum mulai di mobile saja. Desktop memakai rail asli.
- Keterangan lobby diringkas dan menunjukkan jumlah pemain siap. Tombol dock tidak tertutup toast. Drawer eksklusif dapat ditutup via tombol X, tombol dock, Escape, atau panah kembali Riwayat. Ketika match dimulai, drawer lobby ditutup dan dock Roll/Inventory/Chat kembali.
- Pemindahan kontrol berfungsi saat resize; akses kick host, chat/media, riwayat serta validasi server dipertahankan.

## Notifikasi
- Menyiapkan Double Dice, Reverse Dice, atau Heavy Dice adalah history + status avatar, bukan popup.
- Double Dice memberi satu popup ketika bonus dipindahkan ke giliran pribadi berikutnya yang bisa dimainkan. Jika Freeze melewati giliran, antrean bonus dipertahankan. Roll tambahan yang tersedia bukan aktivasi baru.
- Reverse dan Heavy Dice memberi satu popup pada roll pertama yang benar-benar terkena efek. Efek Reverse berlanjut sesuai aturan sebelumnya tanpa popup berulang; refresh status yang masih aktif tidak memulai notifikasi baru.
- Efek langsung yang baru aktif, trap yang baru mengenai korban, proteksi yang benar-benar memblokir dan Freeze yang benar-benar men-skip giliran tetap dapat mengumumkan kejadian masing-masing. Tidak mengubah aturan power-up maupun peluang.
- Frontend juga memfilter log lama yang menyerupai aktivasi deferred agar tidak memunculkan popup ganda.

## QA
35 Rust unit tests, native HTTP integration, `browser_mobile_lobby.py` (host + guest + 4 bot, mobile 320/390 dan desktop 1440, chat aktual, Ready/Start dan transisi), `browser_stage_transfer.py`, dan tiga skenario deferred pada `browser_all_powerups_capture.py`. Browser fixture efek menggunakan frame publik deterministik dalam room lokal, bukan 3 draw RNG produksi.
