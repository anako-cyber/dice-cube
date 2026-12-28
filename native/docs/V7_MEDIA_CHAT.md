# RUNG V7 — Media chat

- Paste atau pilih PNG/JPEG/BMP/AVIF, WebP dan GIF. Gambar statis dikonversi ke WebP di browser dengan kualitas adaptif dan dimensi maksimal 2048 px, tanpa upscale atau perubahan rasio. Sumber sampai 30 MB dan 40 megapiksel; hasil maksimal 5.000.000 byte (5 MB).
- GIF dan animated WebP dipertahankan jika dalam batas file dan dimensi; di luar batas ditolak, bukan kehilangan animasi diam-diam. Browser harus mendukung format sumber. URL eksternal tetap teks.
- Preview ukuran hasil, pembatalan, serta klik gambar untuk lightbox. Upload tidak memakai lock aksi permainan, polling tetap berjalan. Node chat lama tidak dirender ulang sehingga animasi tetap stabil.
- Rust membatasi encoded payload, decoded bytes, dimensi dan signature/container GIF/WebP, 24 MB per room dan 128 MB total server. Media hanya dapat diambil dengan autentikasi room. Batas server bukan jaminan semua file valid secara penuh; browser tetap menjadi decoder.
- Tempo V6, Random Arena, power-ups dan state authoritative tidak berubah.

## Verifikasi
- cargo test --locked: 16 test lulus.
- Rust skill lint modul baru: lulus.
- HTTP integration: tepat 5 MB round-trip; 5.000.002 byte ditolak, autentikasi dan seluruh regresi game lulus.
- QA browser Chromium cloud (isolated QA build, kode produksi yang sama): paste PNG sintetis 13.212.102 byte -> WebP 1.937.180 byte, 2048×1365. Dalam chat tampil 190×127 CSS px (rasio terjaga); lightbox terbuka/tertutup, GIF asli dipertahankan, node lama stabil, tidak ada overflow horizontal desktop. Ini tes browser nyata melalui aplikasi QA yang mensimulasikan paste.
- tests/browser_media.py merupakan tes Playwright opsional untuk lingkungan yang memiliki Chromium lokal; di komputer build ini Chromium CLI tidak tersedia, jadi tes browser dilakukan lewat Chromium cloud. Mobile fisik belum diuji.
