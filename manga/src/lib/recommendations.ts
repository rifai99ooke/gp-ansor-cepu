import type { Reading } from "./local";
import type {
  RecommendationCandidate,
  RecommendationGenre,
  RecommendationModel,
  RecommendationTag,
  TitleCard,
} from "./mangadex/types";
import {
  createContentScorer,
  type MatchReason,
  type ProfileTitle,
} from "./recommendation-tfidf";
import type { SynopsisFeatures } from "./synopsis-features";

type Reason = MatchReason | { kind: "daily" | "explore" };

type Recommendation = { manga: RecommendationCandidate; reason: Reason };
// Kuota ini dipakai untuk menghitung ulang susunan kartu sesuai ukuran layar.
export const recommendationLayouts = {
  compact: { matchSlots: 4, exploreSlots: 2 },
  desktop: { matchSlots: 8, exploreSlots: 4 },
} as const;

function uniqueGenres(tags: RecommendationTag[] = []) {
  const genres = tags.filter(
    (tag): tag is RecommendationGenre => tag.group === "genre",
  );
  return [
    ...new Map(genres.map((genre) => [genre.id.toLowerCase(), genre])).values(),
  ];
}

function profileTitles(
  bookmarks: TitleCard[],
  history: Reading[],
  candidates: Map<string, RecommendationCandidate>,
  synopses: Record<string, SynopsisFeatures>,
) {
  // Ambil 10 manga terbaru yang progresnya melewati halaman pertama.
  // Bab lain dari manga yang sudah terpilih tetap menambah sinyal hingga batas bobotnya.
  const read = new Map<string, { manga: TitleCard; chapters: Set<string> }>();
  for (const entry of [...history].sort((a, b) => b.updated - a.updated)) {
    if (entry.page === 0) continue;
    const id = entry.manga.id.toLowerCase();
    const title = read.get(id);
    if (title) title.chapters.add(entry.chapterId.toLowerCase());
    else if (read.size < 10)
      read.set(id, {
        manga: entry.manga,
        chapters: new Set([entry.chapterId.toLowerCase()]),
      });
  }
  const saved = new Map(
    bookmarks.slice(0, 10).map((manga) => [manga.id.toLowerCase(), manga]),
  );
  const profile: ProfileTitle[] = [];
  for (const id of new Set([...saved.keys(), ...read.keys()])) {
    const bookmark = saved.get(id);
    const reading = read.get(id);
    const publicTitle = candidates.get(id);
    const genres =
      [
        bookmark?.recommendationTags,
        reading?.manga.recommendationTags,
        publicTitle?.tags,
      ]
        .map(uniqueGenres)
        .find((genres) => genres.length) ?? [];
    const synopsis = publicTitle?.synopsisFeatures ?? synopses[id];
    if (!genres.length && !synopsis) continue;
    // Bookmark memberi 3 poin dan bab berbeda memberi hingga 3 poin tambahan.
    const weight =
      (bookmark ? 3 : 0) + Math.min(reading?.chapters.size ?? 0, 3);
    profile.push({
      title:
        bookmark?.title || reading?.manga.title || publicTitle?.title || "",
      genres,
      synopsis,
      weight,
    });
  }
  return profile;
}

function scoreMatchingGenres(
  profile: ProfileTitle[],
  genres: RecommendationGenre[],
) {
  const genreIds = new Set(genres.map(({ id }) => id.toLowerCase()));
  let sum = 0;
  let highest = 0;
  let reason: MatchReason | undefined;
  for (const source of profile) {
    if (!source.genres.length) continue;
    const overlap = source.genres.filter(({ id }) =>
      genreIds.has(id.toLowerCase()),
    );
    const contribution =
      overlap.length * (source.weight / source.genres.length);
    sum += contribution;
    if (contribution > highest) {
      highest = contribution;
      reason = {
        kind: "match",
        source: source.title,
        tags: overlap
          .map(({ name }) => name)
          .sort()
          .slice(0, 2),
      };
    }
  }
  return { score: genres.length ? sum / Math.sqrt(genres.length) : 0, reason };
}

// ID dan tanggal UTC menghasilkan urutan harian yang stabil untuk masukan yang sama.
function dailyOrder(day: string, id: string) {
  let hash = 2166136261;
  for (const char of `${id}:${day}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  return (hash ^ (hash >>> 13)) >>> 0;
}

/** Menyusun rekomendasi dari kandidat publik dan minat yang dihitung di browser. */
export function recommend({
  candidates,
  bookmarks,
  history,
  synopses = {},
  model,
  popularIds,
  elsewhereIds = [],
  day,
  layout = "compact",
}: {
  candidates: RecommendationCandidate[];
  bookmarks: TitleCard[];
  history: Reading[];
  synopses?: Record<string, SynopsisFeatures>;
  model?: RecommendationModel;
  popularIds: string[];
  elsewhereIds?: string[];
  day: string;
  layout?: keyof typeof recommendationLayouts;
}): Recommendation[] {
  const { matchSlots, exploreSlots } = recommendationLayouts[layout];
  const limit = matchSlots + exploreSlots;
  const byId = new Map(
    candidates.map((manga) => [manga.id.toLowerCase(), manga]),
  );
  // Pengecualian memakai seluruh Library, termasuk entri pada halaman pertama
  // dan judul di luar 10 bookmark atau 10 manga pembentuk profil.
  const excluded = new Set([
    ...bookmarks.map(({ id }) => id.toLowerCase()),
    ...history.map(({ manga }) => manga.id.toLowerCase()),
    ...popularIds.map((id) => id.toLowerCase()),
  ]);
  const profile = profileTitles(bookmarks, history, byId, synopses);
  const scoreCandidate = model && createContentScorer(profile, model);
  const elsewhere = new Set(elsewhereIds.map((id) => id.toLowerCase()));
  const eligible = [...byId].flatMap(([id, manga]) => {
    if (excluded.has(id)) return [];
    const genres = uniqueGenres(manga.tags);
    const match = scoreCandidate
      ? scoreCandidate(manga, genres)
      : scoreMatchingGenres(profile, genres);
    return [
      {
        manga,
        ...match,
        repeated: elsewhere.has(id),
        genres: genres.map(({ id }) => id.toLowerCase()),
        daily: dailyOrder(day, id),
      },
    ];
  });

  // Judul sorotan dan Latest updates menjadi cadangan sesuai kekurangan kapasitas rak.
  const freshCount = eligible.filter(({ repeated }) => !repeated).length;
  const fallbackSlots = Math.max(0, limit - freshCount);
  // Skor menentukan urutan personal. Popularitas lalu ID memecahkan skor yang sama.
  const ranked = eligible
    .filter((item) => item.reason)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.manga.popularityRank ?? Infinity) -
          (b.manga.popularityRank ?? Infinity) ||
        a.manga.id.localeCompare(b.manga.id),
    );
  // Dahulukan kecocokan di luar bagian beranda lain sebelum memakai kandidat cadangan.
  const distinctMatches = ranked
    .filter(({ repeated }) => !repeated)
    .slice(0, matchSlots);
  const matches = [
    ...distinctMatches,
    ...ranked
      .filter(({ repeated }) => repeated)
      .slice(0, Math.min(fallbackSlots, matchSlots - distinctMatches.length)),
  ];
  const result: Recommendation[] = matches.map(({ manga, reason }) => ({
    manga,
    reason: reason!,
  }));
  const chosen = new Set(matches.map(({ manga }) => manga.id));
  const genres = new Set(matches.flatMap((item) => item.genres));
  const daily = eligible
    .filter(({ manga }) => !chosen.has(manga.id))
    .sort((a, b) => a.daily - b.daily || a.manga.id.localeCompare(b.manga.id));

  // Isi sisa slot menurut urutan harian sambil menambah genre yang belum terwakili.
  while (result.length < limit && daily.length) {
    const firstDistinct = daily.findIndex(({ repeated }) => !repeated);
    const first = firstDistinct < 0 ? 0 : firstDistinct;
    const diverse = daily.findIndex(
      (item) =>
        item.repeated === daily[first].repeated &&
        item.genres.some((genre) => !genres.has(genre)),
    );
    const [item] = daily.splice(diverse < 0 ? first : diverse, 1);
    for (const genre of item.genres) genres.add(genre);
    // Label eksplorasi mengikuti posisi setelah kuota personal jika ada kecocokan.
    // Kandidat berskor positif juga dapat mengisi slot harian atau eksplorasi ini.
    const kind =
      matches.length > 0 && result.length >= matchSlots ? "explore" : "daily";
    result.push({ manga: item.manga, reason: { kind } });
  }
  return result;
}
