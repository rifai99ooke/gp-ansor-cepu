import { expect, test } from "@playwright/test";

const id = (n: number) =>
  `5c62d4aa-8331-45bc-bace-${String(n).padStart(12, "0")}`;

test("imports a large version 1 backup and restores the exported Library", async ({
  page,
  browser,
  baseURL,
}) => {
  const manga = {
    id: id(1_000),
    title: "Long running manga",
    cover: null,
    coverLarge: null,
    year: null,
    status: "ongoing",
    recommendationTags: Array.from({ length: 25 }, (_, i) => ({
      id: id(2_000 + i),
      name: `Recommendation genre ${i + 1}`,
      group: "genre",
    })),
  };
  const history = Array.from({ length: 500 }, (_, i) => ({
    manga,
    chapterId: id(i + 1),
    chapterLabel: `Chapter ${i + 1}`,
    page: 3,
    total: 20,
    updated: i + 1,
  }));
  const backup = Buffer.from(
    JSON.stringify(
      {
        version: 1,
        bookmarks: [],
        history,
        settings: {
          mode: "vertical",
          direction: "ltr",
          fit: "width",
          quality: "data",
        },
        theme: "light",
      },
      null,
      2,
    ),
  );
  expect(backup.length).toBeGreaterThan(2_000_000);

  await page.goto("/library");
  await page.locator('input[type="file"]').setInputFiles({
    name: "legacy.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await expect(page.getByRole("status")).toHaveText("Library imported.");
  await expect(page.locator(".library-row")).toHaveCount(500);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const path = await (await download).path();
  const fresh = await browser.newContext({ baseURL });
  try {
    const restored = await fresh.newPage();
    await restored.goto("/library");
    await restored.locator('input[type="file"]').setInputFiles(path);
    await expect(restored.getByRole("status")).toHaveText("Library imported.");
    await expect(restored.locator(".library-row")).toHaveCount(500);
  } finally {
    await fresh.close();
  }
});
