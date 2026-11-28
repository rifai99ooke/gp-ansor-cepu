import { config } from "./config";

export class UpstreamError extends Error {
  constructor(
    public status: number,
    public retryAfter?: number,
  ) {
    super("MangaDex request failed");
    this.name = "MangaDexUpstreamError";
  }
}

export function isUpstreamError(error: unknown): error is UpstreamError {
  return (
    error instanceof Error &&
    error.name === "MangaDexUpstreamError" &&
    "status" in error
  );
}

type Job = { manifest: boolean; start: () => void };
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class RequestGate {
  private queue: Job[] = [];
  private manifests: number[] = [];
  private next = 0;
  private timer?: ReturnType<typeof setTimeout>;

  run<T>(task: () => Promise<T>, manifest = false): Promise<T> {
    if (this.queue.length >= 80)
      return Promise.reject(new UpstreamError(503, 5));
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        manifest,
        start: () => {
          void task().then(resolve, reject);
        },
      });
      this.schedule();
    });
  }

  private schedule() {
    clearTimeout(this.timer);
    if (!this.queue.length) return;
    const now = Date.now();
    while (this.manifests.length && this.manifests[0] <= now - 60_000)
      this.manifests.shift();
    const index = this.queue.findIndex(
      ({ manifest }) => !manifest || this.manifests.length < 40,
    );
    if (index === -1 || this.next > now) {
      const time =
        index === -1
          ? Math.max(this.next, this.manifests[0] + 60_000)
          : this.next;
      this.timer = setTimeout(() => this.schedule(), time - now);
      return;
    }
    const [job] = this.queue.splice(index, 1);
    this.next = now + 250;
    if (job.manifest) this.manifests.push(now);
    job.start();
    this.schedule();
  }
}

export function retryAfterMs(headers: Headers, now = Date.now()) {
  const standard = headers.get("Retry-After");
  const specific = headers.get("X-RateLimit-Retry-After");
  const parse = (value: string | null, epoch: boolean) => {
    if (!value) return 0;
    const number = Number(value);
    if (Number.isFinite(number))
      return epoch && number > 1_000_000_000
        ? number * 1000 - now
        : number * 1000;
    return Date.parse(value) - now || 0;
  };
  return Math.max(0, parse(standard, false), parse(specific, true));
}

type Entry = { expires: number; value: unknown };
const processState = globalThis as typeof globalThis & {
  folioMangaDexTransport?: {
    gate: RequestGate;
    blockedUntil: number;
    consecutiveLimits: number;
    limitSequence: number;
    probe: boolean;
    cache: Map<string, Entry>;
    pending: Map<string, Promise<unknown>>;
  };
};
const state = (processState.folioMangaDexTransport ??= {
  gate: new RequestGate(),
  blockedUntil: 0,
  consecutiveLimits: 0,
  limitSequence: 0,
  probe: false,
  cache: new Map(),
  pending: new Map(),
});

function currentCooldown() {
  const remaining = state.blockedUntil - Date.now();
  return Math.max(1, Math.ceil(remaining / 1000));
}

export async function requestApi(path: string): Promise<unknown> {
  if (state.blockedUntil > Date.now() || state.probe)
    throw new UpstreamError(429, currentCooldown());
  const url = new URL("https://api.mangadex.org" + path);
  let ownsProbe = false;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await state.gate.run(async () => {
          if (state.blockedUntil > Date.now() || (state.probe && !ownsProbe)) {
            throw new UpstreamError(429, currentCooldown());
          }
          const response = await fetch(url, {
            headers: {
              "User-Agent": config.userAgent,
              Accept: "application/json",
            },
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(10_000),
          });
          if (response.status === 429) {
            state.consecutiveLimits++;
            const backoff = Math.min(
              60_000,
              1000 * 2 ** Math.min(state.consecutiveLimits - 1, 6),
            );
            const wait =
              Math.max(backoff, retryAfterMs(response.headers)) +
              Math.random() * 250;
            state.blockedUntil = Math.max(
              state.blockedUntil,
              Date.now() + wait,
            );
            void response.body?.cancel().catch(() => {});
            throw new RateLimit(wait, ++state.limitSequence);
          }
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            throw new UpstreamError(response.status);
          }
          const data: unknown = await response.json();
          if (Date.now() >= state.blockedUntil) state.consecutiveLimits = 0;
          return data;
        }, path.startsWith("/at-home/server/"));
      } catch (error) {
        if (error instanceof RateLimit) {
          if (state.probe || error.wait > 4000 || attempt === 2) throw error;
          ownsProbe = state.probe = true;
          await delay(Math.ceil(error.wait));
          if (error.sequence !== state.limitSequence) throw error;
          continue;
        }
        const transient =
          error instanceof TypeError ||
          (error instanceof DOMException && error.name === "TimeoutError") ||
          (error instanceof UpstreamError &&
            error.status >= 500 &&
            !error.retryAfter);
        if (!transient || attempt === 2) throw error;
        await delay(250 * 2 ** attempt + Math.random() * 150);
      }
    }
    throw new UpstreamError(502);
  } finally {
    if (ownsProbe) state.probe = false;
  }
}

class RateLimit extends UpstreamError {
  constructor(
    public wait: number,
    public sequence: number,
  ) {
    super(429, Math.ceil(wait / 1000));
  }
}

const { cache, pending } = state;

export function invalidate(key: string, previous: unknown) {
  if (cache.get(key)?.value === previous) cache.delete(key);
}

export async function cached<T>(
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<T> {
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) {
    cache.delete(key);
    cache.set(key, entry);
    return entry.value as T;
  }
  const running = pending.get(key);
  if (running) return running as Promise<T>;
  const request = load().then((value) => {
    if (cache.size >= 1200) cache.delete(cache.keys().next().value!);
    cache.set(key, { value, expires: Date.now() + ttl });
    return value;
  });
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}

export function resetTransport() {
  cache.clear();
  pending.clear();
  state.gate = new RequestGate();
  state.blockedUntil = 0;
  state.consecutiveLimits = 0;
  state.limitSequence = 0;
  state.probe = false;
}
