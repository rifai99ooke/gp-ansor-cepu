import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { config } from "@/lib/mangadex/config";
import {
  readRecommendationModel,
  writeRecommendationIndex,
} from "@/lib/recommendation-index";

const tagId = "00000000-0000-4000-8000-000000000001";

it("keeps the last valid index when a replacement has an empty corpus", async () => {
  const dir = await mkdtemp(join(tmpdir(), "folio-index-"));
  try {
    const path = join(dir, "index.json");
    expect(await readRecommendationModel(path)).toBeUndefined();
    const index = await writeRecommendationIndex(path, [
      { id: "1", genreIds: [tagId], synopsis: "Dragon knight" },
      { id: "2", genreIds: [], synopsis: "Dragon academy" },
    ]);

    expect(index.documents).toEqual({ tags: 2, synopsis: 2 });
    expect(await readRecommendationModel(path)).toEqual(index.model);
    await expect(writeRecommendationIndex(path, [])).rejects.toThrow();
    expect(await readRecommendationModel(path)).toEqual(index.model);

    config.blocklist.add(tagId);
    try {
      expect(await readRecommendationModel(path)).toBeUndefined();
    } finally {
      config.blocklist.delete(tagId);
    }
    await writeFile(path, "{ invalid JSON");
    expect(await readRecommendationModel(path)).toBeUndefined();
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
