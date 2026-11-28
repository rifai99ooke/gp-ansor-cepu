import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Suspense } from "react";
import {
  CoverGrid,
  Empty,
  GridSkeleton,
  SectionHeading,
} from "@/components/catalogue";
import { ContinueReading } from "@/components/library";
import { Recommended } from "@/components/recommended";
import { Retry } from "@/components/retry";
import { SearchFilters } from "@/components/search-controls";
import { Spotlight, SpotlightSkeleton } from "@/components/spotlight";
import { getTags, getTitles, getTitlesWithFeatured } from "@/lib/mangadex";
import {
  MAX_PAGE,
  PAGE_SIZE,
  parseSearch,
  type Search,
  type SearchParams,
} from "@/lib/mangadex/query";
import type { TitleCard } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";

type Props = { searchParams: Promise<SearchParams> };
const latestUpdatesCount = 18;
const popularCount = 6;

function isBrowsing(state: Search) {
  return (
    !state.q &&
    !state.status &&
    !state.demographic &&
    !state.include.length &&
    !state.exclude.length
  );
}

function isDiscover(state: Search, params: SearchParams) {
  return (
    isBrowsing(state) &&
    state.page === 1 &&
    state.sort === "popular" &&
    params.sort === undefined
  );
}

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const params = await searchParams;
  if (isDiscover(parseSearch(params), params)) return {};
  return { title: t.results.title, robots: { index: false, follow: true } };
}

function Pagination({ state, total }: { state: Search; total: number }) {
  const pages = Math.min(MAX_PAGE, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;
  const active = state.page;
  const href = (page: number) => {
    const params = new URLSearchParams();
    for (const key of ["q", "sort", "status", "demographic"] as const)
      if (state[key]) params.set(key, state[key]);
    for (const key of ["include", "exclude"] as const)
      for (const id of state[key]) params.append(key, id);
    if (page > 1) params.set("page", String(page));
    return "/?" + params;
  };
  const numbers = [
    ...new Set([1, active - 1, active, active + 1, pages]),
  ].filter((page) => page >= 1 && page <= pages);
  return (
    <nav className="pagination" aria-label={t.results.pagination}>
      {active > 1 && (
        <Link
          className="icon-button"
          prefetch={false}
          href={href(Math.min(pages, active - 1))}
          aria-label={t.results.previous}
        >
          <ChevronLeft size={18} aria-hidden />
        </Link>
      )}
      {numbers.map((page, index) => (
        <span key={page} className="pagination-item">
          {index > 0 && page - numbers[index - 1] > 1 && (
            <span aria-hidden>…</span>
          )}
          <Link
            className="icon-button"
            href={href(page)}
            aria-label={t.results.page(page)}
            prefetch={false}
            aria-current={page === active ? "page" : undefined}
          >
            {page}
          </Link>
        </span>
      ))}
      {active < pages && (
        <Link
          className="icon-button"
          prefetch={false}
          href={href(active + 1)}
          aria-label={t.results.next}
        >
          <ChevronRight size={18} aria-hidden />
        </Link>
      )}
    </nav>
  );
}

async function Filters({ state }: { state: Search }) {
  const tags = await getTags().catch(() => []);
  return <SearchFilters state={state} tags={tags} />;
}

async function Results({
  state,
  data,
}: {
  state: Search;
  data: Promise<Awaited<ReturnType<typeof getTitles>> | null>;
}) {
  const result = await data;
  if (!result)
    return (
      <Empty title={t.errors.message}>
        <Retry />
      </Empty>
    );
  const { items, total } = result;
  return (
    <>
      <div className="result-heading">
        <h2>{state.q ? t.results.for(state.q) : t.home.all}</h2>
        <p aria-live="polite">{t.results.count(total)}</p>
      </div>
      {items.length ? (
        <CoverGrid items={items} priority />
      ) : (
        <Empty title={total ? t.results.tooFar : t.results.empty} />
      )}
      <Pagination state={state} total={total} />
    </>
  );
}

async function Shelf({
  data,
  priority = false,
  limit,
}: {
  data: Promise<{ items: TitleCard[] } | null>;
  priority?: boolean;
  limit?: number;
}) {
  const result = await data;
  if (!result)
    return (
      <Empty title={t.errors.message}>
        <Retry />
      </Empty>
    );
  return result.items.length ? (
    <CoverGrid items={result.items.slice(0, limit)} priority={priority} />
  ) : (
    <Empty title={t.results.empty} />
  );
}

// Popular dikecualikan dari rekomendasi. Sorotan dan Latest updates menjadi cadangan
// ketika kandidat di luar bagian-bagian tersebut belum mencukupi kapasitas rak.
async function RecommendedShelf({
  featured,
  latest,
}: {
  featured: Promise<Awaited<
    ReturnType<typeof getTitlesWithFeatured>
  > | null> | null;
  latest: Promise<{ items: TitleCard[] } | null>;
}) {
  const [popular, recent] = await Promise.all([featured, latest]);
  return (
    <Recommended
      popularIds={
        popular?.items.slice(0, popularCount).map(({ id }) => id) ?? []
      }
      elsewhereIds={[
        ...(popular?.featured.map(({ id }) => id) ?? []),
        ...(recent?.items.map(({ id }) => id) ?? []),
      ]}
    />
  );
}

export default async function DiscoverPage({ searchParams }: Props) {
  const params = await searchParams;
  const state = parseSearch(params);
  const discover = isDiscover(state, params);
  const featured = isBrowsing(state)
    ? getTitlesWithFeatured(parseSearch({ sort: "popular" })).catch(() => null)
    : null;
  const titles =
    (state.sort === "popular" && state.page === 1 ? featured : null) ??
    getTitles(state).catch(() => null);
  const latest = discover
    ? getTitles(parseSearch({ sort: "updated" }), latestUpdatesCount).catch(
        () => null,
      )
    : null;

  return (
    <div className="catalogue-page">
      <section
        className={featured ? "spotlight" : undefined}
        aria-label={featured ? t.home.featured : undefined}
      >
        <div
          className={
            featured
              ? "container-shell spotlight-inner"
              : "container-shell inner-page"
          }
        >
          {featured ? (
            <div className="spotlight-bar">
              {discover ? <p>{t.home.featured}</p> : <h1>{t.results.title}</h1>}
            </div>
          ) : (
            <h1>{t.results.title}</h1>
          )}
          {featured && (
            <Suspense fallback={<SpotlightSkeleton />}>
              <Spotlight
                data={featured}
                heading={discover ? "h1" : "h2"}
                fallback={
                  discover ? (
                    <div className="spotlight-empty">
                      <h1>{t.home.title}</h1>
                      <p>{t.home.subtitle}</p>
                    </div>
                  ) : null
                }
              />
            </Suspense>
          )}
        </div>
      </section>
      <div className="container-shell search-body">
        <div className="search-tools">
          <Suspense fallback={<div className="skeleton filter-skeleton" />}>
            <Filters state={state} />
          </Suspense>
        </div>
        {latest ? (
          <>
            <ContinueReading />
            <Suspense fallback={null}>
              <RecommendedShelf featured={featured} latest={latest} />
            </Suspense>
            <section className="shelf">
              <SectionHeading title={t.home.popular} href="/?sort=popular" />
              <Suspense fallback={<GridSkeleton />}>
                <Shelf data={titles} priority limit={popularCount} />
              </Suspense>
            </section>
            <section className="shelf latest-shelf">
              <SectionHeading title={t.home.latest} href="/?sort=updated" />
              <Suspense fallback={<GridSkeleton count={latestUpdatesCount} />}>
                <Shelf data={latest} />
              </Suspense>
            </section>
          </>
        ) : (
          <Suspense
            key={JSON.stringify(state)}
            fallback={<GridSkeleton count={12} />}
          >
            <Results state={state} data={titles} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
