import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { config } from "./mangadex/config";
import { language, uuid } from "./mangadex/schema";
import { cached } from "./mangadex/transport";
import type { RecommendationModel } from "./mangadex/types";
import {
  buildIdf,
  maxSynopsisVocabulary,
  type CorpusTitle,
} from "./recommendation-tfidf";
import { synopsisAnalyzerVersion, synopsisTerm } from "./synopsis-features";

export const recommendationIndexPath = join(
  process.cwd(),
  "data",
  "recommendation-index.json",
);

const weight = z.number().min(1).max(8);
const indexSchema = z.object({
  formatVersion: z.literal(1),
  cataloguePolicy: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.iso.datetime(),
  documents: z.object({
    tags: z.number().int().positive(),
    synopsis: z.number().int().nonnegative(),
  }),
  model: z.object({
    version: z.string().regex(/^[a-f0-9]{16}$/),
    language,
    analyzerVersion: z.literal(synopsisAnalyzerVersion),
    tagIdf: z.record(uuid, weight),
    synopsisIdf: z
      .record(z.string().regex(synopsisTerm), weight)
      .refine((terms) => Object.keys(terms).length <= maxSynopsisVocabulary),
  }),
});

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function cataloguePolicy() {
  return digest([
    config.language,
    config.ratings,
    [...config.blocklist].sort(),
  ]);
}

export async function readRecommendationModel(
  path: string,
): Promise<RecommendationModel | undefined> {
  try {
    const index = indexSchema.parse(JSON.parse(await readFile(path, "utf8")));
    if (
      index.cataloguePolicy === cataloguePolicy() &&
      index.model.language === config.language
    )
      return index.model;
  } catch {
    // An unavailable or incompatible snapshot leaves the regular tag ranking active.
  }
}

export function getRecommendationModel() {
  return cached("recommendation-index:" + cataloguePolicy(), 60_000, () =>
    readRecommendationModel(recommendationIndexPath),
  );
}

export async function writeRecommendationIndex(
  path: string,
  corpus: CorpusTitle[],
) {
  const policy = cataloguePolicy();
  const { documents, tagIdf, synopsisIdf } = buildIdf(corpus, config.language);
  const index = indexSchema.parse({
    formatVersion: 1,
    cataloguePolicy: policy,
    createdAt: new Date().toISOString(),
    documents,
    model: {
      version: digest([
        policy,
        synopsisAnalyzerVersion,
        documents,
        tagIdf,
        synopsisIdf,
      ]).slice(0, 16),
      language: config.language,
      analyzerVersion: synopsisAnalyzerVersion,
      tagIdf,
      synopsisIdf,
    },
  });

  await mkdir(dirname(path), { recursive: true });
  const pending = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(pending, JSON.stringify(index, null, 2) + "\n", {
      flag: "wx",
      flush: true,
    });
    await rename(pending, path);
  } finally {
    await rm(pending, { force: true });
  }
  return index;
}
