"use client";

import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize,
  Menu,
  Settings2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  readLibrary,
  updateReading,
  updateSettings,
  useLibrary,
  type ReaderSettings,
} from "@/lib/local";
import type { Chapter, ReaderPages, TitleCard } from "@/lib/mangadex/types";
import { groupNames, t } from "@/lib/strings";
import type { SynopsisFeatures } from "@/lib/synopsis-features";
import { Retry } from "./retry";

const copy = t.reader;
const controlsTimeout = 4500;

function ReaderImage({
  src,
  index,
  eager,
}: {
  src: string;
  index: number;
  eager: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="reader-image" aria-busy={!loaded && !failed}>
      {!loaded && !failed && (
        <div className="reader-placeholder skeleton" role="status">
          <span className="sr-only">{copy.loading(index + 1)}</span>
        </div>
      )}
      {failed ? (
        <div className="reader-image-error" role="status">
          <p>{copy.failed(index + 1)}</p>
          <Retry
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          />
        </div>
      ) : (
        <Image
          key={attempt}
          src={src}
          alt={copy.page(index + 1)}
          width={1200}
          height={1800}
          unoptimized
          loading={eager ? "eager" : "lazy"}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setFailed(true);
          }}
          className={loaded ? "page-loaded" : "page-loading"}
        />
      )}
    </div>
  );
}

function ChapterControl({
  chapter,
  previous = false,
}: {
  chapter: Chapter;
  previous?: boolean;
}) {
  const label = previous ? copy.previousChapter : copy.nextChapter;
  const Icon = previous ? ArrowLeft : ArrowRight;
  const content = previous ? (
    <>
      <Icon size={17} aria-hidden />
      {label}
    </>
  ) : (
    <>
      {label}
      <Icon size={17} aria-hidden />
    </>
  );
  const className = previous ? "button" : "button primary";
  return chapter.external ? (
    <a className={className} href={chapter.externalLink} rel="noreferrer">
      {content}
      <ExternalLink size={14} aria-hidden />
    </a>
  ) : (
    <Link className={className} prefetch={false} href={`/read/${chapter.id}`}>
      {content}
    </Link>
  );
}

function ReaderMenu({
  settings,
  onOpen,
}: {
  settings: ReaderSettings;
  onOpen: (open: boolean) => void;
}) {
  const rows = [
    { key: "mode", label: copy.mode, values: copy.modes },
    { key: "direction", label: copy.direction, values: copy.directions },
    { key: "fit", label: copy.fit, values: copy.fits },
    { key: "quality", label: copy.quality, values: copy.qualities },
  ] as const;
  return (
    <details
      className="reader-menu"
      onToggle={(event) => onOpen(event.currentTarget.open)}
    >
      <summary
        className="icon-button"
        aria-label={copy.settings}
        title={copy.settings}
      >
        <Settings2 size={19} aria-hidden />
      </summary>
      <div className="reader-settings">
        <h2>{copy.settings}</h2>
        {rows.map(({ key, label, values }) => (
          <label key={key}>
            <span>{label}</span>
            <select
              value={settings[key]}
              onChange={(event) => {
                updateSettings({
                  [key]: event.target.value,
                } as Partial<ReaderSettings>);
              }}
            >
              {Object.entries(values).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <p>{copy.keyboard}</p>
      </div>
    </details>
  );
}

type Props = {
  title: TitleCard;
  synopsisFeatures?: SynopsisFeatures;
  chapter: Chapter;
  pages: ReaderPages;
  previous?: Chapter;
  next?: Chapter;
};

export function Reader({
  title,
  synopsisFeatures,
  chapter,
  pages,
  previous,
  next,
}: Props) {
  const { settings } = useLibrary();
  const source = pages[settings.quality].length
    ? pages[settings.quality]
    : pages.data.length
      ? pages.data
      : pages["data-saver"];
  const total = source.length;
  const [page, setPage] = useState(0);
  const [ready, setReady] = useState(false);
  const [ended, setEnded] = useState(false);
  const [controls, setControls] = useState(true);
  const shell = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const lastInput = useRef({ x: 0, y: 0, at: 0 });
  const swiped = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const menuOpen = useRef(false);
  const scrollFrame = useRef(0);
  const programmaticPage = useRef<number | null>(null);
  const label = t.detail.chapter(chapter.number);
  const vertical = settings.mode === "vertical";
  const spread = settings.mode === "double";
  const rtl = settings.direction === "rtl";
  const pageIndex = Math.min(page, total - 1);
  const displayed =
    spread && pageIndex + 1 < total ? [pageIndex, pageIndex + 1] : [pageIndex];

  const show = useCallback(() => {
    setControls(true);
    clearTimeout(timer.current);
    if (menuOpen.current) return;
    timer.current = setTimeout(() => {
      if (!shell.current?.querySelector(".reader-controls :focus-visible"))
        setControls(false);
    }, controlsTimeout);
  }, []);

  const toggle = useCallback(() => {
    if (controls) {
      const menu =
        shell.current?.querySelector<HTMLDetailsElement>(".reader-menu");
      if (menu?.open) menu.open = false;
      clearTimeout(timer.current);
      setControls(false);
    } else show();
  }, [controls, show]);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen)
      void document.documentElement.requestFullscreen().catch(() => {});
  }, []);

  const scrollPage = useCallback((index: number) => {
    canvas.current
      ?.querySelector<HTMLElement>(`[data-reader-page="${index}"]`)
      ?.scrollIntoView({ block: "start", inline: "nearest" });
  }, []);

  useEffect(() => {
    const { history, settings: savedSettings } = readLibrary();
    const saved = history.find(({ chapterId }) => chapterId === chapter.id);
    const length =
      pages[savedSettings.quality].length ||
      pages.data.length ||
      pages["data-saver"].length;
    const start = Math.min(saved?.page ?? 0, length - 1);
    const frame = requestAnimationFrame(() => {
      setPage(start);
      programmaticPage.current = start;
      setReady(true);
      show();
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
    };
  }, [chapter.id, pages, show]);

  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      if (vertical) {
        const index =
          programmaticPage.current ??
          Number(canvas.current?.dataset.currentPage || 0);
        scrollPage(Math.min(index, total - 1));
      } else window.scrollTo({ top: 0, behavior: "instant" });
      programmaticPage.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, vertical, source, total, scrollPage]);

  useEffect(() => {
    if (!ready) return;
    const furthest =
      ended || (!vertical && spread && pageIndex + 1 >= total - 1)
        ? total - 1
        : pageIndex;
    updateReading(
      {
        manga: title,
        chapterId: chapter.id,
        chapterLabel: label,
        page: furthest,
        total,
      },
      synopsisFeatures,
    );
  }, [
    chapter.id,
    ended,
    label,
    pageIndex,
    ready,
    spread,
    synopsisFeatures,
    title,
    total,
    vertical,
  ]);

  useEffect(() => {
    if (vertical || ended) return;
    const start = pageIndex + (spread ? 2 : 1);
    for (const src of source.slice(start, start + 3)) {
      const image = new window.Image();
      image.fetchPriority = "low";
      image.src = src;
    }
  }, [ended, pageIndex, source, spread, vertical]);

  useEffect(() => {
    if (!vertical || !ready) return;
    const track = () => {
      if (scrollFrame.current) return;
      scrollFrame.current = requestAnimationFrame(() => {
        scrollFrame.current = 0;
        const items =
          canvas.current?.querySelectorAll<HTMLElement>("[data-reader-page]");
        if (!items?.length) return;
        const target = window.innerHeight * 0.35;
        let low = 0;
        let high = items.length - 1;
        while (low < high) {
          const middle = (low + high) >> 1;
          if (items[middle].getBoundingClientRect().bottom > target)
            high = middle;
          else low = middle + 1;
        }
        setPage(low);
      });
    };
    window.addEventListener("scroll", track, { passive: true });
    return () => {
      window.removeEventListener("scroll", track);
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = 0;
    };
  }, [ready, vertical]);

  const jump = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(total - 1, index));
      setPage(target);
      setEnded(false);
      if (vertical) scrollPage(target);
      else window.scrollTo({ top: 0, behavior: "instant" });
    },
    [scrollPage, total, vertical],
  );

  const move = useCallback(
    (direction: number) => {
      if (ended) {
        if (direction < 0) jump(pageIndex);
        return;
      }
      const target = pageIndex + direction * (spread ? 2 : 1);
      if (target >= total) {
        if (vertical)
          canvas.current
            ?.querySelector(".end-of-chapter")
            ?.scrollIntoView({ block: "center" });
        else {
          setEnded(true);
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      } else jump(target);
    },
    [ended, jump, pageIndex, spread, total, vertical],
  );

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input,select,textarea,[contenteditable]"))
      )
        return;
      const key = event.key.toLowerCase();
      if (
        key === " " &&
        event.target instanceof HTMLElement &&
        event.target.closest("button,a,summary")
      )
        return;
      const right = rtl && !vertical ? -1 : 1;
      if (key === "m") toggle();
      else if (key === "f") fullscreen();
      else if (key === "arrowleft" || key === "a") move(-right);
      else if (key === "arrowright" || key === "d") move(right);
      else if (key === "arrowup") move(-1);
      else if (key === "arrowdown" || key === " ")
        move(event.shiftKey ? -1 : 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [fullscreen, move, rtl, toggle, vertical]);

  const end = (
    <div className="end-of-chapter">
      <h2>{copy.end}</h2>
      {!next && <p>{copy.last}</p>}
      <div className="actions">
        {next && <ChapterControl chapter={next} />}
        <Link href={`/manga/${title.id}`} prefetch={false} className="button">
          {copy.back}
        </Link>
      </div>
    </div>
  );

  return (
    <main
      ref={shell}
      className="reader-shell"
      data-mode={settings.mode}
      data-fit={settings.fit}
    >
      <header
        className="reader-top reader-controls"
        hidden={!controls}
        onFocusCapture={show}
        onPointerMove={show}
      >
        <Link
          className="icon-button"
          href={`/manga/${title.id}`}
          prefetch={false}
          aria-label={copy.back}
          title={copy.back}
        >
          <ArrowLeft size={21} aria-hidden />
        </Link>
        <div className="reader-heading">
          <h1>{title.title || t.untitled}</h1>
          <p>
            {label} <span aria-hidden>·</span>{" "}
            {copy.credits(groupNames(chapter.groups))}
          </p>
        </div>
        <ReaderMenu
          settings={settings}
          onOpen={(open) => {
            menuOpen.current = open;
            show();
          }}
        />
        <button
          type="button"
          className="icon-button"
          onClick={fullscreen}
          aria-label={copy.fullscreen}
          title={copy.fullscreen}
        >
          <Maximize size={19} aria-hidden />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={toggle}
          aria-label={copy.menu}
          title={copy.menu}
        >
          <Menu size={20} aria-hidden />
        </button>
      </header>
      {!controls && (
        <button
          className="icon-button restore-controls"
          type="button"
          onClick={show}
          aria-label={copy.showMenu}
          title={copy.showMenu}
        >
          <Menu size={19} aria-hidden />
        </button>
      )}
      <div
        ref={canvas}
        className="reader-canvas"
        role="region"
        tabIndex={0}
        aria-label={copy.canvas}
        data-current-page={pageIndex}
        data-direction={rtl ? "rtl" : "ltr"}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          lastInput.current = {
            x: touch.clientX,
            y: touch.clientY,
            at: Date.now(),
          };
        }}
        onTouchEnd={(event) => {
          if (
            vertical ||
            (event.target instanceof Element &&
              event.target.closest("button,a"))
          )
            return;
          const touch = event.changedTouches[0];
          const dx = touch.clientX - lastInput.current.x;
          const dy = touch.clientY - lastInput.current.y;
          if (
            Date.now() - lastInput.current.at < 750 &&
            Math.abs(dx) > 48 &&
            Math.abs(dx) > Math.abs(dy) * 1.3
          ) {
            swiped.current = Date.now();
            move((dx < 0 ? 1 : -1) * (rtl ? -1 : 1));
          }
        }}
        onClick={(event) => {
          if (
            Date.now() - swiped.current < 450 ||
            (event.target instanceof Element &&
              event.target.closest("button,a,select,.end-of-chapter"))
          )
            return;
          const position = event.clientX / window.innerWidth;
          if (vertical || (position >= 0.3 && position <= 0.7)) toggle();
          else move((position > 0.7 ? 1 : -1) * (rtl ? -1 : 1));
        }}
      >
        {vertical ? (
          <>
            {source.map((src, index) => (
              <div className="vertical-page" data-reader-page={index} key={src}>
                <ReaderImage
                  src={src}
                  index={index}
                  eager={index >= pageIndex && index <= pageIndex + 3}
                />
              </div>
            ))}
            {end}
          </>
        ) : ended ? (
          end
        ) : (
          <div className="reader-spread">
            {displayed.map((index) => (
              <ReaderImage
                key={source[index]}
                src={source[index]}
                index={index}
                eager
              />
            ))}
          </div>
        )}
      </div>
      <footer
        className="reader-bottom reader-controls"
        hidden={!controls}
        onFocusCapture={show}
        onPointerMove={show}
      >
        <div className="reader-chapter-nav">
          {previous && <ChapterControl chapter={previous} previous />}
        </div>
        <div
          className="reader-page-controls"
          dir={rtl && !vertical ? "rtl" : undefined}
        >
          <button
            type="button"
            className="icon-button"
            onClick={() => move(-1)}
            disabled={!ended && pageIndex === 0}
            aria-label={copy.previousPage}
          >
            {rtl && !vertical ? (
              <ChevronRight size={20} aria-hidden />
            ) : (
              <ChevronLeft size={20} aria-hidden />
            )}
          </button>
          <input
            type="range"
            min="1"
            max={total}
            value={pageIndex + 1}
            aria-label={copy.page(pageIndex + 1)}
            aria-valuetext={copy.position(pageIndex + 1, total)}
            onChange={(event) => jump(Number(event.target.value) - 1)}
          />
          <span className="page-count" aria-live="polite">
            {copy.position(pageIndex + 1, total)}
          </span>
          <button
            type="button"
            className="icon-button"
            onClick={() => move(1)}
            disabled={ended}
            aria-label={copy.nextPage}
          >
            {rtl && !vertical ? (
              <ChevronLeft size={20} aria-hidden />
            ) : (
              <ChevronRight size={20} aria-hidden />
            )}
          </button>
        </div>
        <div className="reader-chapter-nav">
          {next && <ChapterControl chapter={next} />}
        </div>
      </footer>
    </main>
  );
}
