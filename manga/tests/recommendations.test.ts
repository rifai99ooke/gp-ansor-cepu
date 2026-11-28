import { describe, expect, it } from "vitest";
import { recommend } from "@/lib/recommendations";
import { synopsisFeatures } from "@/lib/synopsis-features";
import type { Reading } from "@/lib/local";
import type {
  RecommendationCandidate,
  RecommendationModel,
  RecommendationTag,
  TitleCard,
} from "@/lib/mangadex/types";

const fantasy: RecommendationTag = {
  id: "fantasy",
  name: "Fantasy",
  group: "genre",
};
const adventure: RecommendationTag = {
  id: "adventure",
  name: "Adventure",
  group: "genre",
};
const romance: RecommendationTag = {
  id: "romance",
  name: "Romance",
  group: "genre",
};
const comedy: RecommendationTag = {
  id: "comedy",
  name: "Comedy",
  group: "genre",
};
const magic: RecommendationTag = { id: "magic", name: "Magic", group: "theme" };
const mystery: RecommendationTag = {
  id: "mystery",
  name: "Mystery",
  group: "genre",
};
const day = "2026-11-14";
const model: RecommendationModel = {
  version: "fixture",
  language: "en",
  analyzerVersion: 1,
  tagIdf: { fantasy: 1, mystery: 3, magic: 3 },
  synopsisIdf: { dragon: 2, knight: 2, competition: 2 },
};

function title(id: string, tags?: RecommendationTag[]): TitleCard {
  return {
    id,
    title: id,
    cover: null,
    coverLarge: null,
    year: null,
    status: "ongoing",
    recommendationTags: tags,
  };
}

function candidate(
  id: string,
  tags: RecommendationTag[],
  popularityRank: number | null = null,
): RecommendationCandidate {
  return { ...title(id), tags, popularityRank };
}

function read(
  manga: TitleCard,
  chapterId: string,
  page: number,
  updated = 0,
): Reading {
  return {
    manga,
    chapterId,
    chapterLabel: chapterId,
    page,
    total: 12,
    updated,
  };
}

it.each([
  { mode: "IDF", index: model },
  { mode: "fallback", index: undefined },
])("ignores themes in $mode ranking and in match reasons", ({ index }) => {
  const results = recommend({
    model: index,
    candidates: [
      candidate("Genre match", [fantasy], 1),
      candidate("Genre and theme match", [fantasy, magic], 2),
      candidate("Theme only", [magic], 3),
    ],
    bookmarks: [title("Saved", [fantasy, magic])],
    history: [],
    popularIds: [],
    day,
  });

  expect(results.filter(({ reason }) => reason.kind === "match")).toMatchObject(
    [
      { manga: { id: "Genre match" }, reason: { tags: ["Fantasy"] } },
      { manga: { id: "Genre and theme match" }, reason: { tags: ["Fantasy"] } },
    ],
  );
});

it("looks up genres for a legacy bookmark holding only themes", () => {
  const results = recommend({
    model,
    candidates: [
      candidate("Saved", [fantasy]),
      candidate("Genre match", [fantasy]),
    ],
    bookmarks: [title("Saved", [magic])],
    history: [],
    popularIds: [],
    day,
  });

  expect(results[0].reason).toEqual({
    kind: "match",
    source: "Saved",
    tags: ["Fantasy"],
  });
});

it("prefers a rarer IDF-weighted genre over a more popular common match", () => {
  const input = {
    candidates: [
      candidate("Common feature", [fantasy], 1),
      candidate("Rare feature", [mystery], 2),
    ],
    bookmarks: [title("Saved", [fantasy, mystery])],
    history: [],
    popularIds: [],
    day,
  };
  expect(recommend(input)[0].manga.id).toBe("Common feature");
  expect(recommend({ ...input, model })[0].manga.id).toBe("Rare feature");
});

it("uses saved synopsis features to match a premise without shared tags", () => {
  const synopsis = synopsisFeatures("Dragon knight", "en");
  const result = recommend({
    model,
    candidates: [
      {
        ...candidate("Unrelated", [adventure], 1),
        synopsisFeatures: synopsisFeatures("Competition", "en"),
      },
      {
        ...candidate("Similar premise", [comedy], 2),
        synopsisFeatures: synopsis,
      },
    ],
    bookmarks: [title("Saved elsewhere")],
    history: [],
    synopses: synopsis ? { "saved elsewhere": synopsis } : {},
    popularIds: [],
    day,
  });

  expect(result[0].manga.id).toBe("Similar premise");
  expect(result[0].reason).toMatchObject({
    kind: "match",
    source: "Saved elsewhere",
    basis: "synopsis",
  });
});

it("combines synopsis and tag scores while using all of the available signal", () => {
  const synopsis = synopsisFeatures("Dragon knight", "en");
  const result = recommend({
    model,
    candidates: [
      { ...candidate("Saved", [fantasy]), synopsisFeatures: synopsis },
      {
        ...candidate("Different premise", [fantasy], 1),
        synopsisFeatures: synopsisFeatures("Competition", "en"),
      },
      { ...candidate("Both match", [fantasy], 2), synopsisFeatures: synopsis },
      candidate("Missing synopsis", [fantasy], 3),
    ],
    bookmarks: [title("Saved")],
    history: [],
    popularIds: [],
    day,
  });

  expect(result.map(({ manga }) => manga.id)).toEqual([
    "Both match",
    "Missing synopsis",
    "Different premise",
  ]);
  expect(result[1].reason).toEqual({
    kind: "match",
    source: "Saved",
    tags: ["Fantasy"],
  });
});

it("compares Precision@8 across the three rankers with the same labelled titles", () => {
  const matchingSynopsis = synopsisFeatures("Dragon knight", "en");
  const otherSynopsis = synopsisFeatures("Competition", "en");
  const labelled = [
    ...Array.from({ length: 8 }, (_, i) => ({
      manga: candidate(`General fantasy ${i}`, [fantasy], i + 1),
      synopsis: otherSynopsis,
      relevant: false,
    })),
    ...Array.from({ length: 2 }, (_, i) => ({
      manga: candidate(`Magic competition ${i}`, [mystery], i + 9),
      synopsis: otherSynopsis,
      relevant: false,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      manga: candidate(`Magic knight ${i}`, [fantasy, mystery], i + 11),
      synopsis: matchingSynopsis,
      relevant: true,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      manga: candidate(`Knight comedy ${i}`, [comedy], i + 15),
      synopsis: matchingSynopsis,
      relevant: true,
    })),
  ];
  const relevant = new Set(
    labelled.filter((item) => item.relevant).map(({ manga }) => manga.id),
  );
  const candidates = labelled.map(({ manga, synopsis }) => ({
    ...manga,
    synopsisFeatures: synopsis,
  }));
  const input = {
    candidates,
    bookmarks: [title("Saved knight series", [fantasy, mystery])],
    synopses: matchingSynopsis
      ? { "saved knight series": matchingSynopsis }
      : undefined,
    history: [],
    popularIds: [],
    day,
    layout: "desktop" as const,
  };
  const precision = (variant?: RecommendationModel) =>
    recommend({ ...input, model: variant })
      .slice(0, 8)
      .filter(
        ({ manga, reason }) =>
          reason.kind === "match" && relevant.has(manga.id),
      ).length / 8;

  expect([
    precision(),
    precision({ ...model, synopsisIdf: {} }),
    precision(model),
  ]).toEqual([0.5, 0.5, 0.75]);
});

describe("Recommended ranking", () => {
  it("uses up to four matching cards, then offers other genres with a reason for matches", () => {
    const candidates = [
      candidate("Frieren", [fantasy, adventure]),
      candidate("Bookmarked", []),
      candidate("Already opened", [comedy]),
      candidate("Popular shelf", [fantasy, adventure]),
      candidate("Two matches", [fantasy, adventure], 90),
      candidate("One match", [fantasy], 1),
      candidate("Adventure 2", [adventure], 2),
      candidate("Adventure 3", [adventure], 3),
      candidate("Adventure 4", [adventure], 4),
      candidate("Romance", [romance]),
      candidate("Comedy", [comedy]),
    ];
    const result = recommend({
      candidates,
      bookmarks: [title("Frieren"), title("Bookmarked")],
      history: [read(title("Already opened"), "1", 0)],
      popularIds: ["Popular shelf"],
      day,
    });
    expect(result.slice(0, 4).map(({ manga }) => manga.id)).toEqual([
      "Two matches",
      "One match",
      "Adventure 2",
      "Adventure 3",
    ]);
    expect(result[0].reason).toEqual({
      kind: "match",
      source: "Frieren",
      tags: ["Adventure", "Fantasy"],
    });
    expect(result.slice(4).map(({ reason }) => reason.kind)).toEqual([
      "explore",
      "explore",
    ]);
    expect(
      result
        .slice(4)
        .map(({ manga }) => manga.id)
        .sort(),
    ).toEqual(["Comedy", "Romance"]);
  });

  it("caps the signal from a long series, ignores openings, and uses optional local tags", () => {
    const long = title("Long", [fantasy]);
    const bookmark = title("Saved", [adventure]);
    const candidates = [
      candidate("Fantasy", [fantasy], 2),
      candidate("Adventure", [adventure], 1),
      candidate("Mystery", [mystery]),
    ];
    const history = Array.from({ length: 8 }, (_, index) =>
      read(long, String(index), 5),
    );
    history.push(read(title("Opened", [mystery]), "opened", 0));
    const result = recommend({
      candidates,
      bookmarks: [bookmark],
      history,
      popularIds: [],
      day,
    });
    expect(result.map(({ manga }) => manga.id)).toEqual([
      "Adventure",
      "Fantasy",
      "Mystery",
    ]);
    expect(result.map(({ reason }) => reason.kind)).toEqual([
      "match",
      "match",
      "daily",
    ]);
  });

  it("prioritizes titles outside the spotlight and latest shelf, even with a lower match score", () => {
    const distinct = Array.from({ length: 6 }, (_, index) =>
      candidate(`Fresh ${index}`, index === 0 ? [fantasy] : [comedy]),
    );
    const input = {
      candidates: [
        ...distinct,
        candidate("Spotlight", [fantasy, adventure], 1),
        candidate("Latest", [fantasy, adventure], 2),
        candidate("Popular", [fantasy, adventure], 3),
      ],
      bookmarks: [title("Saved", [fantasy, adventure])],
      history: [],
      popularIds: ["Popular"],
      elsewhereIds: ["spotlight", "Latest"],
      day,
    };
    const result = recommend(input);
    expect(result.map(({ manga }) => manga.id).sort()).toEqual(
      distinct.map(({ id }) => id).sort(),
    );
    expect(result[0].reason.kind).toBe("match");
    expect(
      recommend({ ...input, bookmarks: [] })
        .map(({ manga }) => manga.id)
        .sort(),
    ).toEqual(distinct.map(({ id }) => id).sort());
  });

  it("reuses just enough titles from other shelves and keeps Library and Popular excluded", () => {
    const distinct = Array.from({ length: 5 }, (_, index) =>
      candidate(`Fresh ${index}`, [comedy]),
    );
    const result = recommend({
      candidates: [
        ...distinct,
        candidate("Spotlight", [fantasy, adventure], 1),
        candidate("Latest", [fantasy, adventure], 2),
        candidate("Popular", [fantasy, adventure], 3),
        candidate("Saved", [fantasy, adventure], 4),
        candidate("Read", [fantasy, adventure], 5),
      ],
      bookmarks: [title("Saved", [fantasy, adventure])],
      history: [read(title("Read"), "read", 0)],
      popularIds: ["Popular"],
      elsewhereIds: ["Spotlight", "Latest"],
      day,
    });
    expect(result.map(({ manga }) => manga.id).sort()).toEqual(
      ["Spotlight", ...distinct.map(({ id }) => id)].sort(),
    );
  });

  it("keeps daily picks stable and diverse and deduplicates a short list", () => {
    const candidates = Array.from({ length: 9 }, (_, index) =>
      candidate(String(index), [[fantasy, romance, comedy][index % 3]]),
    );
    const input = {
      candidates: [...candidates, candidates[0]],
      bookmarks: [],
      history: [],
      popularIds: [],
      day,
    };
    const first = recommend(input);
    expect(first).toHaveLength(6);
    expect(
      first
        .slice(0, 3)
        .map(({ manga }) => manga.tags[0].id)
        .sort(),
    ).toEqual(["comedy", "fantasy", "romance"]);
    expect(
      recommend({ ...input, candidates: [...input.candidates].reverse() }),
    ).toEqual(first);
    expect(recommend({ ...input, day: "2026-11-15" })).not.toEqual(first);
    expect(
      recommend({ ...input, candidates: [candidates[0], candidates[0]] }),
    ).toHaveLength(1);
  });

  it("uses only enough repeat candidates to fill the larger desktop shelf", () => {
    const input = {
      candidates: [
        ...Array.from({ length: 10 }, (_, index) =>
          candidate(`Fresh ${index}`, [comedy]),
        ),
        ...Array.from({ length: 4 }, (_, index) =>
          candidate(`Spotlight ${index}`, [fantasy], index + 1),
        ),
      ],
      bookmarks: [title("Saved", [fantasy])],
      history: [],
      popularIds: [],
      elsewhereIds: Array.from(
        { length: 4 },
        (_, index) => `Spotlight ${index}`,
      ),
      day,
    };
    const compact = recommend(input);
    const desktop = recommend({ ...input, layout: "desktop" });

    expect(desktop).toHaveLength(12);
    expect(
      desktop
        .filter(({ manga }) => manga.id.startsWith("Fresh"))
        .slice(0, 6)
        .map(({ manga }) => manga.id),
    ).toEqual(compact.map(({ manga }) => manga.id));
    expect(
      desktop.filter(({ manga }) => manga.id.startsWith("Fresh")),
    ).toHaveLength(10);
    expect(new Set(desktop.map(({ manga }) => manga.id)).size).toBe(12);
  });

  it("uses eight personal and four exploration slots on desktop", () => {
    const input = {
      candidates: [
        ...Array.from({ length: 10 }, (_, index) =>
          candidate(`Match ${index}`, [fantasy], index + 1),
        ),
        ...Array.from({ length: 6 }, (_, index) =>
          candidate(`Explore ${index}`, [comedy]),
        ),
      ],
      bookmarks: [title("Saved", [fantasy])],
      history: [],
      popularIds: [],
      day,
    };
    const desktop = recommend({ ...input, layout: "desktop" });
    expect(desktop.map(({ reason }) => reason.kind)).toEqual([
      ...Array(8).fill("match"),
      ...Array(4).fill("explore"),
    ]);
    expect(recommend(input).map(({ reason }) => reason.kind)).toEqual([
      ...Array(4).fill("match"),
      ...Array(2).fill("explore"),
    ]);

    const partial = recommend({
      ...input,
      layout: "desktop",
      candidates: input.candidates
        .slice(5)
        .concat(candidate("Other", [romance])),
    });
    expect(partial.map(({ reason }) => reason.kind)).toEqual([
      ...Array(5).fill("match"),
      ...Array(3).fill("daily"),
      ...Array(4).fill("explore"),
    ]);
    const cold = recommend({ ...input, layout: "desktop", bookmarks: [] });
    expect(cold.map(({ reason }) => reason.kind)).toEqual(
      Array(12).fill("daily"),
    );
  });
});
