import { expect, test } from "@playwright/test";
import type {
  RecommendationCandidate,
  RecommendationCandidates,
} from "../src/lib/mangadex/types";

const endpoint = "/api/catalogue/recommendations";

test("home shows diverse daily picks and personalizes from a legacy Library in the browser", async ({
  page,
  request,
  baseURL,
}) => {
  const response = await request.get(endpoint);
  expect(response.ok()).toBe(true);
  const { candidates }: { candidates: RecommendationCandidate[] } =
    await response.json();
  expect(candidates.length).toBeGreaterThanOrEqual(12);
  const seed = candidates.find(
    (title) =>
      title.tags.length &&
      candidates.some(
        (other) =>
          other.id !== title.id &&
          other.tags.some((tag) =>
            title.tags.some((source) => source.id === tag.id),
          ),
      ),
  )!;

  const origins = new Set<string>();
  const candidateRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (["http:", "https:"].includes(url.protocol)) origins.add(url.origin);
    if (url.pathname === endpoint) candidateRequests.push(url.search);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const recommended = page.getByRole("region", { name: "Recommended" });
  const cards = recommended.locator(".cover-card");
  const popular = page.locator(".shelf").filter({
    has: page.getByRole("heading", { name: "Popular manga", exact: true }),
  });
  await expect(cards).toHaveCount(12);
  expect(
    await cards.evaluateAll(
      (links) =>
        new Set(links.map((link) => link.getBoundingClientRect().top)).size,
    ),
  ).toBe(2);
  await expect(
    recommended.getByText("Daily pick", { exact: true }),
  ).toHaveCount(12);
  await expect(popular.locator(".cover-card")).toHaveCount(6);
  const recommendedUrls = await cards.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")),
  );
  const popularUrls = await popular
    .locator(".cover-card")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(new Set(recommendedUrls).size).toBe(12);
  const latestUrls = await page
    .locator(".latest-shelf .cover-card")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(latestUrls).toHaveLength(18);
  const spotlight = page.getByRole("region", { name: "Featured manga" });
  const spotlightLink = spotlight.getByRole("link", { name: "View manga" });
  const nextSpotlight = spotlight.getByRole("button", {
    name: "Next featured manga",
  });
  const spotlightUrls = new Set<string | null>();
  for (let slide = 0; slide < 15; slide++) {
    const href = (await spotlightLink.getAttribute("href"))!;
    spotlightUrls.add(href);
    await nextSpotlight.click();
    await expect(spotlightLink).not.toHaveAttribute("href", href);
  }
  expect(spotlightUrls.size).toBe(15);
  const otherShelves = new Set([
    ...popularUrls,
    ...latestUrls,
    ...spotlightUrls,
  ]);
  expect(recommendedUrls.filter((url) => otherShelves.has(url))).toEqual([]);
  expect(
    await recommended.evaluate(
      (node) => node.nextElementSibling?.querySelector("h2")?.textContent,
    ),
  ).toBe("Popular manga");

  await page.evaluate((seed) => {
    const { id, title, cover, coverLarge, year, status } = seed;
    const legacyCard = { id, title, cover, coverLarge, year, status };
    localStorage.setItem(
      "folio.library.v1",
      JSON.stringify({
        version: 1,
        bookmarks: [legacyCard],
        history: [],
        settings: {
          mode: "vertical",
          direction: "ltr",
          fit: "width",
          quality: "data",
        },
        theme: "light",
      }),
    );
    window.dispatchEvent(new Event("folio:library"));
  }, seed);
  await expect(
    recommended
      .getByText(`Similar to ${seed.title} ·`, { exact: false })
      .first(),
  ).toBeVisible();
  await expect(recommended.locator(`a[href="/manga/${seed.id}"]`)).toHaveCount(
    0,
  );
  await expect(cards).toHaveCount(12);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(recommended.locator(".cover-card:visible")).toHaveCount(6);
  expect(
    await recommended
      .locator(".cover-grid")
      .evaluate(
        (grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(2);
  expect(candidateRequests).toEqual([""]);
  expect([...origins]).toEqual([new URL(baseURL!).origin]);
});

test("home shelves stay usable when recommendation candidates are unavailable", async ({
  page,
}) => {
  await page.route("**/api/catalogue/recommendations", (route) =>
    route.fulfill({ status: 502, json: { error: 502 } }),
  );
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Recommended" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "Popular manga", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Latest updates", exact: true }),
  ).toBeVisible();
});

test("uses a locally stored synopsis for a title outside the public candidates", async ({
  page,
}) => {
  const savedId = "5c62d4aa-8331-45bc-bace-000000000100";
  const matchId = "5c62d4aa-8331-45bc-bace-000000000101";
  const saved = {
    id: savedId,
    title: "Saved dragon story",
    cover: null,
    coverLarge: null,
    year: null,
    status: "ongoing" as const,
  };
  const synopsis = {
    language: "en",
    analyzerVersion: 1,
    terms: [
      ["dragon", 2],
      ["knight", 1],
    ],
  } satisfies NonNullable<RecommendationCandidate["synopsisFeatures"]>;
  const payload: RecommendationCandidates = {
    model: {
      version: "fixture",
      language: "en",
      analyzerVersion: 1,
      tagIdf: {},
      synopsisIdf: { dragon: 2, knight: 2 },
    },
    candidates: [
      {
        ...saved,
        id: matchId,
        title: "Similar premise",
        tags: [],
        popularityRank: 1,
        synopsisFeatures: synopsis,
      },
    ],
  };
  const requests: string[] = [];
  await page.route("**" + endpoint, (route) => {
    requests.push(new URL(route.request().url()).search);
    return route.fulfill({ json: payload });
  });
  await page.goto("/library");
  await page.locator('input[type="file"]').setInputFiles({
    name: "folio-library.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        bookmarks: [saved],
        history: [],
        synopses: { [savedId]: synopsis },
        settings: {
          mode: "vertical",
          direction: "ltr",
          fit: "width",
          quality: "data",
        },
        theme: "light",
      }),
    ),
  });
  await expect(page.getByRole("status")).toHaveText("Library imported.");
  await page.locator(".wordmark").click();

  const recommended = page.getByRole("region", { name: "Recommended" });
  const match = recommended.locator(`a[href="/manga/${matchId}"]`);
  await expect(match).toContainText("Synopsis similar to Saved dragon story");
  expect(requests).toEqual([""]);
});

test("desktop shows eight matching and four exploration cards while mobile keeps four and two", async ({
  page,
}) => {
  const fantasy = {
    id: "cdc58593-87dd-415e-bbc0-2ec27bf404cc",
    name: "Fantasy",
    group: "genre",
  } as const;
  const makeCandidate = (index: number): RecommendationCandidate => ({
    id: `5c62d4aa-8331-45bc-bace-${String(index).padStart(12, "0")}`,
    title: `Test title ${index}`,
    cover: null,
    coverLarge: null,
    year: null,
    status: "ongoing",
    tags: index < 8 ? [fantasy] : [],
    popularityRank: index + 1,
  });
  const saved = { ...makeCandidate(99), recommendationTags: [fantasy] };
  await page.addInitScript((bookmark) => {
    localStorage.setItem(
      "folio.library.v1",
      JSON.stringify({
        version: 1,
        bookmarks: [bookmark],
        history: [],
        settings: {
          mode: "vertical",
          direction: "ltr",
          fit: "width",
          quality: "data",
        },
        theme: "light",
      }),
    );
  }, saved);
  await page.route("**" + endpoint, (route) =>
    route.fulfill({
      json: {
        candidates: Array.from({ length: 12 }, (_, index) =>
          makeCandidate(index),
        ),
      },
    }),
  );
  await page.goto("/");
  const recommended = page.getByRole("region", { name: "Recommended" });
  const matching = recommended.getByText(/^Similar to Test title 99/);
  const exploration = recommended.getByText("Explore another genre", {
    exact: true,
  });

  await expect(matching).toHaveCount(8);
  await expect(exploration).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(matching).toHaveCount(4);
  await expect(exploration).toHaveCount(2);
});
