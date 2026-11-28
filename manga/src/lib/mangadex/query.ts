import { config } from "./config";
import { demographics, statuses, uuid } from "./schema";

export const DOUJINSHI_TAG = "b13b2a48-c720-44a9-9c77-39c9979373fb";
export const PAGE_SIZE = 24;
export const API_LIMIT = 10_000;
export const MAX_PAGE = Math.ceil(API_LIMIT / PAGE_SIZE);
export const sorts = ["relevance", "popular", "updated", "newest"] as const;
export type Search = {
  q: string;
  sort: (typeof sorts)[number];
  status: "" | (typeof statuses)[number];
  demographic: "" | (typeof demographics)[number];
  include: string[];
  exclude: string[];
  page: number;
};
export type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function pick<T extends string>(
  choices: readonly T[],
  input: string | undefined,
) {
  return choices.find((choice) => choice === input);
}

function tags(value: string | string[] | undefined) {
  return [
    ...new Set(
      [value || []]
        .flat()
        .slice(0, 40)
        .filter((id) => uuid.safeParse(id).success)
        .map((id) => id.toLowerCase()),
    ),
  ].slice(0, 12);
}

export function parseSearch(params: SearchParams): Search {
  const q = (first(params.q) || "").trim().slice(0, 120);
  const page = Number(first(params.page));
  return {
    q,
    sort: pick(sorts, first(params.sort)) || (q ? "relevance" : "popular"),
    status: pick(statuses, first(params.status)) || "",
    demographic: pick(demographics, first(params.demographic)) || "",
    include: tags(params.include),
    exclude: tags(params.exclude),
    page: Number.isSafeInteger(page)
      ? Math.max(1, Math.min(MAX_PAGE, page))
      : 1,
  };
}

const orderKeys = {
  relevance: "relevance",
  popular: "followedCount",
  updated: "latestUploadedChapter",
  newest: "createdAt",
} as const;

export function buildListQuery(search: Search, limit = PAGE_SIZE) {
  const offset = (search.page - 1) * PAGE_SIZE;
  const order =
    search.sort === "relevance" && !search.q ? "popular" : search.sort;
  const params = new URLSearchParams({
    limit: String(Math.min(limit, API_LIMIT - offset)),
    offset: String(offset),
    ["order[" + orderKeys[order] + "]"]: "desc",
  });
  if (search.q) params.set("title", search.q);
  if (search.status) params.append("status[]", search.status);
  if (search.demographic)
    params.append("publicationDemographic[]", search.demographic);
  for (const id of [...search.include].sort())
    params.append("includedTags[]", id);
  const excluded = [...new Set([...search.exclude, DOUJINSHI_TAG])].sort();
  for (const id of excluded) params.append("excludedTags[]", id);
  params.set("excludedTagsMode", "OR");
  params.append("includes[]", "cover_art");
  params.append("availableTranslatedLanguage[]", config.language);
  for (const rating of config.ratings) params.append("contentRating[]", rating);
  return params;
}

export function buildFeedQuery(lang: string, offset: number) {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(Math.min(500, API_LIMIT - offset)),
    "order[volume]": "asc",
    "order[chapter]": "asc",
    "order[readableAt]": "asc",
  });
  params.append("translatedLanguage[]", lang);
  params.append("includes[]", "scanlation_group");
  for (const rating of config.ratings) params.append("contentRating[]", rating);
  return params;
}
