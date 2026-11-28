# Sistem rekomendasi Folio

Dokumentasi ini diperbarui pada **28 November 2026**. [Rencana implementasi](../tasks/plan.md#rencana-lanjutan-tf-idf)

Folio memakai **content-based filtering** dengan **IDF untuk genre**, **TF-IDF untuk sinopsis**, dan **cosine similarity** untuk menghitung skor kemiripan manga. Bookmark dan progres baca membentuk profil minat. Browser menghitung skor dari profil tersebut dan memilih hingga 12 kartu untuk bagian **Recommended**. Desktop menampilkan dua baris dengan enam kartu per baris. Layar hingga 1.000 piksel memiliki kuota tersendiri sebanyak enam kartu.

**Recommended** tampil di beranda utama, tepat di atas **Popular manga**. Jika ada riwayat, **Continue reading** tetap tampil lebih dulu. Rak rekomendasi memakai grid sampul yang sama di desktop dan ponsel. Halaman hasil pencarian, katalog yang difilter, dan halaman lanjutan tidak menampilkan rak ini. [Integrasi beranda](<../src/app/(site)/page.tsx>)

Fungsi `recommend()` menggabungkan skor genre dan sinopsis. Popularitas memecahkan skor personal yang sama. Satu bookmark dengan fitur genre atau sinopsis yang tersedia dapat menghasilkan kecocokan personal.

Untuk menelusuri implementasinya, buka [peta file dan fungsi](#9-peta-kode-terkait). Penjelasan berikut mencakup [sumber kandidat](#1-sumber-kandidat), [profil minat](#2-profil-minat-pembaca), [skor](#3-cara-skor-dihitung), [pemilihan kartu](#4-pemilihan-kartu-dan-pengulangan-di-beranda), [pilihan harian](#5-pilihan-harian-dan-label-kartu), [Library](#6-privasi-dan-kompatibilitas), [batas sistem](#7-batas-sistem), [pengujian](#8-verifikasi), dan [parameter](#10-parameter-yang-mengendalikan-perilaku).

## Alur data

```mermaid
flowchart TD
  subgraph server[Server Folio]
    MD[API MangaDex] --> TR[titleRecords dan cache katalog]
    TR --> CP[getRecommendationCandidates]
    IDX[Snapshot statistik IDF] --> CP
    CP --> API[GET /api/catalogue/recommendations]
    TR --> HOME[Data beranda populer dan terbaru]
    HOME --> IDS[popularIds dan elsewhereIds]
  end
  subgraph browser[Browser pembaca]
    API --> UI[Recommended]
    IDS --> UI
    LS[localStorage folio.library.v1] --> STORE[useLibrary]
    STORE --> UI
    UI --> R[recommend]
    R --> P[Profil minat dan skor cosine]
    P --> S[Seleksi personal, harian, eksplorasi]
    S --> GRID[CoverGrid dan alasan rekomendasi]
  end
```

Server beranda menghitung ID yang sudah terwakili pada bagian lain. `RecommendedShelf()` menunggu hasil daftar populer dan terbaru lewat `Promise.all()`, lalu mengirim `popularIds` dan `elsewhereIds` ke komponen `Recommended`. Hasil gagal dari masing-masing daftar sudah diubah menjadi `null` oleh pemanggilnya.

Sesudah komponen aktif di browser, `useEffect()` memuat kandidat dari endpoint Folio. Library lokal dan lebar layar menentukan susunan akhir. `useMemo()` menghitung ulang hasil ketika kandidat, bookmark, riwayat, ringkasan sinopsis Library, tanggal UTC, ID bagian beranda, atau kategori lebar layar berubah. Permintaan kandidat dilakukan sekali per pemasangan komponen. Perubahan Library memakai kandidat yang sudah dimuat. [Komponen rekomendasi](../src/components/recommended.tsx)

## 1. Sumber kandidat

Setelah komponen dimuat di browser, Folio meminta `GET /api/catalogue/recommendations` dari server Folio. Server mengambil maksimal **72 entri sebelum deduplikasi dan penyaringan lokal** dari tiga kueri katalog MangaDex berikut.

| Daftar                    | Maksimum | Urutan                                              |
| ------------------------- | -------: | --------------------------------------------------- |
| Popular, halaman 1        |       24 | Jumlah pengikut terbanyak, mulai dari hasil pertama |
| Popular, halaman 2        |       24 | Jumlah pengikut terbanyak, mulai dari hasil ke-25   |
| Recently added, halaman 1 |       24 | Entri yang paling baru dibuat di katalog MangaDex   |

Urutan `newest` memakai `createdAt` dari katalog MangaDex. Tanggal tersebut adalah waktu entri dibuat di katalog. Daftar **Latest updates** di beranda memakai waktu unggah bab terbaru.

Kueri meminta sampul bersama metadata judul dan menerapkan filter bahasa serta rating katalog. Server juga menyaring judul bertag **Doujinshi**, judul yang ada di blocklist, dan judul yang tidak memiliki nama atau sampul. Kandidat dari beberapa daftar digabung menurut ID. Jika sebuah judul muncul di daftar populer dan daftar terbaru, posisi popularitasnya tetap dipakai.

Setiap kandidat berisi ID, judul, alamat sampul melalui Folio, status, tahun, daftar genre, dan `popularityRank`. Jika model dan sinopsis tersedia, kandidat juga menyertakan `synopsisFeatures` berisi frekuensi kata dalam kosakata indeks. Sinopsis berasal dari respons daftar katalog yang sama. Peringkat dimulai dari 1 sesuai posisi hasil MangaDex di daftar populer, sebelum penyaringan lokal. Judul yang hanya berasal dari daftar terbaru memiliki peringkat `null`. Setiap genre membawa ID dan nama tampilan. Folio mencocokkan ID genre sehingga penerjemahan nama tetap mengacu pada genre yang sama. [Kandidat dan pemetaan metadata](../src/lib/mangadex/catalogue.ts) · [Kueri katalog](../src/lib/mangadex/query.ts) · [Tipe data](../src/lib/mangadex/types.ts)

Server memakai kembali cache katalog, termasuk hasil halaman pertama populer yang dipakai sorotan. TTL daftar bisa diatur lewat `MANGADEX_LIST_TTL` dan nilai bawaannya **600 detik**. Jika sebagian kueri gagal, endpoint masih mengembalikan kandidat dari kueri yang berhasil. Jika ketiganya gagal, endpoint mengembalikan HTTP **502**. Permintaan yang membawa parameter kueri mendapat HTTP **400**. [Route handler](../src/app/api/catalogue/[...path]/route.ts) · [Konfigurasi MangaDex](../src/lib/mangadex/config.ts) · [Cache dan pembatas laju](../src/lib/mangadex/transport.ts)

### Kode pengambilan kandidat

`getRecommendationCandidates()` memanggil ketiga daftar secara paralel. `Promise.allSettled()` menyimpan hasil berhasil sekaligus kegagalan setiap daftar. Respons gabungan baru disusun sesudah ketiganya selesai.

```ts
const searches = [
  parseSearch({ sort: "popular" }),
  parseSearch({ sort: "popular", page: "2" }),
  parseSearch({ sort: "newest" }),
];
const lists = await Promise.allSettled(
  searches.map((search) => titleRecords(search)),
);
if (lists.every((list) => list.status === "rejected"))
  throw new UpstreamError(502);
```

Hasil diproses sesuai urutan `searches`. `Map` menyimpan kemunculan pertama setiap ID sehingga kandidat populer mempertahankan `popularityRank` meskipun muncul lagi di daftar `newest`.

```ts
if (candidates.has(record.id) || !allowed(record)) return;
const card = toCard(record);
if (!card.title || !card.cover) return;
candidates.set(record.id, {
  ...card,
  tags: recommendationGenres(record),
  popularityRank:
    search.sort === "popular"
      ? (search.page - 1) * PAGE_SIZE + position + 1
      : null,
});
```

`recommendationGenres()` mengambil hingga 100 label dari grup `genre` MangaDex, dengan nama yang terisi dan panjang maksimal 120 karakter. `translated()` memilih nama dalam bahasa konfigurasi, lalu bahasa Inggris, lalu nilai terisi yang tersedia. [Pemetaan genre](../src/lib/mangadex/catalogue.ts)

### Bentuk data

Tipe berikut menunjukkan kontrak kartu antara server, Library, dan fungsi pemeringkatan.

```ts
export type RecommendationTag = {
  id: string;
  name: string;
  group: "genre" | "theme";
};

export type TitleCard = {
  id: string;
  title: string;
  cover: string | null;
  coverLarge: string | null;
  status: "ongoing" | "completed" | "hiatus" | "cancelled";
  year: number | null;
  recommendationTags?: RecommendationTag[];
};

export type RecommendationCandidate = TitleCard & {
  tags: RecommendationTag[];
  synopsisFeatures?: SynopsisFeatures;
  popularityRank: number | null;
};
```

Respons endpoint berbentuk `{ candidates: RecommendationCandidate[], model?: RecommendationModel }`. Model memuat versi indeks, bahasa, versi tokenisasi, IDF genre pada `tagIdf`, dan IDF kata pada `synopsisIdf`. Kandidat publik membawa genre pada `tags`. Salinan kartu dalam bookmark atau riwayat menyimpan genre pada `recommendationTags`. Tipe `RecommendationTag` menerima grup `theme` agar backup Library versi 1 lama dapat diimpor. Hasil pemeringkatan browser berbentuk `{ manga, reason }[]`, dengan `reason.kind` bernilai `match`, `daily`, atau `explore`. Skor dipakai selama seleksi dan hasil akhirnya menyertakan kartu serta alasan. [Definisi tipe](../src/lib/mangadex/types.ts) · [Bentuk hasil rekomendasi](../src/lib/recommendations.ts)

### Perilaku endpoint dan cache

| Kondisi                                                     | Hasil                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Sedikitnya satu daftar berhasil                             | HTTP `200`, berisi gabungan kandidat yang lolos filter. Hasil dapat berupa array kosong. |
| Semua daftar gagal                                          | HTTP `502` dengan JSON `{ "error": 502 }`.                                               |
| Ada parameter kueri, termasuk `history`, `page`, atau `day` | HTTP `400`. Endpoint ini memakai kueri publik yang ditentukan server.                    |
| Permintaan `HEAD`                                           | HTTP `405`, dengan header `Allow: GET`.                                                  |

Header respons route memakai `Cache-Control: no-store`. Penghematan permintaan MangaDex berasal dari `cached()` di proses server. Kunci cache adalah path kueri katalog, sehingga halaman populer yang diminta beranda dan endpoint rekomendasi berbagi hasil. Permintaan serentak dengan kunci yang sama berbagi promise melalui `pending`. Cache transport membatasi jumlah entri hingga 1.200 dan menghapus entri terlama saat perlu ruang. Setiap proses server memiliki cache dan antreannya sendiri. [Transport katalog](../src/lib/mangadex/transport.ts)

## 2. Profil minat pembaca

Folio memakai dua sinyal dari Library di browser:

| Sinyal       | Judul yang dipertimbangkan                                                                                                                   |                  Bobot per judul |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------: |
| Bookmark     | Maksimal 10 entri pertama dalam urutan Library. Bookmark baru masuk di depan.                                                                |                                3 |
| Riwayat baca | Maksimal 10 judul berbeda, diurutkan dari progres yang terakhir diperbarui. Entri dihitung jika indeks halaman tersimpan lebih besar dari 0. | 1 per ID bab berbeda, maksimal 3 |

Indeks halaman dimulai dari 0. Membuka bab dan berhenti di halaman pertama belum menambah bobot baca. Satu seri yang sudah dibaca delapan bab tetap memberi maksimal tiga poin dari riwayat. Jika seri itu juga disimpan, bobotnya bisa mencapai enam poin.

Untuk setiap judul sumber, Folio mengambil daftar genre pertama yang tersedia dari bookmark, progres baca terbaru yang memenuhi syarat, atau kandidat publik dengan ID yang sama. Folio mengambil fitur sinopsis dari kandidat dengan ID yang sama jika tersedia, kemudian mencoba ringkasan Library. Satu judul dapat menyumbang sinyal dari genre, sinopsis, atau keduanya. [Pembentukan profil](../src/lib/recommendations.ts) · [Penyimpanan Library](../src/lib/local.ts)

`profileTitles()` mengurutkan seluruh riwayat menurut `updated` dari terbaru. Setelah melewati entri `page === 0`, fungsi memilih hingga 10 ID manga berbeda. Untuk manga yang sudah terpilih, bab lain pada riwayat yang lebih lama tetap masuk ke `Set` babnya. ID bab yang sama dihitung satu kali. Gabungan 10 bookmark dan 10 manga dari riwayat dapat membentuk hingga 20 judul sumber sebelum judul tanpa fitur rekomendasi dilewati.

Indeks `page` menggunakan posisi tersimpan terakhir. Setelah pengguna kembali ke halaman pertama dan progres tersimpan menjadi `0`, entri bab tersebut dilewati saat profil dihitung ulang. Bab satu halaman juga menyimpan indeks `0`. Dalam mode dua halaman, reader dapat menyimpan indeks halaman terakhir ketika pasangan terakhir sedang tampil. Semua kondisi ini mengikuti angka progres yang disimpan reader. [Pencatatan progres](../src/components/reader.tsx)

## 3. Cara skor dihitung

### Membuat indeks

`pnpm recommendations:index` mengambil hingga 480 entri dari 10 halaman populer, 5 halaman judul baru, dan 5 halaman terbaru diperbarui. Skrip menerapkan filter katalog Folio, menggabungkan ID yang berulang, dan menyimpan statistik di `data/recommendation-index.json`. Snapshot bawaan berbahasa Inggris dibuat dari **462 judul unik** dengan **444 sinopsis yang bisa digunakan**. Indeks berisi 25 genre dan 2.318 term sinopsis.

Jalankan perintah dengan konfigurasi katalog deployment untuk memperbarui indeks. Skrip memvalidasi hasil sebelum mengganti file secara atomik. Server memeriksa kecocokan bahasa, rating, dan blocklist serta menyimpan hasil pembacaan selama satu menit. [Skrip indeks](../scripts/build-recommendation-index.ts) · [Validasi snapshot](../src/lib/recommendation-index.ts)

### Pembobotan fitur dan cosine similarity

- **Genre** memakai nilai IDF langsung untuk setiap ID genre unik yang dimiliki manga. Genre yang belum terwakili dalam sampel memperoleh bobot 1.
- **Sinopsis** memakai frekuensi kata dalam bahasa indeks. Tokenisasi menormalkan Unicode dan huruf, mengabaikan tautan, dan memakai daftar kata umum untuk bahasa Inggris serta Indonesia. Maksimal 64 term disimpan per judul. Kosakata indeks memuat hingga 3.000 term yang muncul pada sedikitnya dua judul.
- **IDF** dihitung per kelompok fitur dengan `1 + ln((N + 1) / (df + 1))`. Nilai `df` menghitung judul unik yang mengandung fitur. Pada sinopsis, `N` mencakup judul dengan teks yang menghasilkan term. Bobot setiap kata dalam vektor sinopsis dihitung dari frekuensi kata dikalikan IDF. [Tokenisasi](../src/lib/synopsis-features.ts) · [Perhitungan IDF](../src/lib/recommendation-tfidf.ts)

Browser menormalisasi setiap vektor judul sumber dengan jumlah bobot fiturnya, mengalikan hasilnya dengan bobot interaksi, lalu menjumlahkan hasil untuk membentuk profil. Folio menghitung cosine similarity antara vektor profil dan vektor kandidat pada masing-masing kelompok.

```text
skor = 0,60 × cosine(genre) + 0,40 × cosine(sinopsis)
```

Jika satu kelompok tidak memiliki vektor yang dapat dibandingkan, skor berasal sepenuhnya dari kelompok lain. Vektor yang valid dengan kemiripan nol tetap masuk perhitungan gabungan. Kandidat bernilai nol dapat mengisi pilihan harian atau eksplorasi. Untuk skor seri, Folio mendahulukan popularitas dan ID. [Pemeringkatan berdasarkan konten](../src/lib/recommendation-tfidf.ts) · [Seleksi kartu](../src/lib/recommendations.ts)

Alasan kartu mengikuti kelompok fitur yang memberikan kontribusi skor terbesar. Folio menampilkan hingga dua genre yang paling berbobot dari judul sumber atau label **Synopsis similar to …** untuk kecocokan berdasarkan sinopsis.

### Pencocokan genre ketika indeks tidak tersedia

Peringkat cadangan menghitung jumlah genre bersama dengan setiap judul sumber. Kontribusinya adalah jumlah genre yang cocok dikalikan bobot interaksi per genre unik sumber. Folio membagi jumlah kontribusi dengan akar jumlah genre kandidat. Jika profil belum memiliki sinyal, Folio mengisi rak dari pilihan harian. [Peringkat cadangan](../src/lib/recommendations.ts)

## 4. Pemilihan kartu dan pengulangan di beranda

Folio menghapus duplikat berdasarkan ID manga. Setelah itu, dua aturan menentukan judul yang layak muncul:

- **Dikecualikan sepenuhnya.** Semua manga yang sudah ada di bookmark atau riwayat, termasuk entri yang baru sampai halaman pertama, serta enam kartu yang tampil di **Popular manga**. Batas 10 judul untuk membentuk profil hanya berlaku pada perhitungan skor. Pengecualian tetap memakai seluruh Library yang tersedia.
- **Cadangan.** Manga yang sudah tampil di **Featured manga** atau **Latest updates**. Folio membandingkan dengan seluruh judul yang tersedia di rotasi sorotan dan daftar Latest updates beranda, termasuk kartu tambahan yang hanya terlihat di layar lebar.

Folio memilih hingga **delapan kandidat berskor positif di desktop** dan **empat di layar kecil**. Jika kandidat unik yang layak kurang dari kapasitas rak, jumlah slot cadangan dibatasi sesuai kekurangannya. Judul cadangan yang skornya positif boleh mengisi kuota personal yang tersisa. Jika kecocokan personal kurang dari kuota, Folio mengisi slot yang kosong dengan pilihan harian.

Saat mengisi slot tersebut, Folio mencari judul yang menambahkan setidaknya satu genre yang belum terwakili. Jika genre baru tidak tersedia di kelompok yang sedang dipilih, Folio mengambil kandidat pertama menurut urutan harian. Jika ada kecocokan personal, Folio menyediakan hingga **empat slot eksplorasi di desktop** dan **dua di layar kecil** setelah kuota personal dan pilihan harian penggantinya. Judul yang belum muncul di bagian lain tetap didahulukan dalam pengisian slot ini. Rak bisa menampilkan kurang dari 12 kartu jika kandidat layak terbatas. Jika tidak ada kandidat layak, rak disembunyikan. [Aturan pemilihan](../src/lib/recommendations.ts) · [Judul dari bagian lain](<../src/app/(site)/page.tsx>)

### Kuota sesuai ukuran layar

```ts
export const recommendationLayouts = {
  compact: { matchSlots: 4, exploreSlots: 2 },
  desktop: { matchSlots: 8, exploreSlots: 4 },
} as const;
```

| Lebar viewport dalam piksel CSS | Layout    | Kuota personal dan pengganti harian | Kuota eksplorasi saat ada kecocokan | Maksimum kartu |
| ------------------------------- | --------- | ----------------------------------: | ----------------------------------: | -------------: |
| Lebih dari 1.000                | `desktop` |                                   8 |                                   4 |             12 |
| Hingga 1.000                    | `compact` |                                   4 |                                   2 |              6 |

Komponen memakai `matchMedia("(width > 1000px)")` dan `useSyncExternalStore()` untuk mengikuti perubahan lebar. Algoritma menghitung ulang hasil dengan kuota layout yang aktif. CSS mengatur enam kolom pada desktop, lima kolom pada lebar hingga 1.000, tiga kolom hingga 800, dan dua kolom hingga 580. CSS juga membatasi placeholder dan kartu rak hingga enam pada layar kecil. [Pemilihan layout](../src/components/recommended.tsx) · [Grid responsif](../src/app/globals.css)

### Prioritas kandidat cadangan

`elsewhereIds` meliputi seluruh judul dalam daftar sorotan yang berhasil dibentuk, maksimal 15, dan daftar Latest updates yang diminta sebanyak 18. Kandidat hanya dapat dipilih jika ID-nya juga terdapat dalam respons kandidat publik. Jumlah kandidat cadangan untuk kecocokan personal dihitung lewat aturan berikut.

```text
limit = matchSlots + exploreSlots
freshCount = jumlah kandidat layak di luar elsewhereIds
fallbackSlots = max(0, limit - freshCount)
```

`ranked` berisi kandidat yang memiliki alasan `match`, diurutkan menurut skor, popularitas, lalu ID. `distinctMatches` mengambil yang berada di luar `elsewhereIds` sampai kuota personal. Kandidat dari `elsewhereIds` hanya menambah kecocokan sebanyak kekurangan kapasitas dan sisa kuota personal.

```ts
const distinctMatches = ranked
  .filter(({ repeated }) => !repeated)
  .slice(0, matchSlots);
const matches = [
  ...distinctMatches,
  ...ranked
    .filter(({ repeated }) => repeated)
    .slice(0, Math.min(fallbackSlots, matchSlots - distinctMatches.length)),
];
```

Contohnya, layout desktop dengan 10 kandidat di luar bagian lain membutuhkan dua kandidat cadangan untuk mencapai 12 kartu. Layout compact dengan kumpulan yang sama dapat mengisi enam slot dari kandidat di luar bagian lain. Pengecualian Library dan Popular tetap berlaku pada kedua layout.

### Pengisian variasi genre

Sesudah kecocokan personal dipilih, kandidat yang tersisa diurutkan menurut hash harian. Untuk setiap slot, algoritma menjalankan urutan berikut.

1. Cari kandidat pertama yang berada di luar `elsewhereIds`. Jika kelompok itu habis, gunakan kandidat cadangan.
2. Dalam kelompok tersebut, cari kandidat pertama yang menambah minimal satu genre baru terhadap genre kartu yang sudah dipilih.
3. Jika penambahan genre tersedia, pilih kandidat itu. Jika kelompoknya sudah tidak menawarkan genre baru, pilih kandidat pertama dari kelompok tersebut.
4. Tambahkan genre kandidat ke kumpulan genre terwakili, lalu lanjutkan sampai kapasitas tercapai atau kandidat habis.

Slot harian dan eksplorasi memakai semua kandidat yang masih tersedia, termasuk yang skornya positif. Folio dapat mendahulukan kandidat dengan hash harian lebih besar untuk menambah genre baru.

## 5. Pilihan harian dan label kartu

Untuk pembaca baru atau ketika profil belum menghasilkan cukup kecocokan, pilihan harian mengisi slot yang tersedia. Folio membuat urutan yang dapat diulang dari kombinasi **tanggal UTC + ID manga**. Dengan kandidat, profil, tanggal, layout, serta ID bagian beranda yang sama, hasilnya stabil pada pemuatan ulang. Hasil bisa berubah saat kandidat atau Library berubah, atau saat tanggal UTC berikutnya digunakan pada render berikutnya. Rak tidak memiliki timer khusus untuk berganti tepat saat tengah malam.

| Label                      | Kapan muncul                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Similar to …**           | Kartu dipilih sebagai salah satu kecocokan personal. Judul sumber dan genre yang sama menjelaskan alasannya. |
| **Synopsis similar to …**  | Sinopsis memberikan kontribusi terbesar pada kecocokan personal.                                             |
| **Matches your interests** | Kecocokan genre bersifat personal dan nama judul sumber kosong.                                              |
| **Explore another genre**  | Ada setidaknya satu kecocokan personal dan kartu ini mengisi slot eksplorasi.                                |
| **Daily pick**             | Kartu mengisi slot personal yang kosong. Jika tidak ada kecocokan personal, seluruh kartu memakai label ini. |

Label eksplorasi mengikuti kuota personal. Penambahan genre baru bergantung pada daftar genre kandidat. [Urutan harian dan kuota](../src/lib/recommendations.ts) · [Penampilan rak](../src/components/recommended.tsx)

### Kode urutan harian

Komponen memasukkan `new Date().toISOString().slice(0, 10)` sebagai `day`. Fungsi berikut menghasilkan bilangan hash 32-bit dari ID kandidat dan tanggal tersebut. Kandidat tahap pengisian slot diurutkan dari nilai hash terkecil, lalu ID saat hash sama.

```ts
function dailyOrder(day: string, id: string) {
  let hash = 2166136261;
  for (const char of `${id}:${day}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  return (hash ^ (hash >>> 13)) >>> 0;
}
```

Pergantian tanggal UTC setara dengan pukul **07.00 WIB**. Komponen menggunakan tanggal terbaru pada render berikutnya. Stabilitas urutan juga bergantung pada layout, `popularIds`, dan `elsewhereIds` yang dipakai saat itu.

Label eksplorasi ditentukan oleh posisi kartu yang akan ditambahkan, dengan `result.length` dihitung sebelum `push()`.

```ts
const kind =
  matches.length > 0 && result.length >= matchSlots ? "explore" : "daily";
result.push({ manga: item.manga, reason: { kind } });
```

Contoh susunan pada desktop dengan kandidat cukup adalah delapan `match` dan empat `explore`. Jika hanya lima kecocokan personal yang tersedia, susunannya lima `match`, tiga `daily`, lalu empat `explore`. Ketika kecocokan personal kosong, seluruh 12 kartu berlabel `daily`. Pada compact, pola yang sama menggunakan kuota empat dan dua.

## 6. Privasi dan kompatibilitas

Browser menyimpan bookmark, progres, genre, dan ringkasan sinopsis di Library `folio.library.v1`. Permintaan rekomendasi mengambil kandidat dan model publik dari Folio. Browser menghitung profil, skor, serta alasan dari Library lokal. Permintaan detail dan sampul membawa ID publik yang diperlukan untuk menampilkan judul.

Ekspor menggunakan JSON Library **versi 1**, termasuk properti `synopses` opsional. Setiap entri `synopses` menyimpan bahasa, versi tokenisasi, dan frekuensi kata untuk satu ID manga. Library menyimpan ringkasan hingga 40 judul dengan prioritas pada bookmark serta bacaan terbaru. Riwayat tiap bab menyimpan referensi ID dan kartu manga. Pemeringkatan dapat memberi bobot ulang pada frekuensi yang tersimpan ketika indeks diperbarui. [Penyimpanan Library](../src/lib/local.ts)

Impor menerima backup versi 1 lama, termasuk entri yang menyimpan tema. Profil mengambil genre dan sinopsis dari metadata Library atau kandidat dengan ID yang sama. Untuk judul lain, Folio mencatat metadata yang tersedia saat pengguna menambahkan bookmark atau menyimpan progres. Reader juga bisa melengkapi metadata ketika posisi halaman masih sama. [Bookmark](../src/components/detail.tsx) · [Progres baca](../src/components/reader.tsx)

Ekspor dan impor mendukung file hingga **16 MiB**. Ekspor memakai JSON ringkas. Folio mempertahankan progres terbaru ketika menggabungkan Library. Jika browser hanya bisa menyimpan data inti, fitur sinopsis tersedia selama sesi. Impor melaporkan kondisi tersebut agar pembaca tahu bagian data yang tersedia secara persisten. [Antarmuka Library](../src/components/library.tsx)

## 7. Batas sistem

- **Cakupan kandidat terbatas.** Algoritma hanya memberi skor pada kumpulan kandidat publik saat ini. Manga yang relevan di luar kumpulan tersebut belum bisa dipilih. Genre yang jarang muncul dapat menghasilkan lebih sedikit kecocokan personal.
- **Fitur tersedia sesuai metadata.** Cakupan genre mengikuti kelengkapan data MangaDex. Kemiripan sinopsis mengikuti kata dalam bahasa indeks. Judul tanpa vektor sinopsis bisa memakai skor genre.
- **Progres adalah sinyal sederhana.** Pindah melewati halaman pertama dianggap sinyal minat. Durasi baca dan persentase bab selesai tidak ikut dihitung. Versi terjemahan berbeda yang memiliki ID bab berbeda dapat menyumbang poin terpisah, hingga batas bobot per judul.
- **Kegagalan rekomendasi berdampak pada rak itu saja.** Rak menampilkan placeholder saat memuat. Jika endpoint gagal atau hasil seleksi kosong, rak disembunyikan dan bagian beranda lain tetap dapat tampil.

`RecommendedShelf()` menunggu data populer dan terbaru sebelum komponen rekomendasi dipasang. Setelah itu, pemuatan kandidat berjalan di browser. `catalogue === null` menampilkan `GridSkeleton`, sedangkan array kosong atau hasil tanpa kandidat layak menyembunyikan rak. Kegagalan HTTP, parsing respons, atau jaringan ditangani dengan array kosong. Saat komponen dilepas, `AbortController` membatalkan permintaan. Komponen memuat kandidat lagi saat dipasang kembali.

Folio melengkapi genre dari kandidat saat membentuk profil Library lama di memori. Penyimpanan metadata baru mengikuti jalur bookmark dan progres. Saat daftar genre bookmark terisi, profil mendahulukannya sesuai urutan pemilihan metadata pada bagian profil.

Bobot baca bergantung pada entri yang masih tersimpan dalam batas Library. Menghapus riwayat atau bookmark dapat mengubah profil dan daftar pengecualian. Popularitas memecahkan seri pada kecocokan personal. Bobot minat utamanya berasal dari bookmark dan bab yang memenuhi syarat.

## 8. Verifikasi dan evaluasi

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
FOLIO_TEST_CHROME=1 pnpm test:e2e
```

Tes memeriksa frekuensi dokumen, indeks yang gagal diganti, pemeringkatan genre dan sinopsis, kandidat tanpa sinopsis, serta permintaan rekomendasi tanpa parameter profil. Tes regresi memeriksa kandidat dan profil Library lama yang masih berisi tema. Tes Chrome juga memulihkan 500 entri progres dari backup lama berukuran lebih dari 2 MB.

### Precision@8

Fixture berlabel memakai satu profil dan 18 kandidat yang sama untuk tiga metode. Precision@8 menghitung kandidat personal relevan pada posisi 1–8 dibagi delapan.

| Metode                          | Judul relevan | Precision@8 |
| ------------------------------- | ------------: | ----------: |
| Pencocokan genre tanpa indeks   |      4 dari 8 |        0,50 |
| IDF genre                       |      4 dari 8 |        0,50 |
| Gabungan dengan TF-IDF sinopsis |      6 dari 8 |        0,75 |

Dalam fixture tersebut, sinopsis membantu dua judul dengan genre berbeda masuk ke hasil personal. Pengujian gabungan memakai bobot 60% genre dan 40% sinopsis. Hasil ini mengukur fixture terkontrol. [Ulangi pengujian](../tests/recommendations.test.ts)

### Pengukuran browser

Pengukuran pada **27 November 2026** memakai build produksi lokal dengan indeks yang masih mencakup genre dan tema. Di Google Chrome dengan viewport **390 × 844**, respons berisi 72 kandidat, termasuk 65 kandidat dengan fitur sinopsis. Ukurannya **167.731 byte** setelah dekompresi, dengan **67.874 byte** untuk bentuk respons kandidat saja. Ukuran badan respons yang ditransfer adalah **31.197 byte** dan permintaannya selesai dalam **385 ms**. Lima pembaruan profil dari Library hingga alasan personal muncul membutuhkan **1,8–8,5 ms** dengan median **2,2 ms**.

| Tes                                                                             | Perilaku utama                                                                               |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [recommendation-tfidf.test.ts](../tests/recommendation-tfidf.test.ts)           | Tokenisasi, pembobotan fitur langka, dan deduplikasi dokumen.                                |
| [recommendation-index.test.ts](../tests/recommendation-index.test.ts)           | Snapshot valid, kompatibilitas konfigurasi, dan pemulihan saat pembaruan gagal.              |
| [recommendations.test.ts](../tests/recommendations.test.ts)                     | Skor gabungan, fallback, kuota rak, pengecualian, dan Precision@8 pada fixture.              |
| [recommendation-candidates.test.ts](../tests/recommendation-candidates.test.ts) | Fitur sinopsis dari daftar katalog, filter, lalu lintas API, dan penolakan parameter profil. |
| [recommendation-library.test.ts](../tests/recommendation-library.test.ts)       | Metadata per manga, Library versi 1, impor invalid, dan batas penyimpanan.                   |
| [recommended.spec.ts](../tests/recommended.spec.ts)                             | Pemeringkatan browser, alasan berdasarkan sinopsis, pilihan harian, dan kuota responsif.     |
| [live-reader.spec.ts](../tests/live-reader.spec.ts)                             | Penyimpanan sinopsis dari bookmark dan reader dengan MangaDex langsung.                      |
| [library-backup.spec.ts](../tests/library-backup.spec.ts)                       | Pemulihan backup lama dan impor ulang di sesi browser baru.                                  |

## 9. Peta kode terkait

| Modul                                                  | Tanggung jawab                                                        |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| [Indeks](../src/lib/recommendation-index.ts)           | Validasi kebijakan katalog, cache pembacaan, dan publikasi atomik.    |
| [Katalog MangaDex](../src/lib/mangadex/catalogue.ts)   | Sampel IDF, kandidat publik, genre, dan fitur sinopsis.               |
| [Tokenisasi](../src/lib/synopsis-features.ts)          | Normalisasi teks, batas term, dan validasi ringkasan.                 |
| [Pembobotan fitur](../src/lib/recommendation-tfidf.ts) | Statistik IDF, vektor profil, cosine similarity, dan alasan personal. |
| [Pemilihan kartu](../src/lib/recommendations.ts)       | Sumber profil, skor cadangan, pengecualian, dan kuota rak.            |
| [Library lokal](../src/lib/local.ts)                   | Penyimpanan profil, penggabungan impor, dan batas metadata.           |
| [Rak Recommended](../src/components/recommended.tsx)   | Memuat kandidat, menghitung ulang peringkat, dan menampilkan alasan.  |

## 10. Parameter yang mengendalikan perilaku

| Parameter                   | Nilai bawaan atau saat ini                             | Lokasi dan pengaruh                                                                                                 |
| --------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `MANGADEX_DEFAULT_LANGUAGE` | `en`                                                   | `config.ts`. Membatasi kandidat ke judul dengan terjemahan bahasa tersebut dan menentukan preferensi nama metadata. |
| `MANGADEX_CONTENT_RATINGS`  | `safe,suggestive`                                      | `config.ts` dan `query.ts`. Allowlist rating pada kueri dan filter hasil lokal.                                     |
| `MANGADEX_BLOCKLIST`        | Kosong                                                 | `config.ts` dan `allowed()`. Mengeluarkan ID manga yang dikonfigurasi.                                              |
| `MANGADEX_LIST_TTL`         | 600 detik                                              | `config.ts` dan `titleRecords()`. Lama cache masing-masing kueri daftar.                                            |
| `PAGE_SIZE`                 | 24                                                     | `query.ts`. Ukuran tiap daftar kandidat dan dasar perhitungan `popularityRank`.                                     |
| Daftar sumber kandidat      | Popular halaman 1, popular halaman 2, newest halaman 1 | `getRecommendationCandidates()`. Menentukan cakupan kandidat publik.                                                |
| Batas judul profil          | 10 bookmark dan 10 manga dari riwayat                  | `profileTitles()`. Membatasi judul sumber skor.                                                                     |
| Bobot skor gabungan         | 60% genre dan 40% sinopsis                             | `createContentScorer()`. Menentukan kontribusi tiap kelompok pada skor gabungan.                                    |
| Bobot sinyal                | Bookmark 3, bab berbeda maksimal 3                     | `profileTitles()`. Menentukan kontribusi setiap sumber.                                                             |
| Kuota rak                   | Compact 4 + 2, desktop 8 + 4                           | `recommendationLayouts`. Menentukan kapasitas personal dan eksplorasi.                                              |
| Batas desktop               | Lebar lebih dari 1.000 piksel CSS                      | `recommended.tsx` dan media query CSS. Menentukan layout yang aktif.                                                |
| Tanggal pilihan harian      | Tanggal UTC saat render                                | `Recommended()`. Menentukan masukan `dailyOrder()`.                                                                 |

Variabel lingkungan dibaca oleh konfigurasi server. Batas jumlah sumber profil, bobot, daftar kueri kandidat, dan kuota tampilan ditetapkan dalam kode pada lokasi yang tercantum. [Contoh konfigurasi](../.env.example) · [Konfigurasi runtime](../src/lib/mangadex/config.ts)
