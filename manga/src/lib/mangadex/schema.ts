import { z } from "zod";

export const uuid = z.uuid();
export const language = z.string().regex(/^[a-z]{2,3}(?:-[a-z]{2,4})?$/);
export const ratings = [
  "safe",
  "suggestive",
  "erotica",
  "pornographic",
] as const;
export const statuses = [
  "ongoing",
  "completed",
  "hiatus",
  "cancelled",
] as const;
export const demographics = [
  "shounen",
  "shoujo",
  "seinen",
  "josei",
  "none",
] as const;
export const quality = z.enum(["data", "data-saver"]);
export const size = z.enum(["256", "512", "original"]);
export const filename = z
  .string()
  .max(180)
  .regex(/^[a-z0-9][a-z0-9_-]*\.(?:jpe?g|png|webp|gif|avif)$/i);
export const chapterHash = z.string().regex(/^[a-f0-9]{32}$/);
export const coverInput = z.object({ id: uuid, size, file: filename }).strict();
export const pageInput = z
  .object({ id: uuid, quality, hash: chapterHash, file: filename })
  .strict();

export const atHomeBase = z.string().transform((value, ctx) => {
  try {
    const url = new URL(value);
    const allowed = ["mangadex.network", "mangadex.org"].some(
      (domain) =>
        url.hostname === domain || url.hostname.endsWith("." + domain),
    );
    if (
      allowed &&
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(url.pathname)
    ) {
      return url;
    }
  } catch {
    // The upstream response is invalid.
  }
  ctx.addIssue({ code: "custom", message: "Invalid MangaDex image host" });
  return z.NEVER;
});

const localized = z.record(z.string(), z.string());
const relationship = z.object({
  id: uuid,
  type: z.string(),
  attributes: z
    .object({ name: z.string().optional(), fileName: filename.optional() })
    .optional(),
});
export const tag = z.object({
  id: uuid,
  attributes: z.object({ name: localized, group: z.string() }),
});
export const manga = z.object({
  id: uuid,
  attributes: z.object({
    title: localized,
    altTitles: z.array(localized),
    description: localized,
    links: z.object({ engtl: z.string().nullish() }).nullish(),
    status: z.enum(statuses),
    year: z.number().int().nullable(),
    tags: z.array(tag),
    availableTranslatedLanguages: z.array(z.string().nullable()),
    contentRating: z.enum(ratings),
    chapterNumbersResetOnNewVolume: z.boolean().optional(),
  }),
  relationships: z.array(relationship),
});
export const chapter = z.object({
  id: uuid,
  attributes: z.object({
    title: z.string().nullable(),
    chapter: z.string().nullable(),
    volume: z.string().nullable(),
    pages: z.number().int().nonnegative(),
    translatedLanguage: language,
    externalUrl: z.string().nullable(),
    readableAt: z.string(),
    isUnavailable: z.boolean().optional(),
  }),
  relationships: z.array(relationship),
});
export const atHome = z.object({
  result: z.literal("ok"),
  baseUrl: atHomeBase,
  chapter: z.object({
    hash: chapterHash,
    data: z.array(filename),
    dataSaver: z.array(filename),
  }),
});
export const item = <T extends z.ZodType>(schema: T) =>
  z.object({ result: z.literal("ok"), data: schema });
export const collection = <T extends z.ZodType>(schema: T) =>
  z.object({
    result: z.literal("ok"),
    total: z.number().int().nonnegative(),
    data: z.array(schema),
  });
export type MangaRecord = z.infer<typeof manga>;
export type ChapterRecord = z.infer<typeof chapter>;
export type Manifest = z.infer<typeof atHome>;
