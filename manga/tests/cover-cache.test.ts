import { expect, it, vi } from "vitest";
import { cacheCover, cachedCover } from "@/lib/mangadex/cover-cache";

it("streams cover bytes to the client and reuses the completed file on a later request", async () => {
  const original = new Response(new Uint8Array([1, 2, 3]), {
    headers: { "Content-Type": "image/jpeg" },
  });
  const image = await cacheCover("example-cover", {
    stream: original.body!,
    headers: original.headers,
  });
  expect(await cachedCover("example-cover")).toBeUndefined();
  expect([
    ...new Uint8Array(await new Response(image.stream).arrayBuffer()),
  ]).toEqual([1, 2, 3]);
  const hit = await cachedCover("example-cover");
  expect(hit?.headers.get("Content-Type")).toBe("image/jpeg");
  expect([
    ...new Uint8Array(await new Response(hit?.stream).arrayBuffer()),
  ]).toEqual([1, 2, 3]);
});

it("discards a stalled cache write while keeping the cover stream readable", async () => {
  vi.useFakeTimers();
  try {
    const original = new Response(new Uint8Array([1, 2, 3]), {
      headers: { "Content-Type": "image/jpeg" },
    });
    const image = await cacheCover("stalled-cover", {
      stream: original.body!,
      headers: original.headers,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect([
      ...new Uint8Array(await new Response(image.stream).arrayBuffer()),
    ]).toEqual([1, 2, 3]);
    expect(await cachedCover("stalled-cover")).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});
