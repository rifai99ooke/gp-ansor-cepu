import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  importLibrary,
  readLibrary,
  toggleBookmark,
  updateReading,
} from "@/lib/local";
import type { RecommendationTag, TitleCard } from "@/lib/mangadex/types";
import {
  synopsisAnalyzerVersion,
  type SynopsisFeatures,
} from "@/lib/synopsis-features";

const manga: TitleCard = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Example",
  cover: null,
  coverLarge: null,
  status: "ongoing",
  year: null,
};
const tags: RecommendationTag[] = [
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Adventure",
    group: "genre",
  },
];
const entry = {
  manga,
  chapterId: "00000000-0000-4000-8000-000000000003",
  chapterLabel: "Chapter 1",
  page: 4,
  total: 12,
};
const synopsis: SynopsisFeatures = {
  language: "en",
  analyzerVersion: synopsisAnalyzerVersion,
  terms: [
    ["dragon", 2],
    ["knight", 1],
  ],
};

function legacyLibrary() {
  return {
    ...readLibrary(),
    bookmarks: [manga],
    history: [{ ...entry, updated: 123 }],
  };
}

beforeEach(() => {
  let value: string | null = null;
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", {
    getItem: () => value,
    setItem: (_key: string, json: string) => {
      value = json;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

it("imports version 1, backfills unchanged progress, and round-trips optional tags", () => {
  expect(importLibrary(JSON.stringify(legacyLibrary()))).toBe("imported");
  expect(readLibrary().bookmarks).toEqual([manga]);
  updateReading({ ...entry, manga: { ...manga, recommendationTags: tags } });
  expect(readLibrary().history[0].manga.recommendationTags).toEqual(tags);
  const updated = readLibrary().history[0].updated;
  updateReading({ ...entry, manga: { ...manga, recommendationTags: tags } });
  expect(readLibrary().history[0].updated).toBe(updated);

  const exported = JSON.stringify(readLibrary());
  localStorage.setItem("folio.library.v1", "");
  expect(importLibrary(exported)).toBe("imported");
  expect(readLibrary().version).toBe(1);
  expect(readLibrary().history[0].manga.recommendationTags).toEqual(tags);
});

it("rejects malformed optional tags on import without changing the Library", () => {
  const library = legacyLibrary();
  expect(importLibrary(JSON.stringify(library))).toBe("imported");
  const before = readLibrary();
  expect(
    importLibrary(
      JSON.stringify({
        ...library,
        bookmarks: [
          { ...manga, recommendationTags: [{ ...tags[0], group: "format" }] },
        ],
      }),
    ),
  ).toBe("invalid");
  expect(readLibrary()).toBe(before);
});

it("accepts a legacy theme and backfills genres on unchanged progress", () => {
  const legacy = legacyLibrary();
  legacy.history[0].manga = {
    ...manga,
    recommendationTags: [{ ...tags[0], group: "theme", name: "Martial Arts" }],
  };
  expect(importLibrary(JSON.stringify(legacy))).toBe("imported");

  updateReading({ ...entry, manga: { ...manga, recommendationTags: tags } });

  expect(readLibrary().history[0].manga.recommendationTags).toEqual(tags);
});

it("backfills synopsis on unchanged progress and saves words once per manga", () => {
  expect(importLibrary(JSON.stringify(legacyLibrary()))).toBe("imported");
  updateReading(entry, synopsis);
  updateReading(
    { ...entry, chapterId: "00000000-0000-4000-8000-000000000004" },
    synopsis,
  );

  const library = readLibrary();
  expect(library.synopses).toEqual({ [manga.id]: synopsis });
  expect(library.history.map(({ manga }) => manga)).toEqual([manga, manga]);
  expect(library.bookmarks).toEqual([manga]);

  const exported = JSON.stringify(library);
  localStorage.setItem("folio.library.v1", "");
  expect(importLibrary(exported)).toBe("imported");
  expect(readLibrary().synopses).toEqual({ [manga.id]: synopsis });
});

it("saves bookmark synopsis and rejects malformed summaries on import", () => {
  toggleBookmark(manga, synopsis);
  const previous = readLibrary();
  expect(previous.synopses).toEqual({ [manga.id]: synopsis });
  expect(
    importLibrary(
      JSON.stringify({
        ...previous,
        synopses: {
          [manga.id]: { ...synopsis, terms: [["dragon", -1]] },
        },
      }),
    ),
  ).toBe("invalid");
  expect(readLibrary()).toBe(previous);
  toggleBookmark(manga);
  expect(readLibrary().synopses).toBeUndefined();
});

it("reports session-only synopsis and still saves bookmarks when storage is tight", () => {
  let saved: string | null = null;
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, json: string) => {
      if (JSON.parse(json).synopses)
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      saved = json;
    },
  });
  const imported = { ...legacyLibrary(), synopses: { [manga.id]: synopsis } };

  expect(importLibrary(JSON.stringify(imported))).toBe("temporary");
  expect(
    JSON.parse(localStorage.getItem("folio.library.v1")!).bookmarks,
  ).toEqual([manga]);
  expect(readLibrary().synopses).toEqual({ [manga.id]: synopsis });
});
