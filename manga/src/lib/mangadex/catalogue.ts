import type { z } from "zod";
import type { CorpusTitle } from "../recommendation-tfidf";
import { synopsisFeatures } from "../synopsis-features";
import { config } from "./config";
import {
  API_LIMIT,
  DOUJINSHI_TAG,
  PAGE_SIZE,
  buildFeedQuery,
  buildListQuery,
  parseSearch,
  type Search,
} from "./query";
import {
  chapter,
  collection,
  item,
  language,
  manga,
  tag,
  uuid,
  type ChapterRecord,
  type MangaRecord,
} from "./schema";
import { cached, requestApi, UpstreamError } from "./transport";
import type {
  Chapter,
  FeaturedTitle,
  RecommendationCandidate,
  RecommendationCandidates,
  RecommendationModel,
  RecommendationGenre,
  TitleCard,
  TitleDetail,
} from "./types";

export async function parsedApi<T extends z.ZodType>(
  path: string,
  schema: T,
): Promise<z.infer<T>> {
  const result = schema.safeParse(await requestApi(path));
  if (!result.success) throw new UpstreamError(502);
  return result.data;
}

export function validatedId(input: string) {
  if (!uuid.safeParse(input).success) throw new UpstreamError(404);
  return input.toLowerCase();
}

function allowed(record: MangaRecord) {
  return (
    !config.blocklist.has(record.id) &&
    !record.attributes.tags.some(({ id }) => id === DOUJINSHI_TAG) &&
    config.ratings.some((rating) => record.attributes.contentRating === rating)
  );
}

function translated(values: Record<string, string>) {
  return (
    values[config.language] ||
    values.en ||
    Object.values(values).find(Boolean) ||
    ""
  );
}

function coverPath(id: string, file: string, size: "256" | "512") {
  return `/api/cover/${id}/${size}/${file}`;
}

type KnownCover = { file: string; expires: number };
const processState = globalThis as typeof globalThis & {
  folioMangaDexCovers?: Map<string, KnownCover>;
};
const knownCovers = (processState.folioMangaDexCovers ??= new Map());

export async function checkCover(id: string, file: string) {
  if (config.blocklist.has(id)) throw new UpstreamError(404);
  const known = knownCovers.get(id);
  if (known?.file === file && known.expires > Date.now()) return;
  const record = await mangaRecord(id);
  const cover = record.relationships.find(({ type }) => type === "cover_art");
  if (cover?.attributes?.fileName !== file) throw new UpstreamError(404);
}

function toCard(record: MangaRecord): TitleCard {
  const file = record.relationships.find(({ type }) => type === "cover_art")
    ?.attributes?.fileName;
  if (file) {
    if (knownCovers.size >= 2000)
      knownCovers.delete(knownCovers.keys().next().value!);
    knownCovers.set(record.id, {
      file,
      expires: Date.now() + Math.min(config.ttl.list, config.ttl.detail),
    });
  }
  return {
    id: record.id,
    title: translated(record.attributes.title),
    cover: file ? coverPath(record.id, file, "256") : null,
    coverLarge: file ? coverPath(record.id, file, "512") : null,
    year: record.attributes.year,
    status: record.attributes.status,
  };
}

function toTag(record: z.infer<typeof tag>) {
  return {
    id: record.id,
    name: translated(record.attributes.name),
    group: record.attributes.group,
  };
}

function recommendationGenres(record: MangaRecord): RecommendationGenre[] {
  return record.attributes.tags
    .flatMap<RecommendationGenre>((tag) => {
      const { id, name, group } = toTag(tag);
      return group === "genre" && name && name.length <= 120
        ? [{ id, name, group }]
        : [];
    })
    .slice(0, 100);
}

function featureTitle(
  record: MangaRecord,
  card: TitleCard,
): FeaturedTitle | null {
  const synopsis = translated(record.attributes.description)
    .split(/\n\s*---+\s*\n/, 1)[0]
    .replace(/\s+/g, " ")
    .trim();
  if (!card.title || !card.coverLarge) return null;
  const genres = record.attributes.tags
    .filter(({ attributes }) => attributes.group === "genre")
    .map(({ attributes }) => translated(attributes.name))
    .filter(Boolean)
    .slice(0, 3);
  return { ...card, synopsis, genres };
}

// Kunci kueri bersama membuat beranda dan kandidat rekomendasi berbagi cache katalog.
function titleRecords(search: Search, limit?: number) {
  const query = buildListQuery(search, limit);
  const path = "/manga?" + query.toString();
  return cached(path, config.ttl.list, () =>
    parsedApi(path, collection(manga)),
  );
}

async function titleList(
  search: Search,
  limit?: number,
  includeFeature = false,
) {
  if (search.include.includes(DOUJINSHI_TAG))
    return { items: [], total: 0, featured: [] };
  const response = await titleRecords(search, limit);
  const featured: FeaturedTitle[] = [];
  const items = response.data.filter(allowed).map((record) => {
    const card = toCard(record);
    if (includeFeature && featured.length < 15) {
      const slide = featureTitle(record, card);
      if (slide) featured.push(slide);
    }
    return card;
  });
  return { items, total: Math.min(API_LIMIT, response.total), featured };
}

export async function getTitles(search: Search, limit?: number) {
  const { items, total } = await titleList(search, limit);
  return { items, total };
}

export function getTitlesWithFeatured(search: Search, limit?: number) {
  return titleList(search, limit, true);
}

export async function getRecommendationCorpus(): Promise<CorpusTitle[]> {
  const searches = [
    { sort: "popular", pages: 10 },
    { sort: "newest", pages: 5 },
    { sort: "updated", pages: 5 },
  ].flatMap(({ sort, pages }) =>
    Array.from({ length: pages }, (_, index) =>
      parseSearch({ sort, page: String(index + 1) }),
    ),
  );
  const corpus = new Map<string, CorpusTitle>();
  for (const search of searches) {
    const { data } = await titleRecords(search);
    for (const record of data) {
      if (corpus.has(record.id) || !allowed(record)) continue;
      corpus.set(record.id, {
        id: record.id,
        genreIds: recommendationGenres(record).map(({ id }) =>
          id.toLowerCase(),
        ),
        synopsis: record.attributes.description[config.language],
      });
    }
  }
  return [...corpus.values()];
}

/** Menyediakan kandidat publik yang dipakai semua pembaca untuk pemeringkatan lokal. */
export async function getRecommendationCandidates(
  model?: RecommendationModel,
): Promise<RecommendationCandidates> {
  // Tiga daftar berisi hingga 72 entri sebelum penyaringan dan deduplikasi.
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

  // Daftar populer diproses lebih dulu agar duplikat mempertahankan peringkat popularitas.
  const candidates = new Map<string, RecommendationCandidate>();
  lists.forEach((list, index) => {
    if (list.status !== "fulfilled") return;
    const search = searches[index];
    list.value.data.forEach((record, position) => {
      if (candidates.has(record.id) || !allowed(record)) return;
      const card = toCard(record);
      if (!card.title || !card.cover) return;
      const synopsis = model
        ? synopsisFeatures(
            record.attributes.description[model.language],
            model.language,
          )
        : undefined;
      if (synopsis && model)
        synopsis.terms = synopsis.terms.filter(([term]) =>
          Object.hasOwn(model.synopsisIdf, term),
        );
      candidates.set(record.id, {
        ...card,
        tags: recommendationGenres(record),
        synopsisFeatures: synopsis?.terms.length ? synopsis : undefined,
        popularityRank:
          search.sort === "popular"
            ? (search.page - 1) * PAGE_SIZE + position + 1
            : null,
      });
    });
  });
  return { candidates: [...candidates.values()], model };
}

export async function getTags() {
  return cached("/manga/tag", config.ttl.detail, async () => {
    const response = await parsedApi(
      "/manga/tag",
      collection(tag).omit({ total: true }),
    );
    return response.data
      .map(toTag)
      .filter((item) => item.name && item.id !== DOUJINSHI_TAG)
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

async function mangaRecord(input: string) {
  const id = validatedId(input);
  if (config.blocklist.has(id)) throw new UpstreamError(404);
  return cached("manga:" + id, config.ttl.detail, async () => {
    const params = new URLSearchParams();
    for (const type of ["cover_art", "author", "artist"])
      params.append("includes[]", type);
    const response = await parsedApi(`/manga/${id}?${params}`, item(manga));
    if (!allowed(response.data)) throw new UpstreamError(404);
    return response.data;
  });
}

export async function checkManga(id: string) {
  await mangaRecord(id);
}

export async function getTitle(id: string): Promise<TitleDetail> {
  const record = await mangaRecord(id);
  const card = toCard(record);
  const { attributes, relationships } = record;
  const names = (kind: string) => [
    ...new Set(
      relationships.flatMap(({ type, attributes }) =>
        type === kind && attributes?.name ? [attributes.name] : [],
      ),
    ),
  ];
  return {
    ...card,
    recommendationTags: recommendationGenres(record),
    description: translated(attributes.description),
    synopsisFeatures: synopsisFeatures(
      attributes.description[config.language],
      config.language,
    ),
    officialEdition: httpsLink(attributes.links?.engtl),
    altTitles: [...new Set(attributes.altTitles.flatMap(Object.values))].filter(
      (title) => title !== card.title,
    ),
    authors: names("author"),
    artists: names("artist"),
    languages: [
      ...new Set(
        attributes.availableTranslatedLanguages.filter(
          (value): value is string => language.safeParse(value).success,
        ),
      ),
    ].sort(),
    tags: attributes.tags.map(toTag),
    resetOnVolume: attributes.chapterNumbersResetOnNewVolume ?? false,
  };
}

function toChapter(record: ChapterRecord): Chapter | null {
  const mangaId = record.relationships.find(({ type }) => type === "manga")?.id;
  if (!mangaId || config.blocklist.has(mangaId)) return null;
  const groups = record.relationships.filter(
    ({ type }) => type === "scanlation_group",
  );
  const { attributes } = record;
  const external = Boolean(attributes.externalUrl) || attributes.pages === 0;
  return {
    id: record.id,
    mangaId,
    number: attributes.chapter,
    volume: attributes.volume,
    title: attributes.title,
    groups: groups
      .map(({ attributes }) => attributes?.name || "")
      .filter(Boolean),
    groupIds: groups.map(({ id }) => id),
    language: attributes.translatedLanguage,
    date: attributes.readableAt,
    ...(external
      ? ({
          external: true,
          externalLink: publisherLink(attributes.externalUrl, record.id),
        } as const)
      : ({ external: false } as const)),
    unavailable: !external && (attributes.isUnavailable ?? false),
  };
}

export async function getChapter(input: string) {
  const id = validatedId(input);
  const value = await cached("chapter:" + id, config.ttl.detail, async () => {
    const response = await parsedApi(
      `/chapter/${id}?includes%5B%5D=scanlation_group`,
      item(chapter),
    );
    return toChapter(response.data);
  });
  if (!value) throw new UpstreamError(404);
  return value;
}

export async function getFeed(input: string, lang: string) {
  const id = validatedId(input);
  if (!language.safeParse(lang).success) throw new UpstreamError(400);
  await checkManga(id);
  return cached(`feed:${id}:${lang}`, config.ttl.feed, async () => {
    const chapters: Chapter[] = [];
    for (let offset = 0; offset < API_LIMIT;) {
      const response = await parsedApi(
        `/manga/${id}/feed?${buildFeedQuery(lang, offset)}`,
        collection(chapter),
      );
      for (const record of response.data) {
        const mapped = toChapter(record);
        if (mapped?.mangaId === id) chapters.push(mapped);
      }
      offset += response.data.length;
      if (!response.data.length || offset >= response.total) break;
    }
    return chapters;
  });
}

function httpsLink(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    return null;
  }
  return null;
}

function publisherLink(value: string | null, id: string) {
  return httpsLink(value) ?? "https://mangadex.org/chapter/" + id;
}
