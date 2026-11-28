import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { BackLink, Cover, Empty } from "@/components/catalogue";
import { Chapters, Synopsis, TitleActions } from "@/components/detail";
import { Retry } from "@/components/retry";
import { config, getFeed, getTitle, isUpstreamError } from "@/lib/mangadex";
import type { TitleDetail } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
};

const loadTitle = cache(async (id: string) => {
  try {
    return await getTitle(id);
  } catch (error) {
    if (isUpstreamError(error) && error.status === 404) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const title = await loadTitle((await params).id).catch(() => null);
  if (!title) return {};
  const description = title.description.slice(0, 160);
  const name = title.title || t.untitled;
  return {
    title: name,
    description,
    alternates: { canonical: `/manga/${title.id}` },
    openGraph: {
      title: name,
      description,
      images: title.coverLarge
        ? [{ url: title.coverLarge, alt: t.coverAlt(name) }]
        : [],
    },
  };
}

async function ChapterActions({
  title,
  language,
}: {
  title: TitleDetail;
  language: string;
}) {
  const chapters = language
    ? await getFeed(title.id, language).catch(() => [])
    : [];
  const first =
    chapters.find(({ unavailable, external }) => !unavailable && !external) ??
    chapters.find(({ unavailable }) => !unavailable);
  return (
    <TitleActions
      manga={{
        id: title.id,
        title: title.title,
        cover: title.cover,
        coverLarge: title.coverLarge,
        year: title.year,
        status: title.status,
        // Bookmark menyimpan tag ini untuk membentuk profil minat pembaca.
        recommendationTags: title.recommendationTags,
      }}
      synopsisFeatures={title.synopsisFeatures}
      start={first}
      officialEdition={title.officialEdition}
    />
  );
}

async function ChapterList({
  title,
  language,
}: {
  title: TitleDetail;
  language: string;
}) {
  const chapters = language
    ? await getFeed(title.id, language).catch(() => null)
    : [];
  if (!chapters)
    return (
      <Empty title={t.errors.message}>
        <Retry />
      </Empty>
    );
  return (
    <Chapters
      mangaId={title.id}
      chapters={chapters}
      language={language}
      languages={title.languages}
      resetOnVolume={title.resetOnVolume}
    />
  );
}

export default async function Detail({ params, searchParams }: Props) {
  const { id } = await params;
  const [title, query] = await Promise.all([loadTitle(id), searchParams]);
  const language = title.languages.includes(query.lang || "")
    ? query.lang!
    : title.languages.includes(config.language)
      ? config.language
      : title.languages[0] || "";
  return (
    <div className="detail-page">
      <BackLink href="/" />
      <div className="detail-hero">
        <div className="detail-cover">
          <Cover manga={title} large priority />
        </div>
        <div className="detail-info">
          <div className="detail-meta">
            <span className="status-chip">{t.statuses[title.status]}</span>
            {title.year && <span>{title.year}</span>}
          </div>
          <h1>{title.title || t.untitled}</h1>
          {(title.authors.length > 0 || title.artists.length > 0) && (
            <dl className="byline">
              {title.authors.length > 0 && (
                <div>
                  <dt>{t.detail.author}</dt>
                  <dd>{title.authors.join(", ")}</dd>
                </div>
              )}
              {title.artists.length > 0 && (
                <div>
                  <dt>{t.detail.artist}</dt>
                  <dd>{title.artists.join(", ")}</dd>
                </div>
              )}
            </dl>
          )}
          {title.altTitles.length > 0 && (
            <details className="alternate">
              <summary>{t.detail.alternate}</summary>
              <ul>
                {title.altTitles.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </details>
          )}
          {!!title.tags.length && (
            <ul className="tags">
              {title.tags.map(({ id, name }) => (
                <li key={id}>
                  <Link
                    prefetch={false}
                    className="chip"
                    href={`/?include=${id}`}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {title.description && <Synopsis text={title.description} />}
          <Suspense
            fallback={
              <div className="skeleton action-skeleton" role="status">
                <span className="sr-only">{t.loading}</span>
              </div>
            }
          >
            <ChapterActions title={title} language={language} />
          </Suspense>
        </div>
      </div>
      <Suspense
        fallback={
          <div className="chapter-section" role="status">
            <h2>{t.detail.chapters}</h2>
            <span className="sr-only">{t.loading}</span>
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton chapter-skeleton" />
            ))}
          </div>
        }
      >
        <ChapterList title={title} language={language} />
      </Suspense>
    </div>
  );
}
