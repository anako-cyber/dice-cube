# V10 — tahap gerak, efek, dan probabilitas arah

Lanjutan native dari commit 6c9ae53. Edge historis tidak diubah.

## Presentasi
- Roll yang akan mendarat pada ular/tangga menampilkan peringatan tujuan selama pengocokan dan langkah dadu. Saat mendarat, event berikutnya menunjukkan turun/naik ke petak tujuan. Gravity, Teleport, dan gerakan lainnya tetap memegang event sendiri hingga selesai. Setiap gerakan memiliki jeda landing 170 ms (server-authoritative).
- Trap milik pemain mulai mengaktifkan visual pada 32% first hop, lebih awal dari landing 82%; fade sekitar 100 ms. Gerakan non-hop mulai 25%. Server tetap memvalidasi status trap.
- Cue efek publik menyertakan ID pemain, posisi dan sumber. Freeze/bom/box berpindah dari ikon petak ke avatar target; efek yang bersifat personal terpasang pada avatar dan mengikuti geraknya, lalu memudar. Bomb attachment ikut bounce; status yang persisten muncul ketika transfer selesai. Mystery Box tidak mengungkap isi sebelum keputusan pribadi.
- Shield yang memblokir ular, Shield Trap yang memblokir bom atau freeze, dan Break Ladders yang menggagalkan naik menampilkan notifikasi spesifik setelah landing. Desain notifikasi map dan interval 900 ms dipertahankan. Label proteksi di map diringkas menjadi Shield aktif, Tangga gagal, Bom tertahan, Freeze tertahan; detail kejadian utuh tetap di Live Events dan tooltip. Benturan hanya terjadi ketika avatar telah mendarat di petak pemicu. Ikon badge berukuran kira-kira 10 px retak dan pecah lokal selama maksimal 360 ms, tanpa gelombang besar; jika status masih aktif, badge pulih. Tangga asli di map tidak berubah. Badge kedaluwarsa retak, mencair, atau berguling sebelum memudar sesuai jenisnya.
- Label pion memakai batas lebar sesuai ukuran tile dan jarak terdekat, terutama dua baris awal. Label panjang tetap tersedia pada panel pemain.
- Snapshot per frame hanya membawa status publik, bukan token atau inventory.

## Arah acak
Gravity, Teleport, dan Swap menggunakan peluang maju/mundur sesuai petak asal, dipilih saat penggunaan. 0–10: 90/10, 11–20: 80/20, 21–30: 70/30, 31–40: 60/40, 41–59: 50/50, 60–69: 40/60, 70–79: 30/70, 80–89: 20/80, 90+: 10/90. Jika hanya satu arah punya tujuan legal, gunakan arah legal; batas posisi/jarak serta filter target tetap berlaku. Dash tetap maju, Reverse/bom tetap mundur, ular/tangga tetap mengikuti papan. Self Freeze, Double Dice, dan podium sebelumnya tidak diubah.

## QA
`cargo test --locked`, `cargo build --locked`, `python tests/integration.py`, `node --check web/app.js`. Browser test `browser_stage_transfer.py` meliputi petak 1–20, peringatan ular, gap landing, arming sebelum landing, target Freeze, dan empat notifikasi proteksi. Fixture memodifikasi snapshot publik di browser lokal, bukan state produksi. Tes browser lama tetap relevan.

### Simulasi lengkap per power-up

Run `python tests/browser_all_powerups_capture.py http://127.0.0.1:8785` dengan `CHROMIUM_EXECUTABLE` dan `QA_OUTPUT` diset. Suite ini memeriksa 19 skenario (16 item unik, varian Shield Trap/Freeze, Mystery Box), menghasilkan GIF individual, PNG viewport, zoom, GIF gabungan, dan manifest. Room localhost sungguhan menampung 6 avatar (host + 5 bots), lalu test menyuntikkan snapshot publik deterministik untuk mengisolasi skenario. Tidak mengubah endpoint produksi; bukan hasil 19 draw RNG live.

### Antrean podium bergaya lompatan berantai

Podium START 0 di bawah petak 1 tetap. Pion yang mendapatkan giliran berangkat dari posisi fisik podium pribadinya, lewat marker 0 menggunakan allowance 160 ms yang sudah ada, baru melakukan hop 205 ms ke petak 1 (tempo tetap mengikuti server). Pemain lain mempertahankan posisi lama dan celah kosong ini hingga pion tersebut menyelesaikan landing pertama. Setelah jeda 40 ms, pengisian celah dilakukan berantai: hop 185 ms, jeda 42 ms, avatar berikutnya. Gerak lanjutan pion utama boleh berjalan bersamaan, tetapi perpindahan avatar antrean tidak saling bertumpuk. Saat pion kembali ke 0, antrean memberi ruang dari ujung terlebih dahulu; server menyesuaikan jadwal gerak/settle agar aksi berikutnya tidak memotong animasi. Urutan pemain dan aturan giliran tidak diubah. Untuk penonton yang tertinggal, antrean melakukan catch-up mengikuti jam server; reduced motion tetap snap ke posisi final.
