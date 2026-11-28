import { language, ratings, uuid } from "./schema";

const seconds = (name: string, fallback: number, max = 86_400) => {
  const value = Number(process.env[name]);
  return (
    (Number.isInteger(value) && value > 0 ? Math.min(value, max) : fallback) *
    1000
  );
};

const siteUrl = new URL(process.env.SITE_URL || "http://localhost:3000");
const configuredRatings = process.env.MANGADEX_CONTENT_RATINGS?.split(",").map(
  (value) => value.trim(),
);
const contentRatings = ratings.filter((rating) =>
  configuredRatings?.includes(rating),
);

export const config = {
  name: process.env.SITE_NAME?.trim() || "Folio",
  siteUrl,
  userAgent:
    process.env.MANGADEX_USER_AGENT?.trim() ||
    `FolioReader/1.0 (+${siteUrl.origin})`,
  language:
    language.safeParse(process.env.MANGADEX_DEFAULT_LANGUAGE).data || "en",
  ratings: contentRatings.length
    ? contentRatings
    : (["safe", "suggestive"] as const),
  blocklist: new Set(
    (process.env.MANGADEX_BLOCKLIST || "")
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((id) => uuid.safeParse(id).success),
  ),
  takedownEmail: process.env.MANGADEX_TAKEDOWN_EMAIL?.trim() || "",
  ttl: {
    list: seconds("MANGADEX_LIST_TTL", 600),
    detail: seconds("MANGADEX_DETAIL_TTL", 1200),
    feed: seconds("MANGADEX_FEED_TTL", 1200),
    atHome: seconds("MANGADEX_AT_HOME_TTL", 600, 600),
  },
};
