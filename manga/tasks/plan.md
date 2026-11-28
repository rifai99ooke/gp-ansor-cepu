# Rencana Recommended untuk Folio

[Rencana lanjutan TF-IDF](#rencana-lanjutan-tf-idf) memuat rancangan berikutnya untuk Recommended.

## Pengalaman pengguna

Tambahkan **Recommended** tepat di atas **Popular manga** di beranda. Jika ada riwayat, urutannya menjadi **Continue reading**, **Recommended**, **Popular manga**, lalu **Latest updates**. Gunakan grid dan kartu sampul yang sama seperti katalog. Enam kartu mengikuti kolom responsif yang sudah ada.

Saat profil pembaca punya cukup data, tampilkan hingga empat judul yang cocok dan dua judul untuk eksplorasi. Beri alasan singkat pada pilihan personal, misalnya “Mirip dengan Frieren · Fantasy, Adventure”. Untuk pengunjung baru, atau saat kecocokan kurang dari empat, isi slot yang tersisa dengan pilihan harian lintas genre. Judul harian stabil sepanjang hari dan bisa berganti pada hari berikutnya.

## Data dan privasi

- Gunakan ID tag MangaDex dari grup `genre` dan `theme`. ID menjaga kecocokan saat label tag diterjemahkan. Simpan ID tag sebagai metadata opsional pada kartu di bookmark dan riwayat, melalui jalur detail dan reader yang sudah ada. Pertahankan kompatibilitas penyimpanan dan ekspor Library versi 1.
- Entri lama tanpa tag tetap bisa dipakai. Cocokkan ID judulnya dengan kandidat publik untuk melengkapi tag jika tersedia. Entri lama di luar kumpulan kandidat tetap dikecualikan dari hasil. Profilnya mulai belajar dari judul tersebut ketika Folio menyimpan progres baru atau bookmark baru dengan tag.
- Sediakan satu endpoint Folio untuk kumpulan kandidat publik yang sama bagi semua pengunjung. Mulai dari 24 judul populer halaman pertama yang sudah dipakai beranda, 24 judul populer halaman kedua, dan 24 judul dari urutan `newest`. Gunakan kembali cache dan pembatas laju katalog. Ambil tag dan sampul dari respons daftar yang sama. Gunakan filter bahasa, rating, Doujinshi, dan blocklist yang berlaku di katalog.
- Muat kandidat setelah hidrasi secara independen dari rak lain. Hitung profil, pengecualian, dan urutan di browser. Permintaan kandidat berisi kueri katalog publik. Bookmark, progres, serta ID judul dari riwayat tetap berada di perangkat.

## Algoritma versi pertama

1. **Bentuk profil per judul.** Ambil hingga 10 judul terbaru dari bookmark dan 10 dari riwayat. Beri bobot 3 untuk bookmark dan 1–3 berdasarkan jumlah bab berbeda yang sudah benar-benar dibaca, maksimal tiga poin. Membuka halaman pertama saja tidak dihitung sebagai sinyal baca. Judul yang dibaca dan disimpan boleh mendapat kedua bobot. Bagi bobot judul ke tag yang dimilikinya agar judul dengan banyak tag tidak mendominasi.
2. **Saring dan beri skor.** Hapus duplikat dan keluarkan semua judul yang ada di bookmark, riwayat, atau enam kartu **Popular manga**. Skor kandidat adalah jumlah bobot tag profil yang cocok dibagi akar jumlah tag kandidat. Skor nol masuk pilihan eksplorasi. Gunakan posisi di daftar popularitas sebagai pemecah seri jika tersedia, lalu ID sebagai pemecah seri terakhir yang stabil.
3. **Susun enam kartu.** Pilih sampai empat skor positif tertinggi. Isi hingga dua slot eksplorasi dengan judul yang menambah variasi genre. Jika kecocokan kurang dari empat, tambah pilihan lintas genre dari sisa kandidat. Untuk urutan pilihan harian, gunakan tanggal UTC dan ID judul sebagai seed. Apabila kandidat layak kurang dari enam, tampilkan jumlah yang tersedia.
4. **Beri alasan yang sesuai data.** Untuk rekomendasi personal, ambil judul sumber yang menyumbang skor terbesar dan tampilkan maksimal dua tag yang sama. Gunakan label pilihan harian atau eksplorasi untuk slot yang sesuai.

Contoh. Jika pembaca menyimpan _Frieren_, kandidat dengan **Fantasy** dan **Adventure** biasanya berada di atas kandidat dengan **Fantasy** saja, dengan asumsi jumlah tag kandidat sebanding.

## Urutan implementasi

1. Buat kumpulan kandidat publik dengan metadata minimum dan cache bersama.
2. Tampilkan rak pilihan harian dengan kartu yang sudah ada.
3. Perkaya data lokal dari detail dan reader sambil menerima entri Library lama.
4. Tambahkan peringkat personal, alasan rekomendasi, dan pengujian alur utuh.

Kriteria penerimaan dan perintah verifikasi setiap tahap ada di [daftar tugas](todo.md).

## Risiko dan pilihan awal

| Kondisi                                        | Penanganan                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Genre khusus jarang muncul di 72 kandidat awal | Tampilkan pilihan eksplorasi yang tersedia. Ukur cakupan dengan beberapa profil contoh sebelum memperluas kandidat.             |
| MangaDex lambat atau salah satu daftar gagal   | Gunakan daftar yang berhasil. Jika semua gagal, sembunyikan rak. Beranda dan rak lain tetap bisa digunakan.                     |
| Impor Library lama belum punya tag             | Terima impor dan manfaatkan kecocokan dengan metadata kandidat publik. Pilihan harian mengisi slot saat sinyal personal kurang. |
| Judul berulang di beberapa sumber              | Gabungkan berdasarkan ID sebelum memberi skor dan mengisi slot.                                                                 |

## Rencana lanjutan TF-IDF

Folio memeringkat rekomendasi dari dua kelompok fitur. **Sinopsis** memberi sinyal tentang kemiripan premis. **Genre** memberi sinyal dari klasifikasi MangaDex. Sinopsis memakai TF-IDF, genre memakai IDF, dan cosine similarity mengukur kemiripan kedua kelompok fitur dengan profil pembaca.

### Korpus dan indeks IDF

- Mulai dengan 20 halaman katalog yang masing-masing memuat 24 judul. Ambil 10 halaman populer, 5 halaman terbaru ditambahkan, dan 5 halaman terbaru diperbarui. Ini menghasilkan hingga **480 entri sebelum deduplikasi**. Catat jumlah judul unik dan cakupan genre sebagai bagian dari evaluasi sampel.
- Terapkan filter bahasa terjemahan, rating, Doujinshi, dan blocklist Folio. Ambil sinopsis dari respons daftar yang sama. Gunakan antrean permintaan MangaDex yang sudah tersedia.
- Bangun indeks melalui perintah terpisah dari siklus permintaan beranda. Simpan versi indeks, bahasa sinopsis, versi tokenisasi, tanggal pembuatan, jumlah dokumen, dan tabel IDF publik. Terbitkan indeks yang sudah divalidasi sebagai satu snapshot. Gunakan snapshot terakhir yang valid jika pembaruan gagal.
- Hitung indeks sinopsis dari teks dalam bahasa konfigurasi Folio, yang bawaan nilainya Inggris. Judul tanpa sinopsis yang bisa digunakan dalam bahasa itu masih dapat menyumbang fitur genre.
- Sumber kandidat beranda tetap menggunakan tiga daftar yang ada, dengan hingga 72 entri sebelum deduplikasi. Korpus yang lebih besar dipakai untuk statistik IDF.

[Lebih lanjut tentang batas API MangaDex](https://api.mangadex.org/docs/2-limitations/) · [Kandidat yang digunakan saat ini](../src/lib/mangadex/catalogue.ts)

### Bentuk fitur dan rumus

| Kelompok | Unit fitur             | Pembobotan                | Dokumen untuk IDF                                                  |
| -------- | ---------------------- | ------------------------- | ------------------------------------------------------------------ |
| Sinopsis | Kata hasil tokenisasi  | Frekuensi kata × IDF      | Judul unik dengan sinopsis yang bisa digunakan dalam bahasa indeks |
| Genre    | ID unik genre MangaDex | IDF setiap genre yang ada | Seluruh judul unik yang lolos penyaringan korpus                   |

Normalisasi huruf dan Unicode pada sinopsis, abaikan tautan serta kata umum sesuai bahasa, dan batasi jumlah term per judul. Gunakan tokenisasi yang sama saat membangun indeks dan menyiapkan fitur judul. Untuk percobaan awal, pertahankan term sinopsis yang muncul pada sedikitnya dua judul. Folio menghitung **Martial Arts** sebagai satu fitur genre berdasarkan ID-nya.

```text
N = jumlah judul dalam korpus kelompok fitur
df(term) = jumlah judul unik yang memuat term tersebut
idf(term) = ln((N + 1) / (df(term) + 1)) + 1
bobot_genre = idf(genre) untuk ID genre yang dimiliki judul
bobot_kata_sinopsis = frekuensi(kata, judul) × idf(kata)
```

Gunakan bobot 1 untuk genre yang belum tercatat dalam sampel. Abaikan kata sinopsis di luar kosakata indeks. [Rumus TF-IDF](https://scikit-learn.org/stable/modules/feature_extraction.html#tfidf-term-weighting)

### Alur data dan pemeringkatan

1. **Kandidat publik.** Perluas respons `GET /api/catalogue/recommendations` dengan tabel dan versi IDF serta ringkasan frekuensi kata per kandidat. Jadikan bagian baru opsional agar respons kandidat tetap bisa dipakai ketika indeks belum tersedia. Baca indeks yang terbit dari server.
2. **Profil pembaca.** Untuk judul yang dibaca atau disimpan, catat ringkasan frekuensi kata sekali per ID manga sebagai metadata opsional Library versi 1. Simpan bahasa dan versi tokenisasi bersama ringkasan. Batasi jumlah judul, term, dan byte ringkasan. Validasi format dan ukuran ketika mengimpor Library. Frekuensi kata bisa diberi bobot ulang saat tabel IDF diperbarui. Entri lama dapat meminjam ringkasan dari kandidat publik dengan ID sama. Untuk judul lama di luar kandidat, sinyal sinopsis tersedia setelah judul dikunjungi dan disimpan atau dibaca kembali.
3. **Peringkat lokal.** Bangun vektor profil genre dan sinopsis di browser. Normalisasi kontribusi fitur setiap judul menurut jumlah bobot fiturnya sebelum memberi bobot interaksi. Gunakan bobot Folio saat ini, yaitu 3 poin per bookmark dan hingga 3 poin tambahan dari bab berbeda yang dibaca melewati halaman pertama.
4. **Gabungan skor.** Hitung cosine similarity untuk setiap kelompok yang memiliki vektor valid. Gunakan **60% skor genre + 40% skor sinopsis**. Jika hanya satu kelompok tersedia, pakai skornya secara penuh. Bedakan data kosong dari skor kemiripan yang memang nol. Bila indeks tidak tersedia, pakai pencocokan genre. Bila tidak ada kecocokan personal, isi rak dari pilihan harian.
5. **Pemilihan kartu.** Terapkan pengecualian Library dan Popular, prioritas keragaman bagian beranda, serta kuota desktop dan ponsel. Gunakan popularitas dan ID sebagai pemecah seri. Alasan personal dapat menampilkan genre yang cocok atau teks seperti “Sinopsis mirip dengan …” jika sinopsis menjadi dasar kecocokan.

Permintaan rekomendasi mengambil kandidat dan statistik IDF publik yang sama untuk setiap pembaca. Browser membaca bookmark dan riwayat dari Library lokal untuk menghitung profil dan skor personal. [Kontrak kartu](../src/lib/mangadex/types.ts) · [Penyimpanan Library](../src/lib/local.ts) · [Pemeringkatan](../src/lib/recommendations.ts) · [Rumus cosine similarity](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.pairwise.cosine_similarity.html)

### Urutan implementasi

1. Bangun indeks genre, lalu gunakan IDF untuk membobot setiap genre.
2. Tambahkan tokenisasi dan indeks sinopsis, lalu sertakan frekuensi kata kandidat dalam respons publik.
3. Catat metadata sinopsis dari bookmark dan progres baca, termasuk saat posisi halaman masih sama.
4. Gabungkan kedua skor dan tampilkan alasan yang sesuai dengan sumber kecocokan.
5. Ukur hasil, tetapkan bobot setelah evaluasi, dan dokumentasikan perintah pembaruan indeks. [Checklist tahap lanjutan](todo.md#rencana-lanjutan-tf-idf)

### Evaluasi dan kriteria penerimaan

- Bandingkan pencocokan genre tanpa indeks, IDF genre, serta gabungan dengan TF-IDF sinopsis. Pakai profil uji, daftar kandidat, dan label relevansi yang sama. Ukur **Precision@8**, yaitu jumlah judul relevan di posisi personal 1–8 dibagi delapan. Catat kasus ketika sinopsis menemukan premis serupa atau menggeser hasil yang relevan.
- Siapkan fixture untuk genre umum dan langka, genre serupa dengan sinopsis berbeda, kemiripan sinopsis tanpa genre bersama, sinopsis kosong, serta rekomendasi dari Library lama. Gunakan fixture lokal untuk memastikan hasil dapat diulang.
- Verifikasi kuota 8 personal + 4 eksplorasi di desktop dan 4 personal + 2 eksplorasi di ponsel ketika kandidat cukup. Uji pilihan harian, pengecualian judul, indeks yang gagal dimuat, dan permintaan kandidat yang tidak membawa profil.
- Uji ekspor dan impor ulang Library pada kapasitas yang didukung. Selaraskan batas ukuran impor dan ekspor sebelum metadata baru ikut disimpan dan laporkan kegagalan penyimpanan dengan benar. Ukur ukuran respons kandidat, waktu pemuatan, dan waktu pemeringkatan di ponsel sebelum menetapkan batas data final.

### Risiko yang perlu diperiksa

| Risiko                                                     | Pemeriksaan dan penanganan                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Sampel cenderung berisi manga populer atau baru            | Catat cakupan genre dan hasil per profil. Perluas atau ubah komposisi sampel jika genre tertentu kurang terwakili.        |
| Sinopsis kosong atau berbeda bahasa                        | Gunakan satu bahasa per indeks dan gunakan skor genre jika fitur teks tidak tersedia.                                     |
| Ringkasan berulang di riwayat dan membesarkan file Library | Simpan sekali per judul, batasi ukuran metadata, dan uji pemulihan file ekspor.                                           |
| Versi fitur tidak cocok                                    | Gunakan hanya ringkasan dengan bahasa dan tokenisasi yang cocok. Beri bobot ulang ringkasan yang cocok saat IDF berganti. |
| Indeks atau API MangaDex gagal diperbarui                  | Pertahankan indeks terakhir yang valid. Gunakan pencocokan genre saat indeks belum dapat digunakan.                       |
