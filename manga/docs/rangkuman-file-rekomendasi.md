# Rangkuman file sistem rekomendasi Folio

Cuplikan di sini mendokumentasikan versi awal pencocokan tag. Panduan terbaru mencakup IDF untuk genre, TF-IDF untuk sinopsis, bobot gabungan, dan perintah pembaruan indeks. [Sistem rekomendasi Folio](sistem-rekomendasi.md#3-cara-skor-dihitung)

| File                                                                                                                 | Fungsi dalam sistem rekomendasi                                                                                           |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [src/lib/recommendations.ts](/home/yuuka/Documents/manga/src/lib/recommendations.ts)                                 | Membentuk profil minat, menghitung skor, dan memilih kartu personal, harian, serta eksplorasi.                            |
| [src/lib/mangadex/catalogue.ts](/home/yuuka/Documents/manga/src/lib/mangadex/catalogue.ts)                           | Mengambil kandidat MangaDex, menyaring dan menggabungkan daftar, serta memetakan tag genre dan tema.                      |
| [src/lib/mangadex/types.ts](/home/yuuka/Documents/manga/src/lib/mangadex/types.ts)                                   | Mendefinisikan struktur tag, kartu manga, dan kandidat rekomendasi.                                                       |
| [src/components/recommended.tsx](/home/yuuka/Documents/manga/src/components/recommended.tsx)                         | Memuat kandidat publik, menghitung ulang rekomendasi saat Library atau ukuran layar berubah, dan menampilkan rak.         |
| [src/lib/local.ts](/home/yuuka/Documents/manga/src/lib/local.ts)                                                     | Menyimpan bookmark, progres, serta tag di Library lokal dan memberi tahu komponen saat datanya berubah.                   |
| [src/app/api/catalogue/[...path]/route.ts](/home/yuuka/Documents/manga/src/app/api/catalogue/%5B...path%5D/route.ts) | Menyediakan endpoint `GET /api/catalogue/recommendations` untuk kandidat publik.                                          |
| [src/app/(site)/page.tsx](/home/yuuka/Documents/manga/src/app/%28site%29/page.tsx)                                   | Menempatkan rak di beranda dan mengirim ID judul dari Popular, Featured, serta Latest updates untuk mengatur pengulangan. |
| [src/app/(site)/manga/[id]/page.tsx](/home/yuuka/Documents/manga/src/app/%28site%29/manga/%5Bid%5D/page.tsx)         | Meneruskan tag detail manga ke komponen bookmark.                                                                         |
| [src/components/detail.tsx](/home/yuuka/Documents/manga/src/components/detail.tsx)                                   | Menyimpan atau menghapus bookmark beserta metadata tag sebagai sumber minat.                                              |
| [src/app/read/[chapterId]/page.tsx](/home/yuuka/Documents/manga/src/app/read/%5BchapterId%5D/page.tsx)               | Meneruskan metadata tag manga ke reader.                                                                                  |
| [src/components/reader.tsx](/home/yuuka/Documents/manga/src/components/reader.tsx)                                   | Mencatat progres baca beserta tag manga sebagai masukan profil minat.                                                     |
| [src/components/catalogue.tsx](/home/yuuka/Documents/manga/src/components/catalogue.tsx)                             | Menampilkan kartu manga dan alasan rekomendasinya melalui `CoverGrid`.                                                    |
| [src/components/library.tsx](/home/yuuka/Documents/manga/src/components/library.tsx)                                 | Menyediakan impor, ekspor, dan penghapusan data Library yang memengaruhi profil serta pengecualian rekomendasi.           |

## Cuplikan kode

Cuplikan berikut diambil dari bagian yang relevan pada setiap file. Variabel dan konteks fungsi selengkapnya dapat dilihat melalui tautan sumber.

### 1. Pencocokan tag dan pemeringkatan

[src/lib/recommendations.ts](/home/yuuka/Documents/manga/src/lib/recommendations.ts:131)

```ts
const overlap = source.tags.filter(({ id }) => tagIds.has(id.toLowerCase()));
const contribution = overlap.length * source.weightPerTag;
sum += contribution;
```

[src/lib/recommendations.ts](/home/yuuka/Documents/manga/src/lib/recommendations.ts:168)

```ts
const ranked = eligible
  .filter((item) => item.reason)
  .sort(
    (a, b) =>
      b.score - a.score ||
      (a.manga.popularityRank ?? Infinity) -
        (b.manga.popularityRank ?? Infinity) ||
      a.manga.id.localeCompare(b.manga.id),
  );
```

### 2. Sumber kandidat publik

[src/lib/mangadex/catalogue.ts](/home/yuuka/Documents/manga/src/lib/mangadex/catalogue.ts:184)

```ts
const searches = [
  parseSearch({ sort: "popular" }),
  parseSearch({ sort: "popular", page: "2" }),
  parseSearch({ sort: "newest" }),
];
// Hasil daftar yang berhasil tetap tersedia ketika sebagian permintaan gagal.
const lists = await Promise.allSettled(
  searches.map((search) => titleRecords(search)),
);
if (lists.every((list) => list.status === "rejected"))
  throw new UpstreamError(502);
```

### 3. Struktur tag rekomendasi

[src/lib/mangadex/types.ts](/home/yuuka/Documents/manga/src/lib/mangadex/types.ts:1)

```ts
export type RecommendationTag = {
  id: string;
  name: string;
  // Kategori dari MangaDex ini sama-sama menjadi fitur kemiripan rekomendasi.
  group: "genre" | "theme";
};
```

### 4. Perhitungan rekomendasi di browser

[src/components/recommended.tsx](/home/yuuka/Documents/manga/src/components/recommended.tsx:67)

```tsx
const picks = useMemo(
  () =>
    recommend({
      candidates: candidates ?? empty,
      bookmarks,
      history,
      popularIds,
      elsewhereIds,
      day,
      layout: isDesktop ? "desktop" : "compact",
    }),
  [bookmarks, candidates, day, elsewhereIds, history, isDesktop, popularIds],
);
```

### 5. Bookmark sebagai sumber minat

[src/lib/local.ts](/home/yuuka/Documents/manga/src/lib/local.ts:191)

```ts
export function toggleBookmark(manga: TitleCard) {
  const current = readLibrary();
  const existing = current.bookmarks.some(({ id }) => id === manga.id);
  save({
    ...current,
    bookmarks: existing
      ? current.bookmarks.filter(({ id }) => id !== manga.id)
      : [manga, ...current.bookmarks].slice(0, 500),
  });
}
```

### 6. Endpoint rekomendasi

[src/app/api/catalogue/[...path]/route.ts](/home/yuuka/Documents/manga/src/app/api/catalogue/%5B...path%5D/route.ts:55)

```ts
if (query.size) throw new UpstreamError(400);
// Endpoint ini membagikan kandidat publik. Profil minat dihitung dari Library di browser.
if (resource === "recommendations" && path.length === 1)
  return getRecommendationCandidates();
```

### 7. Integrasi dengan bagian beranda lain

[src/app/(site)/page.tsx](/home/yuuka/Documents/manga/src/app/%28site%29/page.tsx:186)

```tsx
const [popular, recent] = await Promise.all([featured, latest]);
return (
  <Recommended
    popularIds={popular?.items.slice(0, popularCount).map(({ id }) => id) ?? []}
    elsewhereIds={[
      ...(popular?.featured.map(({ id }) => id) ?? []),
      ...(recent?.items.map(({ id }) => id) ?? []),
    ]}
  />
);
```

### 8. Metadata dari halaman detail

[src/app/(site)/manga/[id]/page.tsx](/home/yuuka/Documents/manga/src/app/%28site%29/manga/%5Bid%5D/page.tsx:59)

```tsx
<TitleActions
  manga={{
    id: title.id,
    title: title.title,
    cover: title.cover,
    coverLarge: title.coverLarge,
    year: title.year,
    status: title.status,
    // Bookmark menyimpan tag ini untuk membentuk profil minat pembaca.
    recommendationTags: title.recommendationTags,
  }}
  start={first}
  officialEdition={title.officialEdition}
/>
```

### 9. Tombol bookmark

[src/components/detail.tsx](/home/yuuka/Documents/manga/src/components/detail.tsx:73)

```tsx
<button
  type="button"
  className="button"
  aria-pressed={bookmark}
  onClick={() => toggleBookmark(manga)}
>
  <Bookmark size={17} fill={bookmark ? "currentColor" : "none"} aria-hidden />
  {bookmark ? t.detail.bookmarked : t.detail.bookmark}
</button>
```

### 10. Metadata dari halaman reader

[src/app/read/[chapterId]/page.tsx](/home/yuuka/Documents/manga/src/app/read/%5BchapterId%5D/page.tsx:104)

```tsx
<Reader
  key={chapter.id}
  title={{
    id,
    title: name,
    cover,
    coverLarge,
    year,
    status,
    recommendationTags,
  }}
  chapter={chapter}
  pages={pages}
  previous={previous}
  next={next}
/>
```

### 11. Progres baca sebagai sumber minat

[src/components/reader.tsx](/home/yuuka/Documents/manga/src/components/reader.tsx:275)

```ts
updateReading({
  manga: title,
  chapterId: chapter.id,
  chapterLabel: label,
  page: furthest,
  total,
});
```

### 12. Alasan rekomendasi pada kartu

[src/components/catalogue.tsx](/home/yuuka/Documents/manga/src/components/catalogue.tsx:86)

```tsx
{
  reasons?.has(manga.id) && (
    <span className="card-meta recommendation-reason">
      {reasons.get(manga.id)}
    </span>
  );
}
```

### 13. Impor Library

[src/components/library.tsx](/home/yuuka/Documents/manga/src/components/library.tsx:145)

```tsx
if (file.size <= 2_000_000 && importLibrary(await file.text())) {
  setTheme(readLibrary().theme);
  setNotice(t.shelf.imported);
} else setNotice(t.shelf.invalid);
```
