"use client";

import {
  ArrowDownUp,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { groupChapters, preferredRelease, type Release } from "@/lib/chapters";
import { toggleBookmark, useLibrary } from "@/lib/local";
import type { Chapter, TitleCard } from "@/lib/mangadex/types";
import { groupNames, t } from "@/lib/strings";
import type { SynopsisFeatures } from "@/lib/synopsis-features";

export function TitleActions({
  manga,
  synopsisFeatures,
  start,
  officialEdition,
}: {
  manga: TitleCard;
  synopsisFeatures?: SynopsisFeatures;
  start?: Chapter;
  officialEdition: string | null;
}) {
  const { bookmarks, history } = useLibrary();
  const bookmark = bookmarks.some(({ id }) => id === manga.id);
  const reading = history.find((entry) => entry.manga.id === manga.id);
  return (
    <div className="actions title-actions">
      {officialEdition && (
        <a className="button" href={officialEdition} rel="noreferrer">
          {t.detail.officialEdition}
          <ExternalLink size={16} aria-hidden />
        </a>
      )}
      {reading ? (
        <Link
          className="button primary"
          href={`/read/${reading.chapterId}`}
          prefetch={false}
        >
          {t.detail.resume}
          <ArrowRight size={17} aria-hidden />
        </Link>
      ) : (
        start &&
        (start.external ? (
          <a
            className="button primary"
            href={start.externalLink}
            rel="noreferrer"
          >
            {t.detail.external}
            <ExternalLink size={16} aria-hidden />
          </a>
        ) : (
          <Link
            className="button primary"
            href={`/read/${start.id}`}
            prefetch={false}
          >
            {t.detail.start}
            <ArrowRight size={17} aria-hidden />
          </Link>
        ))
      )}
      <button
        type="button"
        className="button"
        aria-pressed={bookmark}
        onClick={() => toggleBookmark(manga, synopsisFeatures)}
      >
        <Bookmark
          size={17}
          fill={bookmark ? "currentColor" : "none"}
          aria-hidden
        />
        {bookmark ? t.detail.bookmarked : t.detail.bookmark}
      </button>
    </div>
  );
}

export function Synopsis({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="synopsis">
      <h2>{t.detail.description}</h2>
      <p
        id="synopsis-copy"
        className={
          !expanded && text.length > 250 ? "synopsis-clamped" : undefined
        }
      >
        {text}
      </p>
      {text.length > 250 && (
        <button
          type="button"
          className="text-link"
          aria-controls="synopsis-copy"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t.detail.less : t.detail.more}
          <ChevronDown size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

function ChapterLink({
  chapter,
  className,
  children,
}: {
  chapter: Chapter;
  className?: string;
  children: React.ReactNode;
}) {
  if (chapter.external)
    return (
      <a className={className} href={chapter.externalLink} rel="noreferrer">
        {children}
        <span className="chapter-external">
          {t.detail.external}
          <ExternalLink size={14} aria-hidden />
        </span>
      </a>
    );
  if (chapter.unavailable)
    return (
      <span className={className}>
        {children} <span className="muted">{t.detail.unavailable}</span>
      </span>
    );
  return (
    <Link className={className} href={`/read/${chapter.id}`} prefetch={false}>
      {children}
    </Link>
  );
}

const chapterDate = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const languageNames = new Intl.DisplayNames(["en"], {
  type: "language",
  fallback: "code",
});
const languageOverrides: Readonly<Record<string, string>> = t.detail.languages;

function ChapterRow({
  release,
  read,
}: {
  release: Release;
  read: Set<string>;
}) {
  const chapter = preferredRelease(release) ?? release.chapters[0];
  const isRead = release.chapters.some(({ id }) => read.has(id));
  const date = Number.isFinite(Date.parse(chapter.date))
    ? chapterDate.format(new Date(chapter.date))
    : "";
  return (
    <li className={isRead ? "chapter-row is-read" : "chapter-row"}>
      <div className="chapter-main">
        <ChapterLink chapter={chapter} className="chapter-link">
          <span>
            <strong>{t.detail.chapter(chapter.number)}</strong>
            {chapter.title && (
              <span className="chapter-title">{chapter.title}</span>
            )}
          </span>
          <span className="chapter-credit">{groupNames(chapter.groups)}</span>
        </ChapterLink>
        <div className="chapter-meta">
          {isRead && (
            <span title={t.detail.read}>
              <Check size={16} role="img" aria-label={t.detail.read} />
            </span>
          )}
          {date && <time dateTime={chapter.date}>{date}</time>}
        </div>
      </div>
      {release.chapters.length > 1 && (
        <details className="release-picker">
          <summary>{t.detail.groupPicker(release.chapters.length)}</summary>
          <ul aria-label={t.detail.group}>
            {release.chapters.map((option) => (
              <li key={option.id}>
                <ChapterLink chapter={option} className="release-link">
                  {groupNames(option.groups)}
                  {read.has(option.id) && (
                    <Check size={15} role="img" aria-label={t.detail.read} />
                  )}
                </ChapterLink>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

const chapterPageSize = 24;

function VolumeChapters({
  releases,
  read,
}: {
  releases: Release[];
  read: Set<string>;
}) {
  const [page, setPage] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const total = Math.ceil(releases.length / chapterPageSize);
  function navigate(page: number) {
    setPage(page);
    requestAnimationFrame(() => {
      list.current?.focus({ preventScroll: true });
      list.current?.scrollIntoView({ block: "start" });
    });
  }
  const first = page * chapterPageSize;
  return (
    <>
      <ul className="chapter-list" ref={list} tabIndex={-1}>
        {releases.slice(first, first + chapterPageSize).map((release) => (
          <ChapterRow key={release.key} release={release} read={read} />
        ))}
      </ul>
      {total > 1 && (
        <div className="volume-pagination">
          <button
            className="icon-button"
            type="button"
            disabled={page === 0}
            aria-label={t.detail.previousPage}
            onClick={() => navigate(page - 1)}
          >
            <ChevronLeft size={17} aria-hidden />
          </button>
          <span aria-live="polite">
            {t.detail.chapterPage(page + 1, total)}
          </span>
          <button
            className="icon-button"
            type="button"
            disabled={page + 1 >= total}
            aria-label={t.detail.nextPage}
            onClick={() => navigate(page + 1)}
          >
            <ChevronRight size={17} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

export function Chapters({
  mangaId,
  chapters,
  language,
  languages,
  resetOnVolume,
}: {
  mangaId: string;
  chapters: Chapter[];
  language: string;
  languages: string[];
  resetOnVolume: boolean;
}) {
  const router = useRouter();
  const [descending, setDescending] = useState(true);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const { history } = useLibrary();
  const read = new Set(
    history
      .filter(
        (entry) => entry.manga.id === mangaId && entry.page === entry.total - 1,
      )
      .map(({ chapterId }) => chapterId),
  );
  const volumes = useMemo(
    () => groupChapters(chapters, resetOnVolume),
    [chapters, resetOnVolume],
  );
  const ordered = descending ? [...volumes].reverse() : volumes;
  return (
    <section className="chapter-section" id="chapters">
      <div className="chapter-section-heading">
        <div>
          <h2>{t.detail.chapters}</h2>
          <p>
            {t.detail.count(
              volumes.reduce(
                (count, volume) => count + volume.releases.length,
                0,
              ),
            )}
          </p>
        </div>
        <div className="chapter-controls">
          {languages.length > 0 && (
            <label className="chapter-language">
              <span className="sr-only">{t.detail.language}</span>
              <select
                aria-label={t.detail.language}
                value={language}
                onChange={(event) => {
                  router.push(
                    `/manga/${mangaId}?lang=${encodeURIComponent(event.target.value)}#chapters`,
                  );
                }}
              >
                {languages.map((value) => (
                  <option key={value} value={value}>
                    {languageOverrides[value] ||
                      languageNames.of(value) ||
                      value}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="button"
            onClick={() => setDescending(!descending)}
          >
            <ArrowDownUp size={17} aria-hidden />
            {descending ? t.detail.newest : t.detail.oldest}
          </button>
        </div>
      </div>
      {!volumes.length && <p className="empty">{t.detail.noChapters}</p>}
      {ordered.map((volume, index) => {
        const id = volume.name ?? "";
        const expanded = open[id] ?? index === 0;
        const releases = descending
          ? [...volume.releases].reverse()
          : volume.releases;
        return (
          <div className="volume" key={id}>
            <button
              type="button"
              className="volume-heading"
              aria-expanded={expanded}
              onClick={() => setOpen({ ...open, [id]: !expanded })}
            >
              <span>
                <ChevronDown size={17} aria-hidden />
                {t.detail.volume(volume.name)}
              </span>
              <span>{t.detail.count(volume.releases.length)}</span>
            </button>
            {expanded && (
              <VolumeChapters
                key={String(descending)}
                releases={releases}
                read={read}
              />
            )}
          </div>
        );
      })}
    </section>
  );
}
