import { expect, test, type Page } from "@playwright/test";

const name = "The Ghostly Doctor";
const mangaId = "e900135b-8eba-4d29-85c9-db3d5ae885c7";
const mangaUrl = "/manga/" + mangaId;

function sameOriginRequests(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const others = new Set<string>();
  page.on("request", (request) => {
    const requested = new URL(request.url());
    if (
      ["http:", "https:"].includes(requested.protocol) &&
      requested.origin !== origin
    )
      others.add(requested.origin);
  });
  return others;
}

async function openSettings(page: Page) {
  const restore = page.getByRole("button", { name: "Show reader controls" });
  if (await restore.isVisible()) await restore.click();
  const summary = page.locator(".reader-menu summary");
  if (!(await page.getByLabel("Layout").isVisible())) await summary.click();
}

async function imageLoaded(page: Page, name: string) {
  const image = page.getByRole("img", { name, exact: true });
  await expect(image).toHaveClass("page-loaded");
  const src = new URL((await image.getAttribute("src"))!, page.url());
  expect(src.origin).toBe(new URL(page.url()).origin);
  expect(src.pathname).toMatch(/^\/api\/page\//);
  expect(
    await image.evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
}

test("live catalog, detail, reader controls, progress and library stay on origin", async ({
  page,
  baseURL,
}) => {
  const others = sameOriginRequests(page, baseURL!);
  await page.goto("/");
  const spotlight = page.getByRole("region", { name: "Featured manga" });
  await expect(spotlight.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(spotlight.locator(".spotlight-synopsis")).not.toBeEmpty();
  await expect(
    spotlight.getByRole("link", { name: "View manga" }),
  ).toHaveAttribute("href", /^\/manga\//);
  await expect(
    page.getByRole("heading", { name: "Popular manga" }),
  ).toBeVisible();
  await expect(page.locator(".shelf .cover img").first()).toBeVisible();
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const manga = page.locator(`a[href="${mangaUrl}"]`).first();
  await expect(manga).toBeVisible();
  await manga.click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.locator("meta[property='og:image']")).toHaveAttribute(
    "content",
    /\/api\/cover\//,
  );
  const cover = page.locator(".detail-cover img");
  await expect
    .poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Save to library" }).click();
  await expect(
    page.getByRole("button", { name: "Saved to library" }),
  ).toHaveAttribute("aria-pressed", "true");
  const savedSynopsis = await page.evaluate(
    (id) =>
      JSON.parse(localStorage.getItem("folio.library.v1")!).synopses?.[id],
    mangaId,
  );
  expect(savedSynopsis?.terms.length).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Chapters" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start reading" })).toBeVisible();
  await page.getByRole("button", { name: "Newest first" }).click();
  await page
    .locator(
      '.chapter-list a[href="/read/810c5fd7-59bc-46f6-b336-4f766d09f3d1"]',
    )
    .click();
  await expect(page.locator(".reader-heading")).toContainText("Scanlation by");
  await expect(page.locator(".reader-shell")).toHaveAttribute(
    "data-mode",
    "vertical",
  );
  await imageLoaded(page, "Page 1");
  const readerUrl = page.url();
  await openSettings(page);
  await page.getByLabel("Layout").selectOption("single");
  await expect(page.locator(".reader-spread img")).toHaveCount(1);
  await page.getByLabel("Image quality").selectOption("data-saver");
  await expect(page.locator(".reader-spread img")).toHaveAttribute(
    "src",
    /\/data-saver\//,
  );
  await imageLoaded(page, "Page 1");
  await page.getByLabel("Layout").selectOption("double");
  await page.getByLabel("Reading direction").selectOption("rtl");
  await page.getByLabel("Page fit").selectOption("height");
  await expect(page.locator(".reader-spread img")).toHaveCount(2);
  await expect(page.locator(".reader-canvas")).toHaveAttribute(
    "data-direction",
    "rtl",
  );
  await page.locator(".reader-menu summary").click();
  await page.locator(".reader-canvas").press("ArrowLeft");
  await expect(page.locator(".page-count")).toHaveText("3 / 4");
  await page.locator(".reader-canvas").press("Space");
  await expect(
    page.getByRole("heading", { name: "End of chapter" }),
  ).toBeVisible();
  await expect(
    page.locator(".end-of-chapter").getByRole("link", { name: "Next chapter" }),
  ).toBeVisible();
  await page.goto(readerUrl);
  await expect(page.locator(".reader-shell")).toHaveAttribute(
    "data-mode",
    "double",
  );
  await expect(page.locator(".page-count")).toHaveText("4 / 4");
  await page.goto("/library");
  await expect(page.locator(".library-row")).toHaveCount(2);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("folio.library.v1")!),
  );
  expect(stored.bookmarks[0].recommendationTags.length).toBeGreaterThan(0);
  expect(stored.history[0].manga.recommendationTags).toEqual(
    stored.bookmarks[0].recommendationTags,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await download;
  const path = await file.path();
  await page
    .getByRole("button", { name: "Remove bookmark", exact: true })
    .click();
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByRole("status")).toHaveText("Library imported.");
  await expect(page.locator(".library-row")).toHaveCount(2);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Continue reading" }),
  ).toBeVisible();
  expect([...others]).toEqual([]);
});

test.describe("mobile reader", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test("loads all three layouts and advances using tap zones and swipe", async ({
    page,
    baseURL,
  }) => {
    const others = sameOriginRequests(page, baseURL!);
    await page.goto(mangaUrl);
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Start reading" }).tap();
    await imageLoaded(page, "Page 1");
    await openSettings(page);
    await page.getByLabel("Layout").selectOption("double");
    await expect(page.locator(".reader-spread img")).toHaveCount(2);
    await page.getByLabel("Layout").selectOption("single");
    await page.locator(".reader-menu summary").tap();
    await page.touchscreen.tap(353, 332);
    await imageLoaded(page, "Page 2");
    await expect
      .poll(() =>
        page.evaluate(
          (id) =>
            JSON.parse(localStorage.getItem("folio.library.v1") || "{}")
              .synopses?.[id]?.terms.length ?? 0,
          mangaId,
        ),
      )
      .toBeGreaterThan(0);

    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 310, y: 430 }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: 180, y: 433 }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: 77, y: 435 }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await imageLoaded(page, "Page 3");
    await page.touchscreen.tap(192, 319);
    await expect(
      page.getByRole("button", { name: "Show reader controls" }),
    ).toBeVisible();
    expect([...others]).toEqual([]);
  });
});

test("rejects malformed route requests and serves a same-origin manifest", async ({
  request,
}) => {
  const chapter = "810c5fd7-59bc-46f6-b336-4f766d09f3d1";
  const manifest = await request.get(`/api/catalogue/reader/${chapter}`);
  expect(manifest.ok()).toBe(true);
  const { data } = await manifest.json();
  expect(data[0]).toMatch(/^\/api\/page\//);
  const response = await request.get(data[0]);
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toContain("immutable");
  expect(response.headers()["content-type"]).toMatch(/^image\//);
  expect(
    (await request.get(data[0] + "?url=https%3A%2F%2Fexample.com")).status(),
  ).toBe(400);
  expect((await request.get(`/api/cover/${mangaId}/999/a.jpg`)).status()).toBe(
    400,
  );
  expect((await request.head(data[0])).status()).toBe(405);
});

test("Discover includes search, filters, pagination and legacy links", async ({
  page,
  request,
}) => {
  const legacy = await request.get("/search?q=Ghostly&sort=popular&page=2", {
    maxRedirects: 0,
  });
  expect(legacy.status()).toBe(308);
  expect(legacy.headers().location).toBe("/?q=Ghostly&sort=popular&page=2");
  await page.goto("/search");
  await expect(page).toHaveURL(/\/$/);
  const actions = page.locator(".header-actions");
  await expect(actions.getByRole("searchbox")).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(1);
  const libraryLink = actions.getByRole("link", { name: "Library" });
  await expect(libraryLink).toHaveAttribute("href", "/library");
  await expect(libraryLink).toHaveText("");
  await expect(
    actions.getByRole("button", { name: "Change color theme" }),
  ).toBeVisible();
  await expect(
    page
      .locator(".site-header")
      .getByRole("link", { name: "Discover", exact: true }),
  ).toHaveCount(0);
  const spotlight = page.getByRole("region", { name: "Featured manga" });
  await expect(spotlight.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(spotlight.locator(".spotlight-synopsis")).not.toBeEmpty();
  await expect(
    spotlight.getByRole("link", { name: "View manga" }),
  ).toHaveAttribute("href", /^\/manga\//);
  await page.getByRole("searchbox").fill(name);
  await expect(page).toHaveURL(/\/\?q=The\+Ghostly\+Doctor/);
  await expect(spotlight).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /Results for/ }),
  ).toBeVisible();
  await page.locator(".search-filters > summary").click();
  await page.getByLabel("Status").selectOption("completed");
  const include = page.locator(".tag-filters details").first();
  await include.locator("summary").click();
  await include.getByLabel("Action", { exact: true }).check();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/status=completed/);
  await expect(page).toHaveURL(/include=391b0423-d847-456f-aff0-8b0cfc03066b/);
  await expect(page.locator(`a[href="${mangaUrl}"]`)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("searchbox")).toHaveValue(name);
  await page.locator(".search-filters > summary").click();
  await expect(page.getByLabel("Status")).toHaveValue("completed");
  await page.locator(".wordmark").click();
  const popular = page
    .locator(".shelf")
    .filter({ has: page.getByRole("heading", { name: "Popular manga" }) });
  await popular.getByRole("link", { name: "View all" }).click();
  await expect(page).toHaveURL(/\/\?sort=popular$/);
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(page).toHaveURL(/\/\?sort=popular&page=2$/);

  await libraryLink.click();
  await expect(page).toHaveURL(/\/library$/);
  const headerSearch = actions.getByRole("searchbox");
  await headerSearch.fill(name);
  await expect(page).toHaveURL(/\/\?q=The\+Ghostly\+Doctor$/);
  await expect(
    page.getByRole("heading", { name: /Results for/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/library$/);
  await expect(headerSearch).toHaveValue("");
});

test("the reader retries a failed page inline", async ({ page }) => {
  let allowImage = false;
  await page.route(/\/api\/page\/.*\/m1-[^/]+\.jpg$/, (route) =>
    allowImage ? route.continue() : route.abort("failed"),
  );
  await page.goto("/read/810c5fd7-59bc-46f6-b336-4f766d09f3d1");
  await expect(page.getByText("Page 1 couldn’t load.")).toBeVisible();
  allowImage = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await imageLoaded(page, "Page 1");
});

test("popular spotlight rotates all 15 titles with two arrow buttons", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/?sort=updated");
  const spotlight = page.getByRole("region", { name: "Featured manga" });
  const current = spotlight.getByRole("link", { name: "View manga" });
  const controls = spotlight.getByRole("group", {
    name: "Featured manga controls",
  });
  const previous = controls.getByRole("button", {
    name: "Previous featured manga",
  });
  const next = controls.getByRole("button", { name: "Next featured manga" });

  await expect(controls.getByRole("button")).toHaveCount(2);
  await expect(controls).toHaveText("");
  for (const arrow of [previous, next]) {
    await expect(arrow).toHaveCSS("background-color", "rgb(36, 34, 32)");
    await expect(arrow).toHaveCSS("border-top-color", "rgb(125, 119, 112)");
  }
  await previous.hover();
  await expect(previous).toHaveCSS("background-color", "rgb(51, 48, 46)");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
  const first = (await current.getAttribute("href"))!;
  await page.clock.runFor(5_000);
  await expect(current).toHaveAttribute("href", first);
  await page.mouse.move(0, 0);
  await expect(spotlight.locator(".spotlight-heading h2")).toHaveAttribute(
    "aria-live",
    "off",
  );
  await page.clock.runFor(4999);
  await expect(current).toHaveAttribute("href", first);
  await page.clock.runFor(1);
  await expect(current).not.toHaveAttribute("href", first);
  const second = (await current.getAttribute("href"))!;
  const cover = spotlight.locator(".spotlight-cover");
  await expect(cover.locator(".spotlight-art")).toHaveCount(2);
  await expect(cover.locator(".spotlight-art[data-fading]")).toHaveCSS(
    "animation-name",
    "spotlight-fade-in",
  );

  await next.focus();
  await expect(spotlight.locator(".spotlight-heading h2")).toHaveAttribute(
    "aria-live",
    "polite",
  );
  await page.clock.runFor(15_000);
  await expect(current).toHaveAttribute("href", second);

  const titles = new Set([first, second]);
  let href = second;
  for (let slide = 3; slide <= 15; slide++) {
    await next.dispatchEvent("click");
    await expect(current).not.toHaveAttribute("href", href);
    href = (await current.getAttribute("href"))!;
    titles.add(href);
  }
  expect(titles.size).toBe(15);
  await next.dispatchEvent("click");
  await expect(current).toHaveAttribute("href", first);
  await previous.dispatchEvent("click");
  await expect(current).toHaveAttribute("href", href);
  await expect(page.locator(".site-header")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
});
