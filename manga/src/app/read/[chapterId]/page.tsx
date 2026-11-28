import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { BackLink } from "@/components/catalogue";
import { Reader } from "@/components/reader";
import { groupChapters, preferredRelease } from "@/lib/chapters";
import {
  getChapter,
  getFeed,
  getReaderPages,
  getTitle,
  isUpstreamError,
} from "@/lib/mangadex";
import { groupNames, t } from "@/lib/strings";

export const metadata = { robots: { index: false, follow: true } };

function notFoundIfMissing(error: unknown): never {
  if (isUpstreamError(error) && error.status === 404) notFound();
  throw error;
}

export default async function ReadPage({
  params,
}: {
  params: Promise<{ chapterId: string }>;
}) {
  const chapter = await getChapter((await params).chapterId).catch(
    notFoundIfMissing,
  );
  const title = await getTitle(chapter.mangaId).catch(notFoundIfMissing);
  if (chapter.unavailable || chapter.external) {
    return (
      <main className="reader-message">
        <BackLink href={`/manga/${title.id}`}>{t.reader.back}</BackLink>
        <h1>{title.title || t.untitled}</h1>
        <p>
          {t.detail.chapter(chapter.number)} <span aria-hidden>·</span>{" "}
          {t.reader.credits(groupNames(chapter.groups))}
        </p>
        <p>{chapter.external ? t.reader.external : t.detail.unavailable}</p>
        {chapter.external && (
          <a
            className="button primary"
            href={chapter.externalLink}
            rel="noreferrer"
          >
            {t.detail.external}
            <ExternalLink size={16} aria-hidden />
          </a>
        )}
      </main>
    );
  }
  const [pages, feed] = await Promise.all([
    getReaderPages(chapter.id).catch(notFoundIfMissing),
    getFeed(title.id, chapter.language).catch(() => []),
  ]);
  const releases = groupChapters(feed, title.resetOnVolume).flatMap(
    ({ releases }) => releases,
  );
  const index = releases.findIndex((release) =>
    release.chapters.some(({ id }) => id === chapter.id),
  );
  const previous =
    index > 0
      ? releases
          .slice(0, index)
          .reverse()
          .map((release) => preferredRelease(release, chapter))
          .find(Boolean)
      : undefined;
  const next =
    index >= 0
      ? releases
          .slice(index + 1)
          .map((release) => preferredRelease(release, chapter))
          .find(Boolean)
      : undefined;
  const label = t.detail.chapter(chapter.number);
  if (!pages.data.length && !pages["data-saver"].length) {
    return (
      <main className="reader-message">
        <BackLink href={`/manga/${title.id}`}>{t.reader.back}</BackLink>
        <h1>{title.title || t.untitled}</h1>
        <p>
          {label} <span aria-hidden>·</span>{" "}
          {t.reader.credits(groupNames(chapter.groups))}
        </p>
        <p>{t.reader.missingPages}</p>
      </main>
    );
  }
  // Teruskan tag detail ke reader agar progres baca membawa metadata minat yang sama.
  const {
    id,
    title: name,
    cover,
    coverLarge,
    year,
    status,
    recommendationTags,
  } = title;
  return (
    <Reader
      key={chapter.id}
      title={{
        id,
        title: name,
        cover,
        coverLarge,
        year,
        status,
        recommendationTags,
      }}
      synopsisFeatures={title.synopsisFeatures}
      chapter={chapter}
      pages={pages}
      previous={previous}
      next={next}
    />
  );
}
