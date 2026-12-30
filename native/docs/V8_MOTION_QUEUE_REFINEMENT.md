# Penyelarasan visual dan giliran

Revisi lokal berdasarkan `5bf3031`, tidak termasuk adapter edge historis. Ketentuan ini menggantikan aturan lama tentang timing Self Freeze dan Double Dice pada native.

- **Live Events:** log historis tetap lengkap. Dua baris Live Events hanya maju saat frame tersebut dipresentasikan; tiap gerakan Gravity, tangga, ular, dan efek lain mempertahankan log aktif selama geraknya. Pop-up power-up di dalam map mempertahankan gaya dan durasinya.
- **Trap:** snapshot publik board item hanya dikirim pada frame yang berubah. Trap belum aktif tampil pudar dan tanpa gembok (durability tetap terlihat). Saat pemilik meninggalkan petak, frontend menaikkan opacity setelah first hop; gerakan non-hop mengaktifkan visual pada landing. Server tetap menentukan status armed dan hasilnya. Trap yang habis fade-out. Peringatan bom sebelum ledakan yang sudah ada dipertahankan.
- **Freeze & Double Dice:** Freeze yang terpicu pada giliran sendiri tidak mengambil roll saat itu, termasuk roll tambahan. Satu hit Freeze memotong satu giliran pribadi mendatang. Double Dice antre hingga giliran pribadi berikutnya yang bisa dimainkan; Freeze mengambil giliran tetapi tidak menghabiskan bonus Double Dice yang masih antre. Batas 8 roll tambahan dalam satu giliran dipertahankan.
- **Pion:** nama tetap dekat, dengan pencarian posisi label tanpa overlap dan tanpa garis. Enam avatar pada satu tile memakai cluster 3×2. Shield dan efek aktif menempel pada avatar; chip yang hilang fade-out, bukan blink. Panel pemain tetap menampilkan status lengkap. Nama panjang bisa terpotong pada peta kecil; teks lengkap tersedia pada panel pemain dan tooltip.
- **Start podium:** marker 0 permanen tepat di bawah petak 1, diikuti slot pribadi; ketika posisi kosong, FLIP bergeser satu per satu dengan gap. Jadwal server mengunci aksi hingga antrean selesai. Reduced-motion tetap menampilkan status final tanpa gerak berat.

## QA

```
cargo test --locked
cargo build --locked
python tests/integration.py
node --check web/app.js
# Server local, no production deployment; set CHROMIUM_EXECUTABLE.
python tests/browser_event_sequence.py http://127.0.0.1:8785
python tests/browser_start_podium.py http://127.0.0.1:8785
python tests/browser_pawn_effects.py http://127.0.0.1:8785
python tests/browser_six_pawns_capture.py http://127.0.0.1:8785
```

Fixture browser menggunakan room lokal sungguhan tetapi menyuntikkan snapshot publik deterministik (misalnya semua pion ada di petak 55) hanya di lingkungan QA, bukan lewat endpoint production. Screenshot ini tidak menunjukkan enam manusia terhubung.
