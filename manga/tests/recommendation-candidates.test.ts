import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/catalogue/[...path]/route";
import { getTitlesWithFeatured } from "@/lib/mangadex";
import { getRecommendationCorpus } from "@/lib/mangadex/catalogue";
import { config } from "@/lib/mangadex/config";
import { DOUJINSHI_TAG, parseSearch } from "@/lib/mangadex/query";
import { resetTransport } from "@/lib/mangadex/transport";
import { getRecommendationModel } from "@/lib/recommendation-index";

vi.mock("@/lib/recommendation-index", () => ({
  getRecommendationModel: vi.fn(),
}));

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const genre = {
  id: id(20),
  attributes: { name: { en: "Adventure" }, group: "genre" },
};
const theme = {
  id: id(21),
  attributes: { name: { en: "Magic" }, group: "theme" },
};

function manga(
  n: number,
  tags = [genre, theme],
  contentRating: string = config.ratings[0],
) {
  return {
    id: id(n),
    attributes: {
      title: { en: `Title ${n}` },
      altTitles: [],
      description: {},
      status: "ongoing",
      year: null,
      tags,
      availableTranslatedLanguages: [config.language],
      contentRating,
    },
    relationships: [
      { id: id(90), type: "cover_art", attributes: { fileName: "test.jpg" } },
    ],
  };
}

const route = { params: Promise.resolve({ path: ["recommendations"] }) };
function candidates(query = "") {
  return GET(
    new Request("http://localhost/api/catalogue/recommendations" + query),
    route,
  );
}

afterEach(() => {
  vi.mocked(getRecommendationModel).mockReset();
  resetTransport();
  vi.unstubAllGlobals();
});

it("shares the popular query, keeps catalogue filters and deduplicates a partial result", async () => {
  const blocked = id(4);
  config.blocklist.add(blocked);
  const mock = vi.fn<typeof fetch>(async (input) => {
    const query = new URL(String(input)).searchParams;
    if (query.has("order[createdAt]"))
      return new Response(null, { status: 404 });
    expect(query.get("limit")).toBe("24");
    expect(query.getAll("excludedTags[]")).toContain(DOUJINSHI_TAG);
    expect(query.getAll("availableTranslatedLanguage[]")).toEqual([
      config.language,
    ]);
    expect(query.getAll("contentRating[]")).toEqual(config.ratings);
    const data =
      query.get("offset") === "0"
        ? [manga(1), manga(3, [{ ...genre, id: DOUJINSHI_TAG }]), manga(4)]
        : [manga(1), manga(2)];
    return Response.json({ result: "ok", total: data.length, data });
  });
  vi.stubGlobal("fetch", mock);

  try {
    const [, result] = await Promise.all([
      getTitlesWithFeatured(parseSearch({ sort: "popular" })),
      candidates(),
    ]);
    expect(result.ok).toBe(true);
    const body = await result.json();
    expect(body.candidates).toMatchObject([
      {
        id: id(1),
        popularityRank: 1,
        tags: [{ id: genre.id, name: "Adventure", group: "genre" }],
      },
      { id: id(2), popularityRank: 26 },
    ]);
    expect(mock).toHaveBeenCalledTimes(3);
  } finally {
    config.blocklist.delete(blocked);
  }
});

it("uses only genre IDs when building the recommendation corpus", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        result: "ok",
        total: 2,
        data: [manga(1), manga(2, [theme])],
      }),
    );
    const corpus = getRecommendationCorpus();
    await vi.runAllTimersAsync();
    expect(await corpus).toMatchObject([
      { id: id(1), genreIds: [genre.id] },
      { id: id(2), genreIds: [] },
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it("publishes the model and synopsis terms from the same catalogue requests", async () => {
  const model = {
    version: "fixture",
    language: config.language,
    analyzerVersion: 1,
    tagIdf: { [genre.id]: 1.5 },
    synopsisIdf: { dragon: 2, knight: 2 },
  };
  vi.mocked(getRecommendationModel).mockResolvedValue(model);
  const described = manga(1);
  described.attributes.description = {
    [config.language]: "Dragon dragon knight unmatched",
  };
  const mock = vi.fn<typeof fetch>(async () =>
    Response.json({ result: "ok", total: 2, data: [described, manga(2)] }),
  );
  vi.stubGlobal("fetch", mock);

  const response = await candidates();
  const body = await response.json();

  expect(body.model).toEqual(model);
  expect(body.candidates).toMatchObject([
    {
      id: id(1),
      synopsisFeatures: {
        language: config.language,
        analyzerVersion: 1,
        terms: [
          ["dragon", 2],
          ["knight", 1],
        ],
      },
    },
    { id: id(2) },
  ]);
  expect(body.candidates[1]).not.toHaveProperty("synopsisFeatures");
  expect(mock).toHaveBeenCalledTimes(3);
});

it("rejects profile query parameters and returns an error if every list fails", async () => {
  const mock = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 404 }),
  );
  vi.stubGlobal("fetch", mock);
  expect((await candidates("?history=" + id(1))).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  expect((await candidates()).status).toBe(502);
});
