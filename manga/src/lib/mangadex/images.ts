import { checkCover, checkManga, getChapter, parsedApi } from "./catalogue";
import { config } from "./config";
import { cacheCover, cachedCover } from "./cover-cache";
import { atHome, coverInput, pageInput, type Manifest } from "./schema";
import {
  cached,
  invalidate,
  isUpstreamError,
  UpstreamError,
} from "./transport";
import type { ReaderPages } from "./types";

const immutable = "public, max-age=31536000, immutable";
const safeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function manifestKey(id: string) {
  return "manifest:" + id;
}

async function manifestFor(id: string) {
  const chapter = await getChapter(id);
  if (chapter.external || chapter.unavailable) throw new UpstreamError(404);
  await checkManga(chapter.mangaId);
  return cached(manifestKey(chapter.id), config.ttl.atHome, () =>
    parsedApi(`/at-home/server/${chapter.id}?forcePort443=true`, atHome),
  );
}

export async function getReaderPages(id: string): Promise<ReaderPages> {
  const { chapter } = await manifestFor(id);
  const base = `/api/page/${id}/`;
  return {
    data: chapter.data.map((file) => `${base}data/${chapter.hash}/${file}`),
    "data-saver": chapter.dataSaver.map(
      (file) => `${base}data-saver/${chapter.hash}/${file}`,
    ),
  };
}

async function download(
  url: URL,
  report?: (success: boolean, status?: number) => void,
) {
  const start = performance.now();
  const isChapter = Boolean(report);
  const shouldReport =
    isChapter &&
    url.hostname !== "mangadex.org" &&
    !url.hostname.endsWith(".mangadex.org");
  let bytes = 0;
  let cacheHit = false;
  let finished = false;
  function finish(success: boolean, status?: number) {
    if (finished) return;
    finished = true;
    if (shouldReport) {
      void fetch("https://api.mangadex.network/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": config.userAgent,
        },
        body: JSON.stringify({
          url: url.href,
          success,
          cached: cacheHit,
          bytes,
          duration: Math.round(performance.now() - start),
        }),
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      })
        .then((response) => response.body?.cancel())
        .catch(() => {});
    }
    report?.(success, status);
  }

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": config.userAgent, Accept: "image/*" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    cacheHit = response.headers.get("X-Cache")?.startsWith("HIT") ?? false;
    const type =
      response.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
    if (!response.ok || !response.body || !safeTypes.has(type)) {
      void response.body?.cancel().catch(() => {});
      throw new UpstreamError(
        response.ok ? 502 : response.status,
        response.status === 429 ? 30 : undefined,
      );
    }
    const headers = new Headers({
      "Content-Type": type,
      "Cache-Control": immutable,
      "X-Content-Type-Options": "nosniff",
    });
    const length = response.headers.get("Content-Length");
    if (length && !response.headers.has("Content-Encoding"))
      headers.set("Content-Length", length);
    const reader = response.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const chunk = await reader.read();
          if (chunk.done) {
            finish(true);
            controller.close();
          } else {
            bytes += chunk.value.byteLength;
            controller.enqueue(chunk.value);
          }
        } catch (error) {
          finish(false);
          controller.error(error);
        }
      },
      async cancel() {
        finish(false);
        await reader.cancel().catch(() => {});
      },
    });
    return { stream, headers };
  } catch (error) {
    finish(false, isUpstreamError(error) ? error.status : undefined);
    throw error;
  }
}

type Download = Awaited<ReturnType<typeof download>>;
type Subscriber = {
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
};
const inFlight = new Map<string, Subscriber[]>();

// Join requests waiting for the same upstream headers. Once streaming starts,
// each branch applies backpressure, so a large chapter page stays bounded in memory.
function coalescedImage(key: string, load: () => Promise<Download>) {
  return new Promise<Response>((resolve, reject) => {
    const existing = inFlight.get(key);
    if (existing) {
      if (existing.length >= 16) reject(new UpstreamError(503, 2));
      else existing.push({ resolve, reject });
      return;
    }
    const subscribers: Subscriber[] = [{ resolve, reject }];
    inFlight.set(key, subscribers);
    void load().then(
      ({ stream, headers }) => {
        inFlight.delete(key);
        if (subscribers.length === 1) {
          resolve(new Response(stream, { headers }));
          return;
        }
        let writers = subscribers.map((subscriber) => {
          const branch = new TransformStream<Uint8Array>();
          subscriber.resolve(new Response(branch.readable, { headers }));
          return branch.writable.getWriter();
        });
        const reader = stream.getReader();
        void (async () => {
          try {
            while (writers.length) {
              const chunk = await reader.read();
              if (chunk.done) {
                await Promise.allSettled(
                  writers.map((writer) => writer.close()),
                );
                return;
              }
              const writes = await Promise.allSettled(
                writers.map((writer) => writer.write(chunk.value)),
              );
              writers = writers.filter(
                (_, index) => writes[index].status === "fulfilled",
              );
            }
            await reader.cancel();
          } catch (error) {
            await Promise.allSettled(
              writers.map((writer) => writer.abort(error)),
            );
            await reader.cancel().catch(() => {});
          }
        })();
      },
      (error) => {
        inFlight.delete(key);
        for (const subscriber of subscribers) subscriber.reject(error);
      },
    );
  });
}

export async function coverResponse(input: unknown) {
  const result = coverInput.safeParse(input);
  if (!result.success) throw new UpstreamError(400);
  const { id, size, file } = result.data;
  const canonicalId = id.toLowerCase();
  const key = `cover:${canonicalId}:${size}:${file}`;
  return coalescedImage(key, async () => {
    await checkCover(canonicalId, file);
    const local = await cachedCover(key);
    if (local) return local;
    const suffix = size === "original" ? "" : `.${size}.jpg`;
    const url = new URL(
      `https://uploads.mangadex.org/covers/${canonicalId}/${file}${suffix}`,
    );
    return cacheCover(key, await download(url));
  });
}

export async function pageResponse(input: unknown) {
  const result = pageInput.safeParse(input);
  if (!result.success) throw new UpstreamError(400);
  const { quality, hash, file } = result.data;
  const id = result.data.id.toLowerCase();
  function checkFile(manifest: Manifest) {
    const files =
      quality === "data" ? manifest.chapter.data : manifest.chapter.dataSaver;
    if (manifest.chapter.hash !== hash || !files.includes(file))
      throw new UpstreamError(404);
  }
  function attempt(manifest: Manifest) {
    const url = new URL(manifest.baseUrl);
    url.pathname = `${url.pathname.replace(/\/$/, "")}/${quality}/${hash}/${file}`;
    return download(url, (success, status) => {
      if (!success && status !== 429) invalidate(manifestKey(id), manifest);
    });
  }

  return coalescedImage(`page:${id}:${quality}:${hash}:${file}`, async () => {
    const manifest = await manifestFor(id);
    checkFile(manifest);
    try {
      return await attempt(manifest);
    } catch (error) {
      if (isUpstreamError(error) && error.status === 429) throw error;
      const fresh = await manifestFor(id);
      checkFile(fresh);
      return attempt(fresh);
    }
  });
}

export function imageError(error: unknown) {
  const status = isUpstreamError(error) ? error.status : 502;
  const publicStatus = [400, 404, 429, 503].includes(status) ? status : 502;
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (isUpstreamError(error) && error.retryAfter)
    headers.set("Retry-After", String(error.retryAfter));
  return new Response(null, { status: publicStatus, headers });
}
