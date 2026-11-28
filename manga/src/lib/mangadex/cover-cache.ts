import { randomUUID } from "node:crypto";
import { createReadStream, rmSync } from "node:fs";
import { mkdtemp, open, stat, unlink, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

type Entry = { path: string; size: number; headers: Headers };
type ImageStream = { stream: ReadableStream<Uint8Array>; headers: Headers };

const maxFile = 1024 * 1024;
const maxBytes = 64 * maxFile;
const maxEntries = 750;
const maxWriters = 24;
const streamTimeout = 10_000;
const entries = new Map<string, Entry>();
let totalBytes = 0;
let activeWriters = 0;
let directory: Promise<string | null> | undefined;

function cacheDirectory() {
  return (directory ??= mkdtemp(join(tmpdir(), "folio-covers-"))
    .then((path) => {
      process.once("exit", () => {
        try {
          rmSync(path, { force: true, recursive: true });
        } catch {}
      });
      return path;
    })
    .catch(() => null));
}

export async function cachedCover(
  key: string,
): Promise<ImageStream | undefined> {
  const entry = entries.get(key);
  if (!entry) return;
  const file = await stat(entry.path).catch(() => null);
  if (entries.get(key) === entry) {
    if (file) {
      entries.delete(key);
      entries.set(key, entry);
    } else remove(key, entry);
  }
  if (!file) return;
  const stream = Readable.toWeb(
    createReadStream(entry.path, {
      signal: AbortSignal.timeout(streamTimeout),
    }),
  ) as ReadableStream<Uint8Array>;
  return { stream, headers: new Headers(entry.headers) };
}

function insert(key: string, entry: Entry) {
  const previous = entries.get(key);
  if (previous) remove(key, previous);
  entries.set(key, entry);
  totalBytes += entry.size;
  while (entries.size > maxEntries || totalBytes > maxBytes) {
    const oldest = entries.entries().next().value;
    if (!oldest) break;
    remove(...oldest);
  }
}

function remove(key: string, entry: Entry) {
  entries.delete(key);
  totalBytes -= entry.size;
  void unlink(entry.path).catch(() => {});
}

export async function cacheCover(
  key: string,
  image: ImageStream,
): Promise<ImageStream> {
  if (
    activeWriters >= maxWriters ||
    Number(image.headers.get("Content-Length")) > maxFile
  )
    return image;
  activeWriters++;
  const dir = await cacheDirectory();
  const path = dir ? join(dir, randomUUID()) : "";
  let file: FileHandle | null = path
    ? await open(path, "wx", 0o600).catch(() => null)
    : null;
  if (!file) {
    activeWriters--;
    return image;
  }

  const reader = image.stream.getReader();
  let size = 0;
  async function finish(complete: boolean) {
    clearTimeout(timer);
    const handle = file;
    file = null;
    if (!handle) return;
    activeWriters--;
    try {
      await handle.close();
      if (complete && size > 0) {
        insert(key, { path, size, headers: image.headers });
        return;
      }
    } catch {}
    await unlink(path).catch(() => {});
  }

  const timer = setTimeout(() => {
    void finish(false);
  }, streamTimeout);
  timer.unref();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          await finish(true);
          controller.close();
          return;
        }
        if (file) {
          size += chunk.value.byteLength;
          try {
            if (
              size > maxFile ||
              (await file.write(chunk.value)).bytesWritten !==
                chunk.value.byteLength
            )
              await finish(false);
          } catch {
            await finish(false);
          }
        }
        controller.enqueue(chunk.value);
      } catch (error) {
        await finish(false);
        controller.error(error);
      }
    },
    async cancel() {
      await reader.cancel().catch(() => {});
      await finish(false);
    },
  });
  return { stream, headers: image.headers };
}
