import { expect, it } from "vitest";
import { buildIdf } from "@/lib/recommendation-tfidf";
import { synopsisFeatures } from "@/lib/synopsis-features";

it("counts normalized synopsis words, excluding stop words and URLs", () => {
  const summary = synopsisFeatures(
    "The Cafe\u0301 knight meets the KNIGHT. https://example.test/unrelated",
    "en",
  );

  expect(summary).toMatchObject({
    language: "en",
    terms: [
      ["knight", 2],
      ["café", 1],
      ["meets", 1],
    ],
  });
  expect(synopsisFeatures("The and an", "en")).toBeUndefined();
  expect(synopsisFeatures("Yang dan di", "id")).toBeUndefined();
});

it("counts each genre or word once per unique title for document frequency", () => {
  const first = {
    id: "1",
    genreIds: ["fantasy", "mystery", "mystery"],
    synopsis: "Dragon dragon returns",
  };
  const documents = [
    first,
    first,
    { id: "2", genreIds: ["fantasy"], synopsis: "Dragon weapon" },
    { id: "3", genreIds: ["fantasy"] },
    { id: "4", genreIds: [], synopsis: "Dragon academy" },
  ];

  const result = buildIdf(documents, "en");

  expect(result.documents).toEqual({ tags: 4, synopsis: 3 });
  expect(result.tagIdf).toEqual({
    fantasy: 1 + Math.log(5 / 4),
    mystery: 1 + Math.log(5 / 2),
  });
  expect(result.synopsisIdf).toEqual({ dragon: 1 });
  expect(buildIdf([...documents].reverse(), "en")).toEqual(result);
});
