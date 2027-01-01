# MASTER PROMPT V2.0 — MULTIPLAYER SNAKES & LADDERS: POWER UPS

> Revisi spesifikasi: 16 power-up, custom 2–6 player, 4 map baru, dan aturan resolusi lengkap. Semua aturan eksplisit V1 tetap dipertahankan, kecuali perubahan ruang lingkup yang disebutkan di sini. Nilai balancing V2 adalah default awal yang dapat diuji dan diubah melalui konfigurasi, bukan aturan asli yang diklaim sudah teruji pada game.

## 1. ROLE & OBJECTIVE

Kamu adalah Senior Full-Stack Game Developer, Multiplayer Game Architect, Game Designer, UI/UX Designer, dan QA Engineer.

Tugasmu adalah membantu saya merancang dan membangun game multiplayer online berbasis web berupa Snakes & Ladders dengan sistem power-up, tactical inventory, dynamic probability, traps, dan berbagai interaksi antarpemain.

Game harus memiliki identitas visual original, modern, responsif, interaktif, dan menyenangkan dimainkan bersama teman.

Pahami seluruh spesifikasi berikut sebelum melakukan implementasi.

Pertahankan seluruh mekanik inti yang sudah ditetapkan. Revisi ini memberi izin menambah power-up, custom player 2–6, map baru, serta default penanganan edge case yang dijabarkan di bagian 19. Jangan mengganti aturan inti lain tanpa menjelaskan dampak dan meminta persetujuan bila perlu.

Jika terdapat aturan yang ambigu, identifikasi dan jelaskan terlebih dahulu.

Prioritaskan ketepatan game logic, sinkronisasi multiplayer, konsistensi state, dan pengalaman bermain.

Bahasa komunikasi dengan saya adalah Bahasa Indonesia.

---

# 2. RECOMMENDED TECHNOLOGY STACK

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- PixiJS atau Canvas untuk rendering board
- Framer Motion untuk animasi UI
- Zustand untuk client state
- Socket.IO Client

Backend:
- Node.js
- TypeScript
- Express
- Socket.IO
- Server-authoritative game engine

Storage:
- In-memory room management untuk awal pengembangan
- Redis jika dibutuhkan untuk scaling
- PostgreSQL atau SQLite jika membutuhkan persistence

Jika sudah terdapat project sebelumnya, inspect terlebih dahulu dan pertahankan teknologi serta struktur yang masih relevan. Bila yang tersedia hanya dokumen ini, Anda tidak boleh mengklaim telah mengedit kode lama; bangun project baru hanya ketika ruang lingkupnya adalah build dari nol. Teknologi ekuivalen diperbolehkan bila memenuhi realtime server-authoritative, reconnect, dan pengujian.

Jangan melakukan rewrite keseluruhan tanpa alasan teknis yang jelas.

---

# 3. CORE GAMEPLAY

- Board terdiri dari 100 petak.
- Susunan board berbentuk zigzag seperti ular tangga.
- Semua pemain memulai permainan dari posisi 0.
- Dadu menghasilkan angka 1 sampai 6.
- Pemain bermain secara bergiliran.
- Urutan awal pemain diacak ketika permainan dimulai.
- Pemain harus mencapai tepat angka 100 untuk menang.
- Jika hasil roll melebihi 100, pemain tetap di posisi sebelumnya.
- Pemain yang menginjak kepala ular akan turun ke ekornya.
- Pemain yang menginjak bagian bawah tangga akan naik ke ujungnya.
- Semua efek perpindahan harus diselesaikan sebelum melanjutkan aksi berikutnya.
- Pemain yang memenangkan permainan langsung menjadi spectator.
- Permainan tetap berjalan untuk pemain lainnya.

---

# 4. ROOM & LOBBY SYSTEM

Pemain dapat:

- Membuat room.
- Bergabung melalui room code.
- Membagikan room code atau invite link.
- Memilih nickname.
- Memilih avatar atau karakter.
- Melihat daftar pemain.
- Mengatur status ready.
- Keluar dari room.
- Reconnect jika koneksi terputus.

Host dapat:

- Menentukan game mode.
- Menentukan tempat atau map permainan.
- Menentukan optional features.
- Menentukan kapasitas pemain.
- Memulai permainan.
- Mengeluarkan pemain dari lobby.

Semua pengaturan game mode, map, dan optional features ditentukan sebelum room dibuat.

Room settings harus divalidasi oleh server. Kapasitas, mode, map dan optional features dikunci setelah room dibuat; perubahan memerlukan lobby/room baru sebelum match.

## 4.1 CUSTOM PLAYER & KAPASITAS (WAJIB V2)

- Host memilih kapasitas room dengan kontrol angka 2, 3, 4, 5, atau 6. Default 4. Batas keras server 2–6; nilai di luar batas dan non-integer ditolak (bukan diam-diam dikoreksi).
- Host boleh start jika ada minimal 2 pemain aktif yang terhubung, belum melebihi kapasitas, dan seluruh pemain non-host berstatus ready. Room tidak wajib terisi penuh. Host dapat kick hanya di lobby; dilarang kick sembarang pemain di tengah match.
- Setiap pemain dapat mengubah nickname (1–20 karakter setelah trim; cegah karakter kontrol, XSS dan duplikat case-insensitive dalam satu room), avatar preset, warna token dan bentuk token. Nickname tidak dipakai sebagai identitas keamanan; gunakan ID server stabil dan reconnect credential rahasia. Warna/bentuk token gabungan harus unik; avatar boleh sama jika token berbeda. Sediakan 6 preset yang kontras dan ramah buta warna, misalnya coral/circle, blue/diamond, green/triangle, yellow/star, violet/square, cyan/hexagon.
- Customisasi dilakukan sebelum READY; mengubah profil setelah READY mengembalikan ready menjadi false. Setelah mulai, profil/token dan urutan giliran dikunci sampai rematch.
- Reconnect yang sah mengembalikan slot dan identitas yang sama meskipun room penuh; jangan menghitung koneksi ganda sebagai pemain baru. Tolak join pemain ketujuh/di atas kapasitas dan pemain baru setelah match dimulai. Spectator dari winner tidak ikut turn tetapi tetap dapat melihat game.
- Jika 4–6 token menumpuk di petak yang sama, gunakan offset grid/radial deterministik agar semuanya terlihat, avatar kecil dengan label, serta informasi posisi yang mudah dibaca. Jangan mengubah posisi game engine untuk layout visual.
- Validasi aksi start/join/ready/update profile/kick di server. Invite link tidak mengandung reconnect credential.

## 4.2 MAP SELECTION — EMPAT MAP BARU (WAJIB V2)

- Pertahankan semua map lama yang sudah berfungsi. Tambahkan empat map di bawah sebagai map baru; bila build dari nol, keempatnya menjadi katalog awal. Host memilih map sebelum membuat room. Preview 10×10 harus memperlihatkan posisi ular, tangga, nama, tema dan kesulitan. Semua map menggunakan board 1–100 zigzag; posisi 0 berada di luar board. Rules engine sama untuk semua map; variasi berasal dari geometri, bukan sekadar wallpaper.
- Data map di server bersifat immutable setelah start. Client membaca salinan kanonik melalui state sync. Map JSON memuat id, nama, difficulty, theme, palette, snakes dan ladders. Client tidak boleh mengirim pasangan petak sendiri.
- Validasi registry saat startup: source unik antar-ular/tangga, arah benar, petak 0/100 bukan trigger, target legal, tidak ada siklus portal, dan dari setiap posisi terdapat jalur menuju tepat 100 dengan setidaknya satu urutan angka dadu. Jangan spawn box/trap pada 0/100; visual ular dan tangga tidak mengubah posisi authoritative.
- Empat map dan pasangan petak kanonik (awal → tujuan):

### Emerald Meadow — easy
- ID: `emerald-meadow`. Tema: Rumput hijau, bunga, langit biru.
- Tangga: 3→21, 8→30, 15→36, 23→45, 38→57, 49→68, 62→81, 71→91.
- Ular: 17→6, 29→12, 41→24, 54→34, 66→48, 79→60, 93→72, 98→85.

### Jungle Ruins — hard
- ID: `jungle-ruins`. Tema: Hutan tropis, batu candi, akar, kabut.
- Tangga: 2→18, 7→27, 13→33, 20→42, 31→56, 37→63, 46→70, 58→78, 69→88, 83→95.
- Ular: 16→5, 25→9, 35→14, 44→22, 52→26, 61→40, 73→50, 82→59, 94→67, 99→76.

### Frozen Peaks — normal
- ID: `frozen-peaks`. Tema: Puncak salju, es kristal, aurora.
- Tangga: 4→23, 10→37, 19→45, 28→51, 39→64, 53→74, 66→86, 77→92, 88→100.
- Ular: 15→2, 26→7, 35→12, 48→24, 59→31, 72→43, 81→50, 95→65, 99→69.

### Neon District — easy-fast
- ID: `neon-district`. Tema: Kota cyberpunk malam, jalan neon, portal.
- Tangga: 5→25, 12→32, 24→47, 36→58, 46→67, 61→83, 75→96.
- Ular: 18→3, 33→11, 49→30, 65→41, 78→55, 90→69, 97→80.

- Bawaan rekomendasi: Emerald Meadow. Neon District lebih cepat; Frozen Peaks menengah dengan tangga 88→100; Jungle Ruins lebih sulit. Label kesulitan awal didasarkan pada simulasi solo Classic tanpa Hardcore/power-up (lihat map-test-report.txt), bukan klaim balancing multiplayer.
- Layout board, posisi start, exact 100, efek shield, reverse dice, teleport dan chain resolution wajib konsisten lintas map. Classic tidak menerima fitur power-up di map mana pun.

---

# 5. GAME MODES

Hanya terdapat 2 game mode utama.

## 5.1 CLASSIC MODE

Classic adalah permainan ular tangga murni.

Fitur tersedia:
- Normal dice.
- Snakes.
- Ladders.
- Exact 100.
- Optional Hardcore Mode.

Fitur yang TIDAK BOLEH tersedia:
- Mystery Box.
- Lucky Mystery Box.
- Tactical Inventory.
- Bomb Landing.
- Power-ups.
- Traps.
- Friendly Fire.
- Seluruh special item.

Ketika Classic dipilih, seluruh pengaturan khusus Power Ups harus disembunyikan dan dinonaktifkan.

SATU-SATUNYA OPTIONAL FEATURE DI CLASSIC ADALAH HARDCORE MODE.

## 5.2 POWER UPS MODE

Seluruh mekanik dasar Classic tetap berlaku.

Tambahan fitur:
- Random Board Mystery Boxes.
- Dynamic Lucky Mystery Boxes.
- Seluruh power-up.
- Buff dan debuff.
- Traps.
- Chain reaction.

Optional features:
- Hardcore Mode.
- Tactical Inventory.
- Bomb Landing.

Ketiga optional features dapat diaktifkan atau dimatikan secara independen.

---

# 6. HARDCORE MODE

Semua pemain selalu memulai permainan dari posisi 0.

Hardcore OFF:
- Player langsung unlocked.
- Player dapat bergerak dengan hasil dadu berapa pun.

Hardcore ON:
- Player memulai permainan dengan status locked.
- Player harus mendapatkan angka dadu 1 untuk keluar dari start.
- Jika mendapatkan angka 2 sampai 6, player tetap di posisi 0.
- Ketika mendapatkan angka 1, player menjadi unlocked dan bergerak ke petak 1.

Status locked harus disimpan secara terpisah dari position.

Player yang masih locked:
- Tetap mempunyai kesempatan mendapatkan Lucky Mystery Box.
- Probabilitas Lucky Mystery Box lebih kecil.
- Tetap dapat memperoleh dan menggunakan item.
- Buff dan debuff tetap dapat aktif.
- Pergerakan normal tetap terkunci.
- Teleport dan Swap merupakan pengecualian khusus yang dapat digunakan dari posisi 0.
- Probabilitas memperoleh Teleport dan Swap ketika locked sangat kecil dan setara.

Player yang sudah unlocked tidak boleh melakukan Swap terhadap player yang masih locked.

Jangan otomatis menyimpulkan bahwa player locked hanya bisa melakukan Swap dengan sesama locked.

Gunakan baseline V2 bagian 19.1: keluar dari posisi 0 melalui Teleport/Swap membuka lock secara permanen untuk match tersebut.

---

# 7. MYSTERY BOX SYSTEM

Terdapat dua jenis sumber Mystery Box.

## 7.1 BOARD MYSTERY BOX

- Muncul pada posisi acak di board.
- Hanya tersedia pada Power Ups Mode.
- Diperoleh ketika player mendarat di posisi Mystery Box.
- Memberikan satu item acak.
- Tetap berlaku ketika Tactical Inventory OFF.

Sediakan konfigurasi untuk jumlah box, posisi yang diperbolehkan, dan mekanik respawn.

## 7.2 LUCKY MYSTERY BOX

Lucky Mystery Box merupakan reward acak setelah melakukan roll.

- Tidak membutuhkan petak Mystery Box.
- Berlaku ketika Tactical Inventory ON maupun OFF.
- Base probability sebesar 15%.
- Setiap player mempunyai probability history masing-masing.
- Semakin sering mendapatkan Lucky Mystery Box, probabilitas berikutnya menurun.
- Semakin jarang mendapatkan Lucky Mystery Box, probabilitas berikutnya meningkat.
- Ketika locked, probabilitas lebih rendah.
- Tetap mempunyai kesempatan muncul ketika gagal keluar dari Hardcore Start.

Contoh balancing awal yang dapat dikonfigurasi:

Base chance: 15%
Minimum chance: 5%
Maximum chance: 35%
Miss increment: +1.5%
Success reduction: -5%
Locked multiplier: 0.35

Angka selain base chance 15% merupakan parameter balancing sementara.

Pisahkan:
- Probability mendapatkan Mystery Box.
- Probability mendapatkan jenis item tertentu.

Gunakan weighted random item selection.

Seluruh RNG harus dihasilkan dan divalidasi server.

---

# 8. TACTICAL INVENTORY

Tactical Inventory hanya tersedia pada Power Ups Mode.

Kapasitas maksimal 3 slot per player.

## 8.1 INVENTORY ON

Ketika mendapatkan Mystery Box, tampilkan popup dengan tiga pilihan:

1. USE NOW
   Langsung menggunakan item dan menyelesaikan efeknya.

2. KEEP
   Menyimpan item ke inventory.

3. DISCARD
   Menghapus item yang baru diperoleh.

Jika inventory penuh dan player memilih KEEP:
- Item baru langsung hilang.
- Item lama tidak berubah.
- Tidak otomatis mengganti item lama.

Ketika player memilih item yang sudah tersimpan:

- Use.
- Keep atau cancel.
- Clear Inventory untuk menghapus seluruh inventory.

Item yang disimpan hanya dapat digunakan pada giliran pemilik sebelum melakukan roll.

Seluruh efek item wajib diselesaikan terlebih dahulu sebelum roll diizinkan.

Termasuk:
- Swap.
- Teleport.
- Gravity.
- Shield.
- Traps.
- Seluruh buff dan debuff lainnya.

## 8.2 INVENTORY OFF

- Tidak terdapat inventory.
- Setiap item dari Mystery Box langsung digunakan secara otomatis.
- Tidak terdapat pilihan Keep atau Discard.
- Efek positif maupun negatif tetap berlaku.
- Item otomatis harus diselesaikan sebelum game melanjutkan fase berikutnya.

---

# 9. COMPLETE ITEM SYSTEM

Terdapat tepat 16 jenis item utama (11 item lama dipertahankan + 5 tambahan V2). Semua hanya tersedia dalam Power Ups Mode.

## 9.1 FRIENDLY FIRE

Type: Global Effect.

- Aktif ketika digunakan.
- Durasi acak minimal 5 dan maksimal 16 turn global.
- Berlaku kepada seluruh pemain selama aktif.
- Counter disimpan pada room state.
- Berkurang satu setiap pergantian turn global.
- Counter tidak bergantung pada pemilik item.

Ketika Friendly Fire aktif:
- Player yang melakukan roll dan mendarat di petak yang ditempati player lain akan mengirim player lain tersebut kembali ke posisi 0.
- Player yang melakukan roll tetap berada pada posisi tujuannya sebelum efek petak lainnya diproses.
- Shield dan Shield Trap tidak dapat memblokir Friendly Fire.
- Winner tidak dapat terkena Friendly Fire.

Friendly Fire adalah efek item yang dapat diperoleh melalui Mystery Box.

Friendly Fire bukan optional room setting.

## 9.2 SHIELD

Type: Personal Buff.

- Durasi acak 1 sampai 2 turn pemilik.
- Hanya melindungi dari ular.
- Tidak melindungi dari bom.
- Tidak melindungi dari Freeze Trap.
- Tidak melindungi dari Friendly Fire.
- Tidak melindungi dari debuff lainnya.
- Ketika menginjak kepala ular, player tetap berada di kepala ular selama Shield aktif.
- Shield menggunakan durasi dan tidak langsung hilang hanya karena berhasil memblokir ular.

## 9.3 SHIELD TRAP

Type: Personal Buff.

- Durasi acak 1 sampai 2 turn pemilik.
- Melindungi dari Land Mine.
- Melindungi dari Freeze Trap.
- Tidak melindungi dari ular.
- Tidak melindungi dari Friendly Fire.
- Tidak melindungi dari Gravity, Reverse Dice, atau Break Ladders.

Shield dan Shield Trap merupakan dua item berbeda yang dapat aktif secara bersamaan.

## 9.4 SWAP PLACE

Type: Instant Movement.

- Satu kali penggunaan.
- Menukar posisi pemilik dengan satu random player lain.
- Target dipilih secara otomatis oleh server.
- Tidak dapat menargetkan diri sendiri.
- Tidak dapat menargetkan winner.
- Player unlocked tidak dapat menargetkan player locked.
- Player locked mempunyai kemungkinan memperoleh Swap yang sangat kecil.
- Swap dapat digunakan dari posisi 0.
- Semua posisi hasil Swap wajib diperiksa terhadap efek petak.
- Proses perpindahan kedua player harus dilakukan secara konsisten.
- Seluruh efek Swap selesai sebelum roll berikutnya.

## 9.5 TELEPORT

Type: Instant Movement.

- Satu kali penggunaan.
- Memindahkan player secara acak ke depan atau belakang.
- Maksimal maju 30 petak.
- Maksimal mundur 50 petak.
- Maksimal tujuan langsung Teleport adalah petak 90.
- Tidak boleh langsung Teleport ke petak 100.
- Tidak boleh menghasilkan posisi negatif.
- Dapat digunakan dari posisi 0.
- Probabilitas memperoleh Teleport ketika locked sangat kecil dan setara dengan Swap.

Dynamic direction probability:

- Semakin dekat dengan posisi awal, probabilitas maju semakin tinggi.
- Semakin dekat dengan posisi kemenangan, probabilitas mundur semakin tinggi.
- Ketika berada di tengah board, probabilitas maju dan mundur relatif seimbang.
- Pada posisi 70 sampai 89, probabilitas mundur lebih besar.
- Pada posisi 90 sampai 99, Teleport hanya dapat menuju target valid maksimal 90.

Contoh balancing:

Position 0–10:
Forward 90%, backward 10%.

Position 11–20:
Forward 80%, backward 20%.

Position 21–30:
Forward 70%, backward 30%.

Position 31–40:
Forward 60%, backward 40%.

Position 41–50:
Forward 50%, backward 50%.

Position 51–60:
Forward 45%, backward 55%.

Position 61–69:
Forward 35%, backward 65%.

Position 70–79:
Forward 25%, backward 75%.

Position 80–89:
Forward 15%, backward 85%.

Position 90–99:
Backward 100%.

Jika salah satu arah tidak mempunyai tujuan valid, gunakan arah yang masih valid.

Probabilitas tersebut merupakan konfigurasi balancing sementara.

Teleport wajib memicu:
- Snake.
- Ladder.
- Land Mine.
- Freeze Trap.
- Efek petak lain yang berlaku.

Seluruh chain reaction harus selesai sebelum roll.

## 9.6 FREEZE

Type: Self Debuff atau Trap.

Satu kali penggunaan.

Freeze memiliki dua mekanik penggunaan.

A. SELF FREEZE
- Pengguna terkena Freeze.
- Kehilangan satu kesempatan roll.
- Dilanjutkan ke player berikutnya.

B. FREEZE TRAP
- Dipasang sebelum player melakukan roll jika berasal dari inventory, atau segera ketika reward dipilih Use Now (bisa setelah roll sebelumnya).
- Player yang menginjak Freeze Trap akan terkena Freeze.
- Korban kehilangan satu kesempatan roll.
- Shield Trap dapat memblokir Freeze Trap.
- Trap digunakan satu kali.

Bedakan Freeze yang terjadi sebelum roll dengan Freeze yang terjadi setelah roll.

Jangan membuat satu Freeze menghilangkan lebih dari satu kesempatan roll.

## 9.7 BREAK LADDERS

Type: Personal Debuff.

- Berlaku kepada pemilik.
- Durasi tepat 2 roll pemilik.
- Tidak menghancurkan tangga secara permanen.
- Tidak memengaruhi pemain lain.
- Ketika pemilik menginjak bagian bawah tangga, pemilik tidak dapat naik selama efek aktif.
- Counter berkurang setelah setiap roll pemilik.
- Tetap berkurang meskipun tidak mengenai tangga.
- Setelah 2 roll, efek hilang.

## 9.8 GRAVITY

Type: Instant Negative Movement.

- Satu kali penggunaan.
- Berlaku kepada pemilik.
- Player langsung turun ke posisi acak yang lebih kecil.
- Maksimal mundur 35 petak.
- Posisi minimum 0.
- Jika sudah di posisi 0, tidak bergerak lebih jauh.

Semua efek petak tujuan wajib diproses.

Gravity dari inventory harus selesai sebelum roll.

## 9.9 REVERSE DICE

Type: Personal Debuff.

- Aktif selama tepat 2 roll pemilik.
- Membalik arah pergerakan dadu.
- Jika dadu menghasilkan 6, player mundur 6 petak.
- Posisi minimum 0.
- Tidak boleh menghasilkan posisi negatif.
- Counter berkurang setelah setiap roll pemilik.
- Setelah 2 roll, arah kembali normal.

Pergerakan mundur tetap memicu seluruh efek petak tujuan.

## 9.10 DOUBLE DICE

Type: Extra Roll.

- Memberikan satu roll tambahan.
- Player melakukan roll utama.
- Seluruh perpindahan dan efek roll pertama diselesaikan.
- Player kemudian melakukan roll kedua tanpa menunggu player lain.
- Kedua hasil dadu tidak dijumlahkan.
- Setiap roll merupakan proses independen.
- Setiap roll mempunyai kesempatan mendapatkan Lucky Mystery Box.
- Efek berbasis roll berkurang pada masing-masing roll.
- Jika player menang pada roll pertama, roll kedua dibatalkan.
- Player langsung menjadi spectator setelah menang.

## 9.11 LAND MINE

Type: Trap.

- Bom dipasang pada posisi player saat ini.
- Pemasangan dilakukan sebelum roll jika menggunakan inventory.
- Player tidak memilih petak sembarang.
- Bom tidak boleh dipasang di kepala ular.

Jika player berada di kepala ular karena dilindungi Shield dan menggunakan Land Mine:
- Pemasangan gagal.
- Bom tidak muncul.
- Item tetap hilang.

Aktivasi bom:
- Bom belum aktif ketika baru dipasang.
- Bom aktif setelah roll sah berikutnya oleh pemasang, atau ketika pemasang berpindah lewat efek lain.
- Roll overshoot dihitung kembali mendarat untuk trap: bom baru aktif, lalu terpicu pada roll yang sama.
- Setelah aktif, bom berlaku kepada seluruh player.
- Pemasang juga dapat terkena bom miliknya sendiri.

Efek bom:
- Player mundur tepat 10 petak.
- Posisi minimum 0.
- Jika hasil kurang dari 0, posisi menjadi 0.
- Shield Trap dapat memblokir bom.
- Efek petak setelah terkena bom tetap dijalankan.
- Bom dapat menyebabkan chain reaction.

Pemain yang sudah menang tidak dapat terkena bom.

## 9.12 DASH

Type: Instant Positive Movement (baru).

- Maju acak 3–8 petak, hasil ditentukan server; batas tujuan langsung 94. Jika jarak menuju 94 kurang dari 3, gunakan jarak yang masih valid. Jika sudah pada 94–99, tidak ada movement dan item habis.
- Tidak membuka Hardcore Lock. Tidak bisa digunakan untuk keluar dari start saat locked; keluarkan dari pool reward saat locked. Player unlocked di posisi 0 boleh menggunakan Dash.
- Jalankan landing resolver seperti Teleport, termasuk ular, tangga, dan trap. Jika tangga membawa ke 100, player menang sesuai aturan umum. Tidak memicu Friendly Fire atau Lucky Mystery Box karena bukan roll.
- Inventory ON: Use Now atau simpan lalu gunakan sebelum roll. Inventory OFF: langsung aktif.

## 9.13 ANCHOR

Type: Personal Buff (baru).

- Melindungi pemilik dari dipilih sebagai target random Swap Place sejak aktivasi sampai awal personal turn pemilik berikutnya. Dengan demikian, Anchor yang dipakai sebelum roll tetap melindungi selama giliran lawan; simpan expiry turn terpisah dari Shield dan Shield Trap.
- Tidak melindungi dari ular, bom, Freeze, Gravity, Reverse Dice, atau Friendly Fire. Pemilik Anchor masih boleh menggunakan Swap sendiri. Anchor tidak menggagalkan root effect yang sudah diproses sebelum buff diperoleh.
- Server mengecualikan pemain ber-Anchor dari pool target Swap. Jika pool kosong, Swap gagal secara aman, item tetap terpakai. Bisa aktif bersamaan dengan Shield dan Shield Trap.
- Inventory OFF: otomatis aktif. Durasi Anchor berakhir saat TURN_START berikutnya milik pemilik (termasuk jika giliran itu diskip); tidak di akhir turn aktivasi.

## 9.14 LUCKY CHARM

Type: Personal Buff (baru).

- Tambahan +10 percentage points terhadap chance Lucky Mystery Box untuk dua roll berikutnya, bukan dua turn.
- Formula: chance terhitung = min(35%, max(5%, luckyChance dasar player + boost sementara)), kemudian kalikan locked multiplier 0.35 jika masih locked pada saat roll dimulai. History adaptif tetap diperbarui berdasarkan hasil Lucky, tidak berubah permanen akibat boost.
- Tidak memperkuat chance Board Mystery Box atau bobot jenis item. Jika item diperoleh setelah roll, mulai berlaku pada roll berikutnya. Roll gagal keluar Hardcore dan overshoot tetap menghitung sebagai roll.
- Stack refresh ke max(remaining, 2), bukan penjumlahan. Inventory OFF otomatis aktif.

## 9.15 HEAVY DICE

Type: Personal Debuff (baru).

- Berlaku untuk tepat 1 roll berikutnya. Dadu masih bernilai 1–6 tetapi menggunakan bobot server [3,3,3,1,1,1] (75% peluang 1–3; 25% peluang 4–6). Tidak menciptakan roll tambahan.
- Dapat bersamaan dengan Reverse Dice, Break Ladders, dan Hardcore. Tentukan hasil dadu dari bobot Heavy Dice sebelum aturan pergerakan lain.
- Jika efek diperoleh setelah roll, jangan mengurangi duration pada roll yang sudah terjadi. Jika pemilik kehilangan roll karena Freeze, Heavy Dice tetap menunggu roll aktual.
- Inventory OFF otomatis aktif; Inventory ON bisa disimpan atau dibuang sesuai aturan umum. Stack refresh ke 1 roll.

## 9.16 CLEANSE

Type: Instant Utility (baru).

- Menghapus Reverse Dice, Break Ladders, Heavy Dice yang aktif, serta satu pending Freeze yang belum dijalankan (jika ada lebih dari satu, kurangi satu). Tidak mengembalikan giliran/roll yang sudah dilewati.
- Tidak menghapus global Friendly Fire, Hardcore Lock, Land Mine atau Freeze Trap di board, Shield, Shield Trap, Anchor, Lucky Charm, atau extra rolls. Tidak memengaruhi pemain lain.
- Jika tidak ada debuff yang dapat dibersihkan, item habis tanpa efek. Tampilkan alasan yang jelas di log.
- Inventory ON dapat digunakan sebelum roll jika fase mengizinkan; pemilik yang sudah melewati giliran akibat Freeze tidak boleh memutar ulang giliran. Inventory OFF otomatis diterapkan.

## 9.17 WEIGHTED REWARD TABLE (DEFAULT BALANCING V2)

Gunakan satu registry item di server untuk Classic/Power Ups, metadata UI, handler, weight, eligibility dan duration. Jangan membuat registry client yang menentukan reward. Bobot berikut berjumlah 100 sebelum eligibility; saat pool berubah, normalisasi ulang otomatis.

| Item | Bobot |
|---|---:|
| Friendly Fire | 6 |
| Shield | 8 |
| Shield Trap | 7 |
| Swap Place | 5 |
| Teleport | 6 |
| Freeze | 8 |
| Break Ladders | 6 |
| Gravity | 7 |
| Reverse Dice | 7 |
| Double Dice | 6 |
| Land Mine | 7 |
| Dash | 6 |
| Anchor | 4 |
| Lucky Charm | 6 |
| Heavy Dice | 6 |
| Cleanse | 5 |
| Total | 100 |

- Saat Hardcore locked: Swap dan Teleport bobot sama-sama 0.5 (langka); Dash dikecualikan. Normalisasi bobot sisa; tidak menambah peluang muncul Lucky Mystery Box itu sendiri.
- Item dengan validitas target yang baru berubah saat digunakan harus gagal aman (log alasan), bukan memilih target terlarang. Classic selalu memiliki pool kosong. Pisahkan bobot item dari chance menerima Lucky Box dan tema map.

---

# 10. BOMB LANDING MODE

Bomb Landing merupakan optional feature khusus Power Ups Mode.

Tidak tersedia dalam Classic Mode.

## BOMB LANDING OFF

- Land Mine tetap dapat diperoleh melalui Mystery Box.
- Bom mempunyai satu kesempatan injakan.
- Setelah dipicu, bom hilang.
- Bom tidak dapat ditimpa bom lain.

## BOMB LANDING ON

- Host menentukan batas maksimal injakan.
- Minimum 1.
- Maksimum 100.
- Setiap Land Mine memiliki random durability dari 1 sampai batas yang ditentukan host.
- Durability tidak selalu sama dengan batas maksimal.
- Setiap injakan mengurangi durability sebanyak 1.
- Ketika durability mencapai 0, bom dihapus.
- Bom dapat ditimpa oleh bom lain.

Contoh:

Host menentukan Bomb Landing Limit = 30.

Bomb A memperoleh durability 7.
Bomb B memperoleh durability 24.
Bomb C memperoleh durability 13.

Bomb Landing mengatur durability dan penimpaan Land Mine.

Jangan membuat sistem yang otomatis menjatuhkan bom pada setiap langkah player.

Contoh state:

{
  "id": "bomb_001",
  "position": 47,
  "ownerId": "player_A",
  "armed": false,
  "remainingHits": 7,
  "initialHits": 7
}

---

# 11. MOVEMENT & CHAIN REACTION SYSTEM

INI MERUPAKAN BAGIAN PALING PENTING DARI GAME ENGINE.

Semua perpindahan harus menggunakan satu movement resolver dan landing resolver yang konsisten.

Sumber perpindahan:

- Normal Dice.
- Reverse Dice.
- Teleport.
- Swap.
- Gravity.
- Dash.
- Land Mine.
- Snake.
- Ladder.

Setiap perpindahan wajib memeriksa efek pada petak tujuan.

Contoh:

Player berada di posisi 30.
Player menggunakan Teleport.
Teleport menuju posisi 54.
Posisi 54 mempunyai tangga menuju 78.
Posisi 78 mempunyai bom aktif.
Player turun ke 68.
Posisi 68 mempunyai ular menuju 39.
Posisi 39 mempunyai bom aktif.
Player turun ke 29.
Posisi 29 tidak mempunyai efek tambahan.
Seluruh perpindahan selesai.
Baru player diperbolehkan roll dice.

Dilarang melakukan roll ketika efek sebelumnya belum selesai.

Jangan hanya memeriksa efek petak untuk movement dari dadu.

Implementasikan:
- Event queue.
- Deterministic resolution order.
- Chain reaction handling.
- Infinite loop protection.
- Configurable maximum resolution depth.
- Duplicate event protection.
- Validasi posisi setelah setiap movement.

Bedakan movement source agar Friendly Fire dan Lucky Mystery Box tidak terpicu berkali-kali secara keliru.

Trap hanya dipicu ketika player mendarat di petak terkait, bukan sekadar melewati petak dalam animasi.

---

# 12. TURN FLOW & STATE MACHINE

Gunakan finite state machine atau sistem fase yang setara.

Contoh state:

- LOBBY
- STARTING
- TURN_START
- PRE_ROLL
- USING_ITEM
- RESOLVING_ITEM
- WAITING_ROLL
- ROLLING
- MOVING
- RESOLVING_LANDING
- RESOLVING_CHAIN
- MYSTERY_BOX
- WAITING_ITEM_DECISION
- RESOLVING_REWARD
- REDUCING_EFFECTS
- EXTRA_ROLL
- TURN_END
- GAME_OVER

Urutan utama:

1. Pastikan player masih aktif dan belum menang.
2. Periksa status Freeze.
3. Mulai fase sebelum roll.
4. Izinkan penggunaan item inventory.
5. Aktifkan efek item.
6. Selesaikan perpindahan dari item.
7. Selesaikan seluruh efek petak dan chain reaction.
8. Periksa apakah player masih dapat melakukan roll.
9. Roll dice di server.
10. Periksa Hardcore Lock.
11. Periksa Reverse Dice.
12. Hitung tujuan movement.
13. Periksa Exact 100.
14. Jalankan movement.
15. Jalankan seluruh efek landing yang relevan.
16. Selesaikan chain reaction.
17. Periksa kemenangan pada setiap posisi yang relevan.
18. Proses Board Mystery Box yang diperoleh.
19. Proses Lucky Mystery Box untuk roll tersebut.
20. Selesaikan keputusan inventory atau penggunaan otomatis.
21. Kurangi counter efek yang berlaku untuk roll tersebut.
22. Periksa extra roll.
23. Jika tersedia, lakukan roll berikutnya.
24. Jika tidak tersedia, selesaikan turn.
25. Kurangi counter efek global.
26. Lanjutkan ke player berikutnya.

PRINSIP UTAMA:

USE ITEM
→ RESOLVE ITEM EFFECT
→ RESOLVE MOVEMENT AND LANDING
→ ROLL DICE
→ MOVE
→ RESOLVE LANDING AND CHAIN REACTION
→ REDUCE APPLICABLE EFFECTS
→ EXTRA ROLL OR NEXT TURN

Jangan mengurangi counter efek baru untuk roll yang terjadi sebelum efek tersebut diperoleh.

Pastikan action, roll, dan turn merupakan konsep yang berbeda.

---

# 13. EFFECT DURATION SYSTEM

Gunakan counter terpisah berdasarkan jenis efek.

Global turn counter:
- Friendly Fire.

Personal roll counter:
- Reverse Dice.
- Break Ladders.
- Lucky Charm.
- Heavy Dice.

Personal duration:
- Shield.
- Shield Trap.

Next personal turn start expiry:
- Anchor.

Consumable action:
- Teleport.
- Swap.
- Gravity.
- Double Dice.
- Freeze.
- Dash.
- Cleanse.

Object durability:
- Land Mine.

Jangan menggunakan satu counter universal untuk seluruh efek.

Bedakan:
- Global turn.
- Personal turn.
- Activation turn/roll untuk Anchor, Lucky Charm dan Heavy Dice juga harus tercatat.
- Individual roll.
- Extra roll.
- Skipped roll.
- Instant item action.
- Trap activation.

Setiap effect harus mempunyai informasi kapan mulai aktif dan kapan counter boleh dikurangi.

---

# 14. WINNER & SPECTATOR SYSTEM

- Player menang ketika mencapai tepat petak 100.
- Roll yang melebihi 100 tidak menghasilkan movement.
- Winner langsung berhenti bermain.
- Winner otomatis menjadi spectator.
- Winner tetap dapat melihat permainan berjalan.
- Posisi winner permanen di 100.
- Winner tidak dapat menggunakan item.
- Winner tidak mendapatkan giliran.
- Winner tidak mendapatkan Mystery Box.
- Winner tidak menjadi target Swap.
- Winner tidak terkena Friendly Fire.
- Winner tidak terkena trap.
- Winner tidak terkena buff maupun debuff apa pun.
- Pending extra roll milik winner langsung dibatalkan.

Simpan urutan kemenangan sebagai ranking pertandingan.

---

# 15. SERVER-AUTHORITATIVE STATE

Server adalah satu-satunya sumber kebenaran game.

Client hanya mengirim permintaan aksi.

Client tidak diperbolehkan menentukan:
- Hasil dadu.
- Posisi baru.
- Jenis item yang diperoleh.
- Target random Swap.
- Tujuan Teleport.
- Probability reward.
- Durasi buff atau debuff.
- Giliran pemain.
- Status kemenangan.
- Durability bom.

Contoh Room State:

interface RoomState {
  id: string;
  code: string;
  hostId: string;

  mode: "classic" | "powerups";
  mapId: string;
  maxPlayers: 2 | 3 | 4 | 5 | 6;
  mapVersion: string;

  hardcore: boolean;
  tacticalInventory: boolean;
  bombLanding: boolean;
  bombLandingLimit: number;

  players: PlayerState[];
  turnOrder: string[];
  currentPlayerId: string;

  phase: GamePhase;
  turnNumber: number;
  rollNumber: number;

  friendlyFireRemaining: number;

  snakes: Record<number, number>;
  ladders: Record<number, number>;

  mysteryBoxes: MysteryBox[];
  bombs: Bomb[];
  freezeTraps: FreezeTrap[];

  rankings: string[];
  eventHistory: GameEvent[];

  stateVersion: number;
}

Contoh Player State:

interface PlayerState {
  id: string;
  nickname: string;
  avatar: string;
  tokenColor: string;
  tokenShape: string;

  position: number;
  locked: boolean;
  winner: boolean;
  spectator: boolean;
  connected: boolean;
  ready: boolean;

  inventory: Item[];

  shieldRemaining: number;
  trapShieldRemaining: number;
  reverseRolls: number;
  breakLadderRolls: number;
  freezeRemaining: number;
  extraRolls: number;
  anchorExpiresOnPersonalTurn: number | null;
  luckyCharmRolls: number;
  heavyDiceRolls: number;
  // Track activation turn/roll and pending skipped roll separately.

  luckyChance: number;
  luckyMissStreak: number;
  luckySuccessCount: number;

  totalRolls: number;
  totalTurns: number;
  finishRank: number | null;
}

Kembangkan struktur tersebut sesuai kebutuhan implementasi.

---

# 16. MULTIPLAYER & SYNCHRONIZATION

Implementasikan realtime multiplayer dengan Socket.IO atau teknologi setara.

Wajib memiliki:

- Room isolation.
- Server-side validation.
- Turn ownership validation.
- Player identity validation.
- Action phase validation.
- Duplicate action prevention.
- State versioning.
- Reconnection.
- State resynchronization.
- Disconnect handling.
- Host migration.
- Pending action recovery.
- Rate limiting.
- Event sequencing.
- Action ID unik/idempotency per player; permintaan duplikat mengembalikan hasil sebelumnya, tanpa mengulang RNG atau efek.
- Server deadline untuk giliran/reward/choice. Saat disconnect, tahan slot; setelah timeout, server auto-roll atau gunakan keputusan default yang aman. Jangan membuat game macet tanpa batas. Reconnect token acak disimpan secara aman, hanya diberikan kepada pemilik, tidak dialirkan dalam public room state. Host migration deterministik ke pemain terhubung paling awal; host kehilangan koneksi tidak mengubah state atau peta.
- Rate limit per session, validasi payload schema, escape nickname, batas ukuran input, dan redaksi rahasia dari log. Publikasikan hanya state yang memang boleh diketahui pemain; server menyimpan private reconnect credentials dan history idempotency.

Jangan mengandalkan client untuk menentukan kapan suatu efek dianggap selesai.

Pisahkan authoritative game state dengan visual animation state.

Semua pemain harus melihat hasil gameplay dan urutan efek yang konsisten.

Contoh event client menuju server:

- room:create
- room:join
- room:leave
- player:ready
- game:start
- game:roll
- inventory:use
- inventory:clear
- mystery:decision
- freeze:choose
- game:reconnect

Contoh event server menuju client:

- room:updated
- game:started
- turn:started
- dice:result
- player:moved
- item:activated
- effect:applied
- effect:expired
- trap:placed
- trap:activated
- mystery:received
- inventory:updated
- player:won
- game:finished
- state:sync
- action:rejected

---

# 17. UI/UX & VISUAL DESIGN

Buat tampilan game original dengan kualitas polished casual multiplayer board game.

Visual direction:

- Modern.
- Playful.
- Colorful.
- Premium casual game.
- Rounded UI.
- Soft shadows.
- Clear visual hierarchy.
- Smooth animations.
- Responsive desktop dan mobile.
- Board mudah dibaca.
- Tidak terlihat seperti dashboard admin.

Halaman yang diperlukan:

## HOME

- Logo game.
- Nickname input.
- Avatar selection, warna dan bentuk token dengan preview.
- Preset custom player yang dapat dipilih ulang sebelum ready.
- Create Room.
- Join Room.
- How to Play.
- Sound settings.

## CREATE ROOM

- Map selection dengan preview.
- Game mode cards.
- Classic.
- Power Ups.
- Hardcore toggle.
- Tactical Inventory toggle.
- Bomb Landing toggle.
- Bomb Landing Limit slider 1–100.
- Maximum players (stepper 2–6; default 4, tampilkan kapasitas).
- Empat map baru dengan preview geometri aktual, label kesulitan dan tema.
- Create Room button.

Tampilkan pengaturan sesuai mode yang dipilih.

## LOBBY

- Room code.
- Copy invite link.
- Player cards maksimal enam slot, slot kosong terlihat dan dapat diisi invite.
- Avatar, nickname, warna/bentuk token; UI customisasi hanya sebelum ready.
- Ready status.
- Host badge.
- Game settings summary.
- Map preview.
- Start game button.

## GAMEPLAY

- Board 10x10.
- Nomor petak jelas.
- Visual ular dan tangga.
- Animated player tokens, stacked token layout maksimal enam per petak.
- Mystery Box.
- Bomb durability indicator.
- Freeze Trap indicator.
- Active player highlight.
- Dice roll animation.
- Current turn indicator.
- Player position list.
- Active buff dan debuff icons.
- Effect duration badges.
- Friendly Fire global indicator.
- Tactical Inventory 3 slot.
- Mystery Box popup.
- Game activity log.
- Spectator indicator.
- Ranking panel.

## GAME RESULT

- Winner podium.
- Final ranking.
- Total roll.
- Total Mystery Box.
- Items used.
- Snakes encountered.
- Ladders climbed.
- Traps triggered.
- Play again.
- Back to lobby.

---

# 18. ANIMATION & FEEDBACK

Berikan animasi yang berbeda untuk setiap aksi:

- Dice rolling.
- Token movement per petak.
- Snake sliding.
- Ladder climbing.
- Mystery Box opening.
- Teleport disappearance and appearance.
- Swap animation.
- Gravity falling.
- Bomb explosion.
- Freeze ice effect.
- Shield activation.
- Shield blocking.
- Friendly Fire activation.
- Reverse movement.
- Double Dice extra roll.
- Dash trail, Anchor badge, Lucky Charm sparkle, Heavy Dice weight/impact, Cleanse aura.
- Winner celebration.

Gunakan sound effect original atau aset yang berlisensi sesuai kebutuhan.

Pastikan animasi mengikuti urutan event server.

Jangan mengubah game logic berdasarkan frame rate atau durasi animasi client.

Sediakan pengaturan mute dan reduced motion.

---

# 19. EDGE CASES & DECISIONS V2

Pertanyaan awal di bawah dipertahankan agar riwayat kebutuhan tidak hilang. Default V2 pada bagian 19.1 menyelesaikan ambiguitas untuk implementasi awal. Aturan yang telah eksplisit di V1 tidak diganti; keputusan mengenai kasus yang sebelumnya tidak ditetapkan adalah usulan default yang dapat dituning setelah uji permainan.

1. Apakah player locked langsung unlocked setelah berhasil Teleport atau Swap keluar dari 0?

2. Apakah player yang kembali ke 0 setelah terkena efek tetap unlocked?

3. Apakah player locked dapat melakukan Swap dengan unlocked dan sesama locked?

4. Apa yang terjadi jika Swap tidak mempunyai target valid?

5. Apakah Board Mystery Box dan Lucky Mystery Box dapat diperoleh bersamaan dalam satu roll?

6. Bagaimana jumlah dan mekanik respawn Board Mystery Box?

7. Apakah Friendly Fire hanya dipicu direct dice movement atau juga hasil perpindahan berantai?

8. Bagaimana urutan prioritas Friendly Fire, Snake, Ladder, Bomb, Freeze Trap, dan Mystery Box ketika berada di petak yang sama?

9. Apakah durability bom berkurang jika diblokir Shield Trap?

10. Apakah Freeze yang diperoleh setelah roll akan menghilangkan roll berikutnya?

11. Bagaimana Freeze Trap berinteraksi dengan Double Dice?

12. Ketika Tactical Inventory OFF, apakah Freeze otomatis menjadi Self Freeze atau Freeze Trap?

13. Ketika Tactical Inventory OFF, kapan Land Mine otomatis dipasang?

14. Apakah Shield berkurang setiap roll atau setiap personal turn ketika Double Dice aktif?

15. Apakah player dapat menggunakan lebih dari satu item sebelum roll?

16. Bagaimana stacking jika mendapatkan buff atau debuff yang sama ketika masih aktif?

17. Apakah Bomb dan Freeze Trap boleh berada di petak yang sama?

18. Apakah trap dapat dipasang di posisi 0?

19. Apakah permainan langsung selesai ketika tersisa satu player yang belum menang?

20. Apakah batas bawah Teleport adalah 0 atau 1?

21. Apakah Friendly Fire berkurang ketika player kehilangan giliran akibat Freeze?

22. Bagaimana durasi Friendly Fire jika item yang sama digunakan ketika masih aktif?

23. Apakah roll yang melebihi angka 100 tetap berkesempatan mendapatkan Lucky Mystery Box?

24. Bagaimana interaksi Reverse Dice dengan Hardcore ketika mendapatkan angka 1?

25. Apakah bomb durability ditentukan ketika item diperoleh atau ketika dipasang?

26. Bagaimana pemrosesan Mystery Box yang diperoleh akibat perpindahan Swap oleh pemain yang sedang tidak mendapat giliran?

27. Apakah pemain dibolehkan menggunakan inventory lagi sebelum extra roll?

28. Apakah pemain yang menginjak tangga menuju 100 dari efek Teleport dianggap menang?

29. Apakah trap yang dipasang pada posisi sekarang dapat dipicu kembali tanpa benar-benar meninggalkan petak?

30. Apakah Friendly Fire mengirim seluruh pemain lain pada satu petak ke 0 atau hanya satu pemain?

Kelompokkan pertanyaan berdasarkan prioritas dan berikan rekomendasi yang konsisten. Jangan menanyakan ulang hal yang sudah ditetapkan secara eksplisit.

## 19.1 DEFAULT DECISIONS — BASELINE V2

| # | Keputusan awal untuk implementasi |
|---:|---|
| 1 | Teleport/Swap yang berhasil memindahkan player locked dari 0 ke >0 langsung membuka lock. |
| 2 | Player yang pernah unlocked tetap unlocked jika kembali ke 0. Jangan reset Hardcore hanya karena movement. |
| 3 | Locked boleh Swap ke locked maupun unlocked yang memenuhi validasi; unlocked tetap tidak boleh menargetkan locked. Winner dan target Anchor selalu dikecualikan. |
| 4 | Swap tanpa target valid gagal aman, item habis, log alasan; tidak reroll target tanpa batas. |
| 5 | Board dan Lucky Box dapat diperoleh dalam roll yang sama; proses Board lebih dahulu, masing-masing lewat decision queue. |
| 6 | Default Board Mystery Box: 5 aktif pada petak stabil 2–98 tanpa portal start, trap, atau box lain; pickup menghapus box, respawn pada pergantian turn global berikutnya. Jika kandidat kosong, tunggu turn berikut. |
| 7 | Friendly Fire hanya pada tile initial landing dari roll aktual yang memindahkan posisi (termasuk Reverse Dice), bukan swap, dash, teleport, chain atau overshoot. |
| 8 | Prioritas: jika posisi 100 catat win; Friendly Fire khusus initial dice landing; snake/ladder yang tidak terblokir; Land Mine; Freeze Trap; Board Box saat posisi stabil. Setelah movement, ulangi dari langkah valid sesuai source baru. |
| 9 | Durability bom berkurang walaupun diblokir Shield Trap karena injakan tetap terjadi. |
| 10 | Freeze setelah roll menghapus tepat satu kesempatan roll berikutnya, termasuk extra roll bila ada. Jika tidak ada, skip roll pertama pada turn pemilik berikutnya. |
| 11 | Freeze yang memblokir satu extra roll tidak membatalkan extra roll lain, jika masih ada. Skip tidak menghasilkan Lucky Box, dice result atau decrement roll-based debuff. |
| 12 | Tactical OFF: Freeze default Self Freeze otomatis (bukan prompt tersembunyi). Tactical ON: saat Use Now/Use, pilih Self Freeze atau Freeze Trap; jika timeout, Self Freeze. |
| 13 | Tactical OFF: Land Mine otomatis dipasang di posisi stabil penerima saat reward diproses; bila tidak valid, item habis dan log alasan. |
| 14 | Shield/Shield Trap berkurang sekali di akhir personal turn, termasuk turn yang diskip. Anchor berakhir pada awal personal turn berikutnya, tidak di akhir turn aktivasi. Efek yang diperoleh setelah roll pertama tidak berkurang pada turn perolehan; efek yang aktif sebelum roll pertama dapat berkurang pada akhir turn tersebut. |
| 15 | Boleh memakai beberapa item sebelum roll, satu per action, wajib menyelesaikan setiap effect/decision. Maksimum 16 action/reward chain per turn sebagai safety default; jika limit dicapai hentikan chain secara deterministik dan log, tetapi jangan menggantung phase. |
| 16 | Buff/debuff sejenis refresh max(sisa, durasi baru); tidak dijumlahkan. Freeze menambah satu pending skip per aktivasi berbeda; setiap pending skip menghilangkan tepat satu kesempatan roll dan tidak pernah menghasilkan Lucky Box atau decrement roll-based effect. Jangan memproses satu aktivasi dua kali. Double Dice memberi satu extra roll per aktivasi, dengan hard safety cap 8 extra roll per turn yang ditandai sebagai balancing default. |
| 17 | Bom dan Freeze Trap boleh berada di petak sama, tetapi hanya satu trap per tipe per petak. Overwrite bom tunduk pada Bomb Landing. Freeze Trap tidak dapat overwrite, item habis jika pemasangan terlarang. |
| 18 | Trap tidak boleh dipasang di 0 atau 100. Land Mine tetap tidak boleh dipasang di kepala ular. Freeze Trap dipasang pada posisi pemilik (bukan petak bebas), hanya armed setelah pemasang pergi, lalu satu injakan. |
| 19 | Permainan berakhir jika seluruh peserta awal aktif sudah mencapai 100 atau peserta yang tersisa dinyatakan forfeited oleh aturan timeout/leave yang eksplisit. Bila tinggal satu belum menang, game tetap berjalan sampai dia finish atau forfeit. Ranking winner terpisah dari forfeit. |
| 20 | Teleport minimum 0 dan maksimum direct 90. Sumber/tujuan harus berbeda jika ada alternatif legal; jika tidak ada, gagal aman. |
| 21 | Friendly Fire global berkurang sekali pada setiap transisi turn setelah aktivasi, termasuk turn ketika item diperoleh dan turn yang diskip Freeze, bukan extra roll. Ini mengikuti aturan V1 berbasis pergantian turn global. |
| 22 | Friendly Fire saat sudah aktif refresh ke max(sisa, durasi acak baru 5–16), tidak menambah durasi kumulatif. |
| 23 | Overshoot tetap memperoleh satu kesempatan Lucky Box karena roll valid dan aktual sudah terjadi, tetapi tidak menjalankan landing ulang. Hardcore gagal keluar 0 juga begitu. |
| 24 | Jika masih locked, Hardcore die=1 membuka dan bergerak ke 1 tanpa terbalik oleh Reverse Dice. Reverse Dice tetap kehilangan satu counter roll; efek lain mengikuti roll nyata. |
| 25 | Durability bom diundi saat trap dipasang, bukan saat item diperoleh. |
| 26 | Jika non-current player memperoleh Board Box akibat Swap, reward decision diberikan kepada penerima lewat queue yang memblokir aksi berikutnya; ia boleh Use Now/Keep/Discard walaupun bukan gilirannya, hanya untuk item reward tersebut. Timeout Keep jika slot ada, selain itu Discard; Tactical OFF selalu auto-use. |
| 27 | Inventory boleh dipakai lagi pada fase PRE_ROLL sebelum extra roll, dengan validasi fase/action cap; tidak saat animasi atau resolusi. |
| 28 | Tangga atau chain menuju tepat 100 juga menang. Teleport dan Dash hanya dilarang langsung memilih 100; semua gerakan yang sah ke 100 tetap memicu winner. |
| 29 | Trap baru armed setelah roll sah pemilik atau perpindahan aktual pemilik; roll diam yang sah dianggap kembali mendarat untuk jebakan, sehingga trap baru menyala dan langsung terpicu pada roll yang sama; portal, Friendly Fire, dan hadiah petak tidak berulang kecuali terjadi perpindahan aktual. |
| 30 | Friendly Fire mengenai seluruh pemain nonwinner lain yang menempati petak initial dice landing, diproses sebagai satu snapshot yang deterministik; pengirim tetap di tile sebelum efek berikut. |

### Tambahan safety/UX
- Turn countdown default 45 detik, decision countdown 20 detik. Server timeout melakukan aksi legal (auto-roll atau choice default; tidak mengulang RNG). Jika koneksi hilang, slot tetap reserved; setelah 3 personal turn berturut-turut auto-skip/auto-roll tanpa reconnect, tandai forfeit sesuai kebijakan yang ditampilkan sebelum match. Reconnect sah sebelum forfeit mengembalikan seluruh state dan pending decision. Host migration tidak menghentikan match.
- Untuk pending decision Freeze choice, gunakan Self Freeze sebagai fallback. Reward inventory fallback Keep jika ada slot, jika penuh Discard. Auto-roll hanya ketika fase menunggu roll dan tidak ada event pending.
- Setiap movement resolver menggunakan queue dengan batas kedalaman default 32, visited signature per chain (playerId + posisi + source + trap/portal id + perubahan state version yang relevan), dan event ID unik. Jika loop/limit, catat warning dan hentikan chain pada posisi valid terakhir; lanjutkan phase secara aman. Jangan memanggil RNG ulang ketika request replay.
- Winner dan spectator kebal terhadap semua item. Pada movement yang membuat winner, batalkan extra roll, pending rewards dan keputusan miliknya; tidak boleh mendapat Lucky Box baru. Pending reward player lain tetap diproses.
- Statistik hasil: simpan ranking, jumlah roll aktual, skips, boxes, item uses per tipe, snake/ladder/trap, dan durasi match. Sediakan opsi rematch dengan reset state dan map settings asli, room capacity yang sama dan profil token yang masih disetujui; gunakan matchId baru dan abaikan event lama.
- Reduced motion hanya mengubah animasi, bukan state. UI harus menampilkan tooltip tiap item (target, durasi, source) dan log efek untuk menghindari kebingungan.

### Interaction matrix ringkas
| Item | Target/scope | Wajib diperhatikan |
|---|---|---|
| Friendly Fire | Global, direct dice landing | Tidak bisa diblokir Shield, Shield Trap atau Anchor; semua korban ke 0 |
| Shield | Diri | Hanya ular; counter personal turn |
| Shield Trap | Diri | Land Mine/Freeze Trap; bukan FF |
| Swap Place | Diri + target random eligible | Winner, Anchor dan locked tertentu excluded; resolve dua landing |
| Teleport | Diri | 0–90 direct; max +30/−50; chain boleh win |
| Freeze | Diri/trap | Tepat satu roll hilang, trap shield hanya melindungi dari trap |
| Break Ladders | Diri | 2 roll, hanya blokir naik tangga milik sendiri |
| Gravity | Diri | Max −35; resolver, bukan dice |
| Reverse Dice | Diri | 2 roll; Hardcore unlock die=1 prioritas |
| Double Dice | Diri | Extra roll independent; Lucky per roll; cancel jika win |
| Land Mine | Trap board | Armed setelah owner pergi; −10; durability/overwrite sesuai mode |
| Dash | Diri | Maju 3–8, 80+ diperkecil bertahap, cap 100 (boleh finis); tidak membuka lock; resolve landing |
| Anchor | Diri | Hanya proteksi menjadi target Swap |
| Lucky Charm | Diri | +10pp temporary; dua roll, max chance sebelum locked multiplier |
| Heavy Dice | Diri | 1 roll weighted; tetap 1–6 |
| Cleanse | Diri | Hapus personal debuff yang masih pending; tidak menghapus global/trap |

### State machine (implementasi)
Lobby → Starting → TurnStart → [FreezeSkip → TurnEnd / PreRoll] → UseItem → ResolveItem/Movement/Reward Queue → PreRoll → Roll → ResolveLanding → BoardReward → LuckyReward → ReduceRollEffects → [ExtraRoll → PreRoll / TurnEnd] → NextPlayer → GameOver. Server menjadi satu-satunya pengendali transisi. Setiap jalur yang masuk WinnerManager dapat membatalkan aksi pemilik dan kembali ke queue/turn berikutnya.

---

# 20. PROJECT ARCHITECTURE

Gunakan modular architecture.

Contoh struktur:

project/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── board/
│   │   ├── animations/
│   │   ├── inventory/
│   │   ├── hooks/
│   │   ├── stores/
│   │   ├── socket/
│   │   └── assets/
│   └── package.json
│
├── server/
│   ├── src/
│   │   ├── rooms/
│   │   ├── sockets/
│   │   ├── engine/
│   │   │   ├── GameEngine.ts
│   │   │   ├── TurnManager.ts
│   │   │   ├── DiceSystem.ts
│   │   │   ├── MovementResolver.ts
│   │   │   ├── LandingResolver.ts
│   │   │   ├── EffectManager.ts
│   │   │   ├── InventoryManager.ts
│   │   │   ├── MysteryBoxSystem.ts
│   │   │   ├── ProbabilitySystem.ts
│   │   │   ├── TrapManager.ts
│   │   │   └── WinnerManager.ts
│   │   ├── items/
│   │   │   ├── FriendlyFire.ts
│   │   │   ├── Shield.ts
│   │   │   ├── TrapShield.ts
│   │   │   ├── Swap.ts
│   │   │   ├── Teleport.ts
│   │   │   ├── Freeze.ts
│   │   │   ├── BreakLadders.ts
│   │   │   ├── Gravity.ts
│   │   │   ├── ReverseDice.ts
│   │   │   ├── DoubleDice.ts
│   │   │   ├── LandMine.ts
│   │   │   ├── Dash.ts
│   │   │   ├── Anchor.ts
│   │   │   ├── LuckyCharm.ts
│   │   │   ├── HeavyDice.ts
│   │   │   └── Cleanse.ts
│   │   ├── maps/
│   │   ├── config/
│   │   └── tests/
│   └── package.json
│
├── shared/
│   ├── types/
│   ├── events/
│   ├── constants/
│   └── schemas/
│
├── docs/
├── README.md
└── package.json

Pisahkan game logic dari rendering, network, dan UI.

Game engine harus dapat diuji tanpa membuka browser.

---

# 21. TESTING & QUALITY ASSURANCE

Buat automated test untuk setiap mekanik.

Minimal mencakup:

- Classic Mode tidak memiliki power-up.
- Classic Mode tidak mempunyai Bomb Landing.
- Hardcore membutuhkan angka 1.
- Semua pemain mulai dari 0.
- Lucky Mystery Box saat locked.
- Dynamic probability per player.
- Inventory maksimal 3 slot.
- Keep ketika inventory penuh.
- Automatic item usage.
- Shield memblokir ular.
- Shield tidak memblokir Friendly Fire.
- Shield Trap memblokir bom.
- Swap target validation.
- Winner immunity.
- Teleport maximum destination 90.
- Teleport maximum forward 30.
- Teleport maximum backward 50.
- Gravity maximum backward 35.
- Reverse Dice tepat 2 roll.
- Break Ladders tepat 2 roll.
- Double Dice melakukan dua roll independen.
- Win pada roll pertama Double Dice.
- Freeze menghilangkan satu kesempatan roll.
- Bom tidak aktif sebelum roll sah atau perpindahan aktual pemasang.
- Bom dapat mengenai pemasangnya.
- Bom gagal dipasang di kepala ular.
- Bomb Landing durability.
- Bomb overwrite validation.
- Chain reaction antarpetak.
- Infinite loop prevention.
- Exact 100.
- Overshoot tetap di posisi awal.
- Duplicate roll prevention.
- Invalid player action rejection.
- Reconnect synchronization.
- Winner menjadi spectator.
- Multiplayer room isolation.
- Kapasitas 2 dan 6 diterima, 1/7/non-integer ditolak; host start pada 2–6 active ready, pemain ketujuh ditolak, reconnect pemilik slot saat room penuh berhasil.
- Profil unik, validasi nickname, token stacking 2–6, profil tidak dapat diubah sesudah match dimulai, reconnect tidak menambah slot, settings dan map immutable.
- Setiap map: source unik, arah benar, tidak ada cycle, legal bounds, exact 100 dapat dicapai dari seluruh posisi. Uji finishing dari tangga 88→100 di Frozen Peaks, dan overshoot tidak meroll landing.
- Dash 3–8 petak (80+ bertahap lebih pendek), max 100, tidak membuka lock, chains diproses; Anchor mengecualikan target Swap namun bukan Friendly Fire; Lucky Charm dua roll dan cap chance; Heavy Dice distribution dan satu roll; Cleanse hanya relevant debuff serta tidak mengembalikan skipped roll.
- V2 reward table 16 item, total bobot 100, Classic pool kosong di empat map; locked Swap/Teleport bobot setara, Dash tidak tersedia.
- Deadline keputusan, disconnect/reconnect, host migration, `actionId` idempotency, no duplicate item effect, no client-authored RNG, 2–6 player simultaneous join/roll. Uji browser pada dua client terpisah minimal, ulangi 6 koneksi.

Gunakan injectable RNG atau seeded random untuk automated testing sehingga hasil pengujian dapat direproduksi.

Lakukan simulasi ribuan pertandingan menggunakan bot sederhana untuk mendeteksi:

- Game yang tidak pernah selesai.
- Negative position.
- Invalid position.
- Impossible state.
- Infinite chain reaction.
- Counter yang tidak berkurang.
- Turn yang berhenti.
- Winner yang masih terkena efek.
- Ketidakseimbangan probabilitas item.

Jangan mengklaim pengujian berhasil jika belum benar-benar dijalankan.

---

# 22. DEVELOPMENT WORKFLOW

Kerjakan secara bertahap.

PHASE 1 — REQUIREMENT ANALYSIS

- Baca seluruh spesifikasi.
- Buat requirement matrix.
- Identifikasi konflik dan ambiguitas.
- Pisahkan aturan final dan asumsi.
- Buat daftar pertanyaan prioritas.
- Buat Game Design Document.
- Buat game engine flow.
- Buat state machine.
- Buat interaction matrix seluruh item.

PHASE 2 — CORE ENGINE

- Board system dan validasi registry empat map baru.
- Player state, kapasitas dan custom identity/token.
- Turn management.
- Dice system.
- Movement resolver.
- Snake and ladder.
- Hardcore.
- Win condition.
- Spectator.

PHASE 3 — POWER UP ENGINE

- Seluruh 16 item beserta registry dan weighted reward table.
- Dynamic probability.
- Mystery Box.
- Inventory.
- Traps.
- Bomb Landing.
- Chain reaction.
- Effect duration.

PHASE 4 — MULTIPLAYER

- Create room.
- Join room.
- Lobby.
- Ready system dan validasi custom player 2–6.
- Realtime synchronization.
- Reconnect.
- Server validation.

PHASE 5 — FRONTEND

- Home page.
- Create room.
- Lobby.
- Game board.
- Character tokens dengan custom avatar/warna/bentuk, 2–6 token per petak.
- Preview empat map baru.
- Inventory.
- Popups.
- Game result.

PHASE 6 — POLISH

- Animations.
- Visual effects.
- Sound effects.
- Responsive design.
- Performance optimization.

PHASE 7 — VERIFICATION

- Unit tests.
- Integration tests.
- Multiplayer tests.
- Browser tests.
- Simulation.
- Bug fixing.
- Retesting.

PHASE 8 — DELIVERY

- Complete working source code.
- Installation guide.
- Development commands.
- Production build.
- Configuration guide.
- Deployment guide.
- Test report.
- Known limitations.

---

# 23. IMPORTANT DEVELOPMENT RULES

- Jangan menghilangkan fitur yang sudah disebutkan.
- Jangan mengubah aturan gameplay tanpa menjelaskan alasannya.
- Jangan membuat tombol palsu atau fitur yang hanya bersifat visual.
- Jangan menggunakan dummy logic sebagai implementasi final.
- Jangan hardcode hasil dadu.
- Jangan mempercayai state yang dikirim client.
- Jangan mencampur game engine dengan komponen UI.
- Jangan membiarkan pemain melakukan roll sebelum efek item selesai.
- Jangan membuat Classic memiliki Bomb Landing.
- Jangan membuat Break Ladders menghancurkan tangga secara global.
- Jangan membuat Friendly Fire hanya berlaku untuk pemilik.
- Jangan membuat Double Dice menjumlahkan kedua dadu.
- Jangan membuat bom langsung aktif sebelum roll sah atau perpindahan aktual pemasang.
- Jangan membuat Teleport langsung mencapai 100.
- Jangan membuat winner dapat terkena efek.
- Jangan mengurangi durasi efek sebelum waktunya.
- Jangan mengabaikan interaksi antara item dan efek petak.
- Jangan menyatakan fitur selesai jika belum berfungsi.
- Pertahankan konsistensi requirement selama seluruh proses pengembangan.

Jika konteks percakapan mulai panjang, buat dan perbarui dokumen berikut:

- GAME_DESIGN.md
- GAME_RULES.md
- ARCHITECTURE.md
- DECISIONS.md
- IMPLEMENTATION_STATUS.md
- TEST_REPORT.md

Gunakan dokumen tersebut sebagai sumber referensi agar aturan permainan tidak berubah selama pengembangan.

---

# 24. FIRST TASK

Untuk respons pertamamu, lakukan analisis menyeluruh terhadap seluruh spesifikasi ini.

Berikan:

1. Pemahaman lengkap konsep permainan.
2. Requirement matrix.
3. Daftar 16 item (11 lama + 5 baru) dan interaksinya.
4. Diagram turn flow menggunakan Mermaid.
5. Diagram state machine.
6. Prioritas penyelesaian efek.
7. Analisis konflik aturan.
8. Edge cases yang belum ditentukan.
9. Rekomendasi balancing.
10. Rekomendasi arsitektur project.
11. Daftar hanya pertanyaan yang belum terselesaikan oleh baseline keputusan V2, jika masih ada; jangan mengulang 30 pertanyaan yang telah dijawab sebagai default.
12. Roadmap implementasi.

Gunakan dokumen ini sebagai sumber requirement dan baseline keputusan V2; mulai dengan analisis singkat dan requirement matrix, kemudian eksekusi bertahap jika source project atau instruksi build baru tersedia. Jangan mengarang hasil inspect, source code lama, test, multiplayer atau deployment.

Jika hanya diberikan dokumen tanpa source, serahkan revisi spesifikasi dan konfigurasi map yang tervalidasi; jelaskan bahwa implementasi aplikasi belum dilakukan. Jika diberikan source atau perintah membangun dari nol, lanjutkan implementasi secara nyata, bertahap, terintegrasi, dan teruji sampai game dapat dimainkan secara multiplayer.

Target akhir adalah game multiplayer yang benar-benar berfungsi dan dapat dijalankan, bukan sekadar prototype tampilan.
