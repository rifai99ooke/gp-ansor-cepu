# Folio

Folio is a free, ad-free manga reader powered by MangaDex. It is unaffiliated with MangaDex. Folio credits MangaDex in the footer and About page and credits scanlation groups in chapter lists and the reader.

## Run locally

Use Node.js 22 or newer and pnpm.

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Open [Folio on localhost](http://localhost:3000). The app works with development defaults before you create `.env.local`.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The Playwright suite starts the production build on port 3100. It exercises live MangaDex data and images, so it needs working DNS and outbound HTTPS. Set `FOLIO_TEST_CHROME=1` to use an installed Google Chrome, or `FOLIO_TEST_URL` to test a running instance. Unit tests use mocked transport and fake timers.

Mobile Lighthouse measured performance of 97 on Home and 96 on the detail page for The Ghostly Doctor, with accessibility of 100 on both. These runs used a local production build with warm server caches and a fresh browser profile.

## Configuration

| Variable                    | Default                                | Purpose                                                                                                        |
| --------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `SITE_NAME`                 | `Folio`                                | Wordmark and metadata title                                                                                    |
| `SITE_URL`                  | `http://localhost:3000`                | Public origin for canonical and social metadata                                                                |
| `MANGADEX_USER_AGENT`       | `FolioReader/1.0 (+<SITE_URL origin>)` | Descriptive identifier sent on each server-side MangaDex request. Set your own deployment name and contact URL |
| `MANGADEX_DEFAULT_LANGUAGE` | `en`                                   | Catalog translation filter and default chapter language when available                                         |
| `MANGADEX_CONTENT_RATINGS`  | `safe,suggestive`                      | Comma-separated allowlist. Valid values are `safe`, `suggestive`, `erotica`, and `pornographic`                |
| `MANGADEX_BLOCKLIST`        | empty                                  | Comma- or whitespace-separated manga UUIDs to remove                                                           |
| `MANGADEX_TAKEDOWN_EMAIL`   | empty                                  | Operator contact shown on About                                                                                |
| `MANGADEX_LIST_TTL`         | `600`                                  | Catalog cache lifetime in seconds                                                                              |
| `MANGADEX_DETAIL_TTL`       | `1200`                                 | Title, chapter metadata, and tag cache lifetime in seconds                                                     |
| `MANGADEX_FEED_TTL`         | `1200`                                 | Chapter feed cache lifetime in seconds                                                                         |
| `MANGADEX_AT_HOME_TTL`      | `600`                                  | At-Home manifest lifetime in seconds, capped at 600                                                            |

## Architecture

- `src/app` contains the App Router pages and same-origin GET route handlers. Server Components use the same catalog functions as the JSON route handlers and render the initial catalog without a loopback HTTP request. The home spotlight shares the popular shelf's catalog response. Shelves and chapter lists stream independently where useful.
- `src/lib/mangadex` owns MangaDex URLs, Zod schemas, request scheduling, caching, response mapping, and image streaming. The JSON endpoints are under `/api/catalogue` and expose title lists, details, feeds, tags, and same-origin reader manifests.
- The reader loads a chapter manifest on the server. The browser receives same-origin page paths with a chapter UUID, quality, hash, and file name. Each path is checked against the permitted chapter manifest before the proxy streams bytes. The same-origin cover proxy checks file membership on the title. Image redirects and non-image payloads are rejected.
- `src/lib/local.ts` stores bookmarks, history, progress, and reader preferences on the current browser. JSON import merges bookmarks and keeps the most recent progress for each chapter. Imported reader preferences and theme take effect immediately. `src/lib/strings.ts` contains interface copy.

### Recommendations

The home page loads a shared candidate pool from `/api/catalogue/recommendations`. The browser builds a profile from local bookmarks and reading progress. It weights genres with IDF and synopsis words with TF-IDF. Cosine similarity supplies a score for each group, with 60% weight for genre and 40% for synopsis in the final score. When only one feature group is available, it supplies the full score. Library exports use version 1 with optional synopsis word counts stored once per manga.

Desktop shows up to eight personal matches and four exploration picks. Smaller screens use a four-plus-two layout. Folio excludes previously opened and saved titles and the six titles in Popular manga. Daily picks use the UTC date and fill the rack when there are no personal matches.

The included index covers the default English catalog policy. Generate a fresh snapshot before deploying with a different catalog language, content rating allowlist, or blocklist, or to refresh the vocabulary.

```sh
pnpm recommendations:index
```

Run the command in the project directory with the deployment's catalog settings. It samples 20 catalog pages through the rate-limited transport and atomically replaces `data/recommendation-index.json` after validation. Folio caches the index for one minute. The rack uses genre matching when a compatible index is unavailable. [Algorithm, evaluation, and storage](docs/sistem-rekomendasi.md)

### Rate limits and caching

The Node process schedules catalog API requests at four starts per second and permits at most 40 At-Home lookups in a rolling minute. Concurrent identical metadata requests share one fetch. A 429 opens a process-wide cooldown for the longer of the advertised wait and exponential backoff with jitter. A short cooldown permits one retry, and a longer cooldown returns promptly. Idempotent API requests can retry up to twice on network errors or 5xx responses. Outbound requests have a 10-second timeout and send no `Via` header.

Cover and chapter responses use a one-year immutable cache policy. Covers also stream into a bounded process-local disk cache (up to 64 MiB, 750 files, and 1 MiB per file). The reader streams chapter pages through without writing them to disk. Concurrent image requests that arrive before upstream headers share a download with backpressure. An image failure before response headers can trigger one fresh At-Home manifest and retry. If the stream breaks after headers, the reader offers an inline retry and the next request gets a fresh manifest. For applicable nodes, the proxy reports the outcome, downloaded bytes, duration, and upstream cache hit to MangaDex@Home in the background with a short timeout.

### Deployment and limitations

Deploy as a long-running Node service with `pnpm build` and `pnpm start`. Set `SITE_URL`, `MANGADEX_USER_AGENT`, and `MANGADEX_TAKEDOWN_EMAIL` before building. Allow outbound HTTPS to the official MangaDex API, cover CDN, and validated At-Home hosts. Start with one process. Replicas and serverless instances each have their own queue and cache. If several share an egress IP, coordinate request limits across them before scaling. Keep the process alive while it sends background image reports.

For a confirmed removal request, add the affected manga UUIDs to `MANGADEX_BLOCKLIST`, restart the deployment, and purge its CDN image entries. Previously cached browser images and local library entries can remain on a user's device. The site blocks new requests for removed content. External chapters link to the publisher where MangaDex provides a usable HTTPS link. The catalog excludes titles tagged Doujinshi by MangaDex. Title pages link to the official English edition when MangaDex supplies an HTTPS publisher link. In-app chapters are provided by MangaDex and can include scanlations.

Search and chapter feeds respect the MangaDex 10,000-record window. Search totals are upstream counts and can include titles removed locally. Very long volumes are paginated in the chapter list. The reader uses the device's native fullscreen API where available and stores progress per chapter on the current browser.

See the [official MangaDex API documentation](https://api.mangadex.org/docs/), [acceptable usage policy](https://api.mangadex.org/docs/#acceptable-usage-policy), and [rate limits](https://api.mangadex.org/docs/2-limitations/). These rules can change.
