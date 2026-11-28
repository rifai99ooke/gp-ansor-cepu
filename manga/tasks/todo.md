# Daftar tugas Recommended

[Rencana lanjutan TF-IDF](#rencana-lanjutan-tf-idf) memuat tahap implementasi berikutnya.

## 1. Kumpulan kandidat publik

- [x] Tambahkan pemetaan kartu dengan ID dan label tag genre serta tema di modul MangaDex.
- [x] Sediakan endpoint kandidat publik. Pakai daftar 24 populer yang sudah dipakai beranda, halaman populer kedua, serta daftar `newest`, dengan cache dan filter katalog yang sama.
- [x] Gabungkan kandidat berdasarkan ID. Jika sebagian daftar gagal, kembalikan daftar yang tersedia.
- Verifikasi dengan Vitest untuk filter katalog, deduplikasi, kegagalan parsial, dan pemakaian cache. Jalankan `pnpm test`.
- Lokasi utama `src/lib/mangadex/catalogue.ts`, `src/lib/mangadex/types.ts`, dan `src/app/api/catalogue/[...path]/route.ts`.

## 2. Rak Recommended dan pilihan harian

- [x] Tambahkan rak hanya di beranda, tepat di atas **Popular manga**, memakai grid yang sudah ada.
- [x] Pilih hingga enam judul berbeda lintas genre dengan urutan stabil per tanggal UTC. Hindari duplikat dari rak populer dan judul yang sudah ada di Library.
- [x] Muat rak secara independen. Jika kandidat kosong atau tidak tersedia, lanjutkan menampilkan rak lain.
- Verifikasi dengan Vitest untuk urutan harian dan Playwright untuk posisi rak, tampilan desktop serta ponsel, dan keadaan saat endpoint gagal.
- Dependensi tugas 1. Lokasi utama `src/app/(site)/page.tsx`, `src/components`, dan `src/lib/strings.ts`.

### Checkpoint

- [x] Beranda bersih menampilkan pilihan harian. **Popular manga** dan **Latest updates** tetap berfungsi saat kandidat gagal dimuat.

## 3. Metadata Library

- [x] Tambahkan metadata tag opsional pada kartu yang disimpan dari detail manga dan reader. Terus terima entri serta ekspor Library versi 1.
- [x] Gunakan metadata kandidat yang cocok untuk melengkapi entri lama saat menyusun profil di browser.
- Verifikasi dengan Vitest untuk impor tanpa tag dan ekspor ulang, serta Playwright untuk alur bookmark dan simpan progres.
- Lokasi utama `src/lib/local.ts`, `src/app/(site)/manga/[id]/page.tsx`, dan `src/app/read/[chapterId]/page.tsx`.

## 4. Peringkat personal

- [x] Hitung profil dari bookmark dan bab yang dibaca. Uji pembatas bobot per judul dan perilaku saat data belum cukup.
- [x] Tampilkan hingga empat kecocokan dan dua pilihan eksplorasi beserta alasannya. Isi kekurangan dengan pilihan harian dan hindari semua judul yang sudah ada di riwayat, bookmark, atau rak populer.
- [x] Perbarui rekomendasi saat Library berubah. Pastikan permintaan kandidat tetap sama untuk profil yang berbeda.
- Verifikasi dengan Vitest untuk bobot, alasan, urutan, dan deduplikasi. Jalankan Playwright dengan Library kosong, impor lama, serta profil yang sudah punya tag.
- Dependensi tugas 2 dan 3. Lokasi utama modul pemeringkatan di `src/lib` dan komponen rak di `src/components`.

### Checkpoint akhir

- [x] `pnpm lint`, `pnpm test`, dan `pnpm build` lulus.
- [x] `pnpm test:e2e` mengonfirmasi rekomendasi di beranda dan tidak ada permintaan langsung dari browser ke MangaDex.

## Rencana lanjutan TF-IDF

[Rancangan dan kriteria penerimaan](plan.md#rencana-lanjutan-tf-idf)

### 5. Bangun tabel IDF genre

- [x] Buat pengambilan sampel di luar permintaan beranda. Gunakan filter, antrean MangaDex, dan deduplikasi berdasarkan ID judul.
- [x] Hitung frekuensi dokumen genre dari fixture dan hasilkan snapshot versi tertentu. Jalankan ulang dan pastikan input yang sama memberi bobot yang sama.
- Hasil diterima ketika genre langka mendapat IDF lebih besar, genre duplikat dihitung sekali per judul, dan pengambilan sampel gagal tanpa mengganti snapshot sebelumnya.
- Verifikasi dengan Vitest. Area utama modul indeks baru dan [modul katalog](../src/lib/mangadex/catalogue.ts).

### 6. Pakai IDF genre di Recommended

- [x] Sertakan tabel IDF genre sebagai bagian opsional respons kandidat. Hitung profil genre dan cosine similarity di browser.
- Hasil diterima ketika genre langka dapat memengaruhi peringkat, bobot bookmark dan bab mengikuti aturan Folio, dan rak mencocokkan genre saat indeks belum tersedia.
- Verifikasi dengan Vitest pada kandidat dan peringkat, lalu jalankan `pnpm typecheck`. Bergantung pada tugas 5. [Peringkat](../src/lib/recommendations.ts) · [Rak Recommended](../src/components/recommended.tsx)

### Checkpoint pembobotan genre

- [x] Folio dapat menampilkan rekomendasi berbobot IDF genre dari profil fixture serta beralih ke pencocokan genre jika indeks kosong.

### 7. Bangun indeks kata sinopsis

- [x] Tambahkan tokenisasi sinopsis sesuai bahasa indeks dan hitung IDF kata memakai korpus yang sama.
- Hasil diterima ketika pengulangan kata menaikkan TF dan setiap judul menambah DF paling banyak sekali. Sinopsis kosong atau berbeda bahasa tidak membuat indeks gagal.
- Verifikasi dengan Vitest memakai fixture sinopsis. Bergantung pada tugas 5.

### 8. Muat fitur sinopsis kandidat

- [x] Sertakan versi, tabel IDF sinopsis, dan frekuensi kata kandidat dari respons katalog yang sama. Ukur ukuran responsnya.
- Hasil diterima ketika kandidat memiliki frekuensi kata yang dapat dipakai untuk pemeringkatan, kandidat tanpa sinopsis masih muncul di kumpulan, dan browser tidak meminta detail tambahan per kandidat.
- Verifikasi dengan unit test kandidat dan inspeksi permintaan Playwright. Bergantung pada tugas 6 dan 7. [Kandidat publik](../src/lib/mangadex/catalogue.ts)

### 9. Simpan fitur sinopsis dari bookmark

- [x] Tambahkan ringkasan opsional yang disimpan sekali per ID manga. Terapkan batas data dan selaraskan ukuran file yang didukung oleh impor serta ekspor.
- Hasil diterima ketika bookmark dari luar kandidat dapat menyumbang sinyal sinopsis, impor Library versi 1 lama berhasil, dan file ekspor Library yang didukung bisa diimpor kembali.
- Verifikasi dengan Vitest dan Playwright untuk penyimpanan, impor, dan ekspor. Bergantung pada tugas 7. [Library](../src/lib/local.ts) · [Detail manga](../src/components/detail.tsx)

### 10. Simpan fitur sinopsis dari progres baca

- [x] Teruskan ringkasan dari detail manga ke reader dan gunakan penyimpanan yang sama saat progres tercatat. Lengkapi ringkasan pada progres lama ketika posisi halaman sama.
- Hasil diterima ketika beberapa bab dari seri yang sama merujuk ke satu ringkasan, membuka halaman pertama saja tetap tidak menambah bobot baca, dan judul tanpa sinopsis masih menyumbang sinyal genre bila tersedia.
- Verifikasi dengan Vitest untuk progres dan Playwright untuk reader. Bergantung pada tugas 9. [Halaman reader](../src/app/read/[chapterId]/page.tsx) · [Komponen reader](../src/components/reader.tsx)

### Checkpoint data sinopsis

- [x] Kandidat, bookmark, serta progres baca menggunakan bahasa dan aturan tokenisasi yang sama. Library lama tetap memberikan rekomendasi.

### 11. Gabungkan skor dan perbarui alasan rekomendasi

- [x] Terapkan bobot 60% genre dan 40% sinopsis. Tambahkan alasan berdasarkan sinopsis dan pertahankan pilihan harian jika profil belum memberi sinyal.
- Hasil diterima ketika sinopsis serupa membantu merekomendasikan judul dari genre berbeda, sinopsis kosong memakai skor genre, dan semua kuota serta pengecualian Folio lulus tes.
- Verifikasi dengan Vitest untuk pemeringkatan dan Playwright untuk beranda desktop serta ponsel. Bergantung pada tugas 8 dan 10. [Peringkat](../src/lib/recommendations.ts) · [Rak Recommended](../src/components/recommended.tsx)

### 12. Evaluasi kualitas dan siapkan pembaruan indeks

- [x] Catat Precision@8 dan contoh hasil dari tiga varian pada kandidat serta profil uji yang sama. Ukur ukuran payload dan waktu pemeringkatan di browser.
- [x] Dokumentasikan bobot terpilih, dasar pemilihan sampel, cara memperbarui snapshot indeks, dan perilaku saat indeks gagal dimuat.
- Hasil diterima ketika angka evaluasi dan keputusan bobot tercatat, metode baru dapat diuji ulang memakai fixture, dan kegagalan pembaruan indeks dapat ditangani.
- Verifikasi dengan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, dan `FOLIO_TEST_CHROME=1 pnpm test:e2e`. Bergantung pada tugas 11. [Dokumentasi rekomendasi](../docs/sistem-rekomendasi.md)

### Checkpoint sebelum rilis

- [x] Filter katalog, pilihan harian, kuota layar, Library versi 1, dan privasi permintaan lolos pemeriksaan.
- [x] Bobot gabungan ditinjau berdasarkan hasil evaluasi dan data tidak membebani pemuatan beranda.
