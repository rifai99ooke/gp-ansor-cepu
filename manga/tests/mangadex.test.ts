import { config } from "@/lib/mangadex/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RequestGate,
  retryAfterMs,
  requestApi,
  resetTransport,
} from "@/lib/mangadex/transport";
import { buildListQuery, parseSearch } from "@/lib/mangadex/query";
import { atHomeBase, coverInput, pageInput } from "@/lib/mangadex/schema";
import {
  coverResponse,
  getTags,
  getTitle,
  getTitles,
  pageResponse,
} from "@/lib/mangadex";

const id = "810c5fd7-59bc-46f6-b336-4f766d09f3d1";
const other = "e900135b-8eba-4d29-85c9-db3d5ae885c7";
const doujinshi = "b13b2a48-c720-44a9-9c77-39c9979373fb";

afterEach(() => {
  resetTransport();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MangaDex query and identifiers", () => {
  it("always excludes the Doujinshi tag and keeps other tag exclusions", () => {
    expect(buildListQuery(parseSearch({})).getAll("excludedTags[]")).toEqual([
      doujinshi,
    ]);
    const query = buildListQuery(
      parseSearch({ exclude: [doujinshi.toUpperCase(), id] }),
    );
    expect(query.getAll("excludedTags[]")).toEqual([id, doujinshi]);
  });

  it("repeats query arrays and keeps offset + limit within the API ceiling", () => {
    const query = buildListQuery(
      parseSearch({ q: " test ", page: "9999", include: [id, other, id] }),
    );
    expect(query.getAll("includedTags[]")).toEqual([id, other]);
    expect(query.getAll("contentRating[]")).toEqual(config.ratings);
    expect(
      Number(query.get("limit")) + Number(query.get("offset")),
    ).toBeLessThanOrEqual(10_000);
    expect(query.get("order[relevance]")).toBe("desc");
    expect(query.get("title")).toBe("test");
  });

  it("discards invalid filters and bounds unknown page parameters", () => {
    expect(
      parseSearch({
        status: "bad",
        sort: "bad",
        page: "-1",
        include: "invalid",
      }),
    ).toMatchObject({
      status: "",
      sort: "popular",
      page: 1,
      include: [],
    });
  });

  it("restricts identifiers, size and quality to the supported route shapes", () => {
    expect(
      coverInput.safeParse({ id, file: "cover.jpg", size: "512" }).success,
    ).toBe(true);
    expect(
      coverInput.safeParse({ id, file: "../cover.jpg", size: "512" }).success,
    ).toBe(false);
    expect(
      coverInput.safeParse({ id, file: "cover.jpg", size: "2048" }).success,
    ).toBe(false);
    expect(
      pageInput.safeParse({
        id,
        quality: "original",
        hash: "a".repeat(32),
        file: "page.jpg",
      }).success,
    ).toBe(false);
  });

  it("allows HTTPS MangaDex nodes and rejects unrelated hosts or authority components", () => {
    expect(
      atHomeBase.safeParse("https://node.mangadex.network/token").success,
    ).toBe(true);
    for (const url of [
      "http://node.mangadex.network",
      "https://example.com",
      "https://mangadex.network.example.com",
      "https://node.mangadex.network:8443",
      "https://user@node.mangadex.network",
      "https://node.mangadex.network/token?x=1",
    ])
      expect(atHomeBase.safeParse(url).success).toBe(false);
  });

  it("rejects invalid proxy input before opening any upstream connection", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      coverResponse({ id, size: "512", file: "https://example.com/a.jpg" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pageResponse({ id, quality: "data", hash: "bad", file: "a.jpg" }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("MangaDex transport", () => {
  it("handles both standard and epoch retry headers", () => {
    const now = 1_700_000_000_000;
    expect(retryAfterMs(new Headers({ "Retry-After": "5" }), now)).toBe(5000);
    expect(
      retryAfterMs(
        new Headers({ "X-RateLimit-Retry-After": "1700000008" }),
        now,
      ),
    ).toBe(8000);
    expect(
      retryAfterMs(
        new Headers({ "Retry-After": new Date(now + 3000).toUTCString() }),
        now,
      ),
    ).toBe(3000);
  });

  it("paces requests and holds the 41st manifest for a full minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const gate = new RequestGate();
    const times: number[] = [];
    const all = Promise.all(
      Array.from({ length: 41 }, () =>
        gate.run(() => {
          times.push(Date.now());
          return Promise.resolve();
        }, true),
      ),
    );
    await vi.runAllTimersAsync();
    await all;
    expect(times).toHaveLength(41);
    expect(times.slice(0, 3)).toEqual([0, 250, 500]);
    expect(times[40]).toBe(60_000);
  });

  it("backs off after one 429 retry and suppresses traffic during the cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.spyOn(Math, "random").mockReturnValue(0);
    const mock = vi.fn(
      async () =>
        new Response(null, { status: 429, headers: { "Retry-After": "2" } }),
    );
    vi.stubGlobal("fetch", mock);
    const result = requestApi("/test").catch((error) => error);
    await vi.advanceTimersByTimeAsync(1999);
    expect(mock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatchObject({ status: 429 });
    await expect(requestApi("/other")).rejects.toMatchObject({ status: 429 });
    expect(mock).toHaveBeenCalledTimes(2);
  });
});

describe("MangaDex page streaming", () => {
  const hash = "a".repeat(32);
  const file = "m1-a.jpg";
  const paths = [
    "https://old.mangadex.network/token",
    "https://fresh.mangadex.network/token",
  ];

  function mockMangaDex(bases: string[]) {
    let lookups = 0;
    const mock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "api.mangadex.network")
        return new Response(null, { status: 204 });
      if (url.hostname === "old.mangadex.network")
        return new Response(null, { status: 403 });
      if (url.hostname === "fresh.mangadex.network") {
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "Content-Type": "image/jpeg", "X-Cache": "HIT" },
        });
      }
      if (url.pathname.startsWith("/at-home/")) {
        return Response.json({
          result: "ok",
          baseUrl: bases[lookups++],
          chapter: { hash, data: [file], dataSaver: [file] },
        });
      }
      if (url.pathname.startsWith("/chapter/")) {
        return Response.json({
          result: "ok",
          data: {
            id,
            attributes: {
              title: null,
              chapter: "1",
              volume: null,
              pages: 1,
              translatedLanguage: "en",
              externalUrl: null,
              readableAt: "",
            },
            relationships: [{ id: other, type: "manga" }],
          },
        });
      }
      if (url.pathname.startsWith("/manga/")) {
        return Response.json({
          result: "ok",
          data: {
            id: other,
            attributes: {
              title: { en: "Example" },
              altTitles: [],
              description: {},
              status: "ongoing",
              year: null,
              tags: [],
              availableTranslatedLanguages: ["en"],
              contentRating: "safe",
            },
            relationships: [],
          },
        });
      }
      throw new Error("Unexpected upstream URL");
    });
    vi.stubGlobal("fetch", mock);
    return mock;
  }

  it("rejects an untrusted manifest host before requesting image bytes", async () => {
    const fetchMock = mockMangaDex(["https://untrusted.example/"]);
    await expect(
      pageResponse({ id, quality: "data", hash, file }),
    ).rejects.toMatchObject({ status: 502 });
    expect(
      fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname),
    ).toEqual(["api.mangadex.org", "api.mangadex.org", "api.mangadex.org"]);
  });

  it("coalesces requests, refreshes an expired manifest once, and reports streamed bytes", async () => {
    const fetchMock = mockMangaDex(paths);
    const input = { id, quality: "data", hash, file };
    const responses = await Promise.all([
      pageResponse(input),
      pageResponse(input),
    ]);
    const bodies = await Promise.all(
      responses.map(async (response) => {
        expect(response.headers.get("cache-control")).toContain("immutable");
        return [...new Uint8Array(await response.arrayBuffer())];
      }),
    );
    expect(bodies).toEqual([
      [1, 2, 3],
      [1, 2, 3],
    ]);
    const calls = fetchMock.mock.calls;
    expect(
      calls.filter(([url]) => String(url).includes("/at-home/server/")),
    ).toHaveLength(2);
    expect(
      calls.filter(([url]) => String(url).startsWith(paths[1])),
    ).toHaveLength(1);
    const reports = calls.filter(([, init]) => init?.method === "POST");
    expect(reports.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      {
        url: `${paths[0]}/data/${hash}/${file}`,
        success: false,
        bytes: 0,
        cached: false,
        duration: expect.any(Number),
      },
      {
        url: `${paths[1]}/data/${hash}/${file}`,
        success: true,
        bytes: 3,
        cached: true,
        duration: expect.any(Number),
      },
    ]);
    for (const [, init] of calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get("User-Agent")).toBe(config.userAgent);
      expect(headers.has("Via")).toBe(false);
    }
    for (const [, init] of reports)
      expect(new Headers(init?.headers).get("Content-Type")).toBe(
        "application/json",
      );
  });
});

describe("MangaDex catalog edition policy", () => {
  const doujinshiTag = {
    id: doujinshi,
    attributes: { name: { en: "Doujinshi" }, group: "format" },
  };
  const actionTag = {
    id,
    attributes: { name: { en: "Action" }, group: "genre" },
  };
  function title(id: string, tags: (typeof doujinshiTag)[], engtl?: string) {
    return {
      id,
      attributes: {
        title: { en: "Example" },
        altTitles: [],
        description: {},
        status: "ongoing",
        year: null,
        tags,
        availableTranslatedLanguages: ["en"],
        contentRating: config.ratings[0],
        links: engtl ? { engtl } : null,
      },
      relationships: [],
    };
  }

  it("filters Doujinshi in lists and tag pickers and rejects a direct detail request", async () => {
    const hidden = title(other, [doujinshiTag]);
    const visible = title(id, [actionTag]);
    const mock = vi.fn<typeof fetch>(async (input) => {
      const { pathname } = new URL(String(input));
      if (pathname === "/manga/tag")
        return Response.json({ result: "ok", data: [doujinshiTag, actionTag] });
      if (pathname === "/manga")
        return Response.json({
          result: "ok",
          total: 2,
          data: [hidden, visible],
        });
      return Response.json({ result: "ok", data: hidden });
    });
    vi.stubGlobal("fetch", mock);

    expect(
      await getTitles(parseSearch({ include: doujinshi.toUpperCase() })),
    ).toEqual({ items: [], total: 0 });
    expect(mock).not.toHaveBeenCalled();
    expect(
      (await getTitles(parseSearch({}))).items.map((item) => item.id),
    ).toEqual([id]);
    expect((await getTags()).map((tag) => tag.id)).toEqual([id]);
    await expect(getTitle(other)).rejects.toMatchObject({ status: 404 });
  });

  it("exposes the official English edition only when the recorded link is HTTPS", async () => {
    const official = "https://mangaplus.shueisha.co.jp/titles/100037";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) =>
        Response.json({
          result: "ok",
          data: String(input).includes(id)
            ? title(id, [], official)
            : title(other, [], "javascript:alert(1)"),
        }),
      ),
    );
    expect(await getTitle(id)).toMatchObject({ officialEdition: official });
    expect(await getTitle(other)).toMatchObject({ officialEdition: null });
  });
});
