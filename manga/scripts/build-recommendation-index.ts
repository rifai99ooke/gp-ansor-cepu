import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

async function main() {
  const mode =
    process.env.NODE_ENV === "development" ? "development" : "production";
  for (const file of [
    `.env.${mode}.local`,
    ".env.local",
    `.env.${mode}`,
    ".env",
  ]) {
    if (existsSync(file)) loadEnvFile(file);
  }

  const { getRecommendationCorpus } =
    await import("../src/lib/mangadex/catalogue.js");
  const { recommendationIndexPath, writeRecommendationIndex } =
    await import("../src/lib/recommendation-index.js");
  const index = await writeRecommendationIndex(
    recommendationIndexPath,
    await getRecommendationCorpus(),
  );
  const { model, documents } = index;
  console.log(
    `Published index ${model.version} (${model.language}) from ${documents.tags} titles and ${documents.synopsis} synopses.`,
  );
  console.log(
    `Vocabulary: ${Object.keys(model.tagIdf).length} genres, ${Object.keys(model.synopsisIdf).length} synopsis terms.`,
  );
}

void main().catch((error: unknown) => {
  console.error("Could not refresh the recommendation index.", error);
  process.exitCode = 1;
});
