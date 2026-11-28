"use client";

import {
  ArrowRight,
  Bookmark,
  Download,
  History,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Cover, Empty, SectionHeading } from "./catalogue";
import {
  clearReading,
  importLibrary,
  libraryFileLimit,
  readLibrary,
  toggleBookmark,
  useLibrary,
  type Reading,
} from "@/lib/local";
import type { TitleCard } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";

function LibraryRow({
  manga,
  reading,
  remove,
}: {
  manga: TitleCard;
  reading?: Reading;
  remove?: () => void;
}) {
  return (
    <li className="library-row">
      <Link
        prefetch={false}
        href={reading ? `/read/${reading.chapterId}` : `/manga/${manga.id}`}
      >
        <Cover manga={manga} />
        <div>
          <strong>{manga.title || t.untitled}</strong>
          {reading && (
            <>
              <p>
                {reading.chapterLabel} <span aria-hidden>·</span>{" "}
                {t.reader.position(reading.page + 1, reading.total)}
              </p>
              <progress
                aria-label={reading.chapterLabel}
                value={reading.page + 1}
                max={reading.total}
              />
            </>
          )}
        </div>
        {!remove && <ArrowRight size={17} aria-hidden />}
      </Link>
      {remove && (
        <button
          type="button"
          className="icon-button"
          aria-label={reading ? t.shelf.removeHistory : t.shelf.remove}
          onClick={remove}
        >
          <X size={17} aria-hidden />
        </button>
      )}
    </li>
  );
}

export function ContinueReading() {
  const { history } = useLibrary();
  const latest = [
    ...new Map(
      [...history].reverse().map((item) => [item.manga.id, item]),
    ).values(),
  ]
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 3);
  if (!latest.length) return null;
  return (
    <section className="shelf">
      <SectionHeading title={t.home.continue} href="/library" />
      <ul className="continue-grid">
        {latest.map((reading) => (
          <LibraryRow
            key={reading.chapterId}
            reading={reading}
            manga={reading.manga}
          />
        ))}
      </ul>
    </section>
  );
}

export function Library() {
  const { bookmarks, history } = useLibrary();
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");

  function exportJson() {
    const data = new Blob([JSON.stringify(readLibrary())], {
      type: "application/json",
    });
    if (data.size > libraryFileLimit) {
      setNotice(t.shelf.exportTooLarge);
      return;
    }
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = "folio-library.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="inner-page library-page">
      <h1>{t.shelf.title}</h1>
      <p className="lead">{t.shelf.subtitle}</p>
      <div className="actions library-actions">
        <button type="button" className="button" onClick={exportJson}>
          <Download size={17} aria-hidden />
          {t.shelf.export}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => fileInput.current?.click()}
        >
          <Upload size={17} aria-hidden />
          {t.shelf.import}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            try {
              const result =
                file.size <= libraryFileLimit
                  ? importLibrary(await file.text())
                  : "invalid";
              if (result !== "invalid")
                document.documentElement.dataset.theme = readLibrary().theme;
              setNotice(t.shelf[result]);
            } catch {
              setNotice(t.shelf.invalid);
            }
          }}
        />
        <span role="status" className="muted">
          {notice}
        </span>
      </div>
      <div className="library-columns">
        <section>
          <h2>
            <Bookmark size={20} aria-hidden />
            {t.shelf.bookmarks}
          </h2>
          {bookmarks.length ? (
            <ul>
              {bookmarks.map((manga) => (
                <LibraryRow
                  key={manga.id}
                  manga={manga}
                  remove={() => toggleBookmark(manga)}
                />
              ))}
            </ul>
          ) : (
            <Empty title={t.shelf.noBookmarks}>
              <Link className="text-link" href="/">
                {t.shelf.open}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </Empty>
          )}
        </section>
        <section>
          <h2>
            <History size={20} aria-hidden />
            {t.shelf.history}
          </h2>
          {history.length ? (
            <ul>
              {history.map((reading) => (
                <LibraryRow
                  key={reading.chapterId}
                  reading={reading}
                  manga={reading.manga}
                  remove={() => clearReading(reading.chapterId)}
                />
              ))}
            </ul>
          ) : (
            <Empty title={t.shelf.noHistory} />
          )}
        </section>
      </div>
    </div>
  );
}
