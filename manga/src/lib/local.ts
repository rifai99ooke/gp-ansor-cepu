"use client";

import { useSyncExternalStore } from "react";
import type { TitleCard } from "./mangadex/types";
import { isSynopsisFeatures, type SynopsisFeatures } from "./synopsis-features";

export type Reading = {
  manga: TitleCard;
  chapterId: string;
  chapterLabel: string;
  page: number;
  total: number;
  updated: number;
};
export type ReaderSettings = {
  mode: "vertical" | "single" | "double";
  direction: "ltr" | "rtl";
  fit: "width" | "height" | "original";
  quality: "data" | "data-saver";
};
export type Theme = "light" | "dark";
type Library = {
  version: 1;
  bookmarks: TitleCard[];
  history: Reading[];
  synopses?: Record<string, SynopsisFeatures>;
  settings: ReaderSettings;
  theme: Theme;
};

export const libraryFileLimit = 16 * 1024 * 1024;
const maxLibrarySynopses = 40;
const key = "folio.library.v1";
const updateEvent = "folio:library";
const defaults: Library = {
  version: 1,
  bookmarks: [],
  history: [],
  settings: {
    mode: "vertical",
    direction: "ltr",
    fit: "width",
    quality: "data",
  },
  theme: "light",
};
const validId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const oneOf = <T extends string>(
  value: unknown,
  choices: readonly T[],
): value is T =>
  typeof value === "string" && choices.some((choice) => choice === value);
function validCover(value: unknown, id: string) {
  if (value === null) return true;
  if (typeof value !== "string" || !value.startsWith(`/api/cover/${id}/`))
    return false;
  return /^(256|512|original)\/[a-z0-9][a-z0-9_-]{0,170}\.(?:jpe?g|png|webp|gif|avif)$/i.test(
    value.slice(id.length + 12),
  );
}
function validTitle(value: unknown): value is TitleCard {
  return (
    object(value) &&
    validId(value.id) &&
    typeof value.title === "string" &&
    value.title.length <= 1000 &&
    validCover(value.cover, value.id) &&
    validCover(value.coverLarge, value.id) &&
    (value.year === null || Number.isInteger(value.year)) &&
    oneOf(value.status, ["ongoing", "completed", "hiatus", "cancelled"]) &&
    // Tag opsional menjaga impor Library lama tetap valid sebagai sumber minat.
    (value.recommendationTags === undefined ||
      (Array.isArray(value.recommendationTags) &&
        value.recommendationTags.length <= 100 &&
        value.recommendationTags.every(
          (tag: unknown) =>
            object(tag) &&
            validId(tag.id) &&
            typeof tag.name === "string" &&
            tag.name.length > 0 &&
            tag.name.length <= 120 &&
            oneOf(tag.group, ["genre", "theme"]),
        )))
  );
}
function validReading(value: unknown): value is Reading {
  return (
    object(value) &&
    validTitle(value.manga) &&
    validId(value.chapterId) &&
    typeof value.chapterLabel === "string" &&
    value.chapterLabel.length <= 200 &&
    typeof value.page === "number" &&
    Number.isInteger(value.page) &&
    value.page >= 0 &&
    typeof value.total === "number" &&
    Number.isInteger(value.total) &&
    value.total > value.page &&
    typeof value.updated === "number" &&
    Number.isFinite(value.updated)
  );
}
function parseSynopses(value: unknown) {
  if (value === undefined) return undefined;
  if (!object(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > maxLibrarySynopses) return null;
  const synopses: Record<string, SynopsisFeatures> = {};
  for (const [id, feature] of entries) {
    if (!validId(id) || !isSynopsisFeatures(feature)) return null;
    const { language, analyzerVersion, terms } = feature;
    synopses[id.toLowerCase()] = { language, analyzerVersion, terms };
  }
  return synopses;
}

function parse(value: string): Library | null {
  try {
    const data: unknown = JSON.parse(value);
    if (
      !object(data) ||
      data.version !== 1 ||
      !Array.isArray(data.bookmarks) ||
      !Array.isArray(data.history) ||
      !object(data.settings)
    )
      return null;
    const { mode, direction, fit, quality } = data.settings;
    const synopses = parseSynopses(data.synopses);
    if (
      synopses === null ||
      !data.bookmarks.every(validTitle) ||
      !data.history.every(validReading) ||
      !oneOf(mode, ["vertical", "single", "double"]) ||
      !oneOf(direction, ["ltr", "rtl"]) ||
      !oneOf(fit, ["width", "height", "original"]) ||
      !oneOf(quality, ["data", "data-saver"]) ||
      !oneOf(data.theme, ["system", "light", "dark"])
    )
      return null;
    const theme: Theme = data.theme === "dark" ? "dark" : "light";
    return {
      version: 1,
      bookmarks: [
        ...new Map(data.bookmarks.map((entry) => [entry.id, entry])).values(),
      ].slice(0, 500),
      history: [
        ...new Map(
          data.history.map((entry) => [entry.chapterId, entry]),
        ).values(),
      ]
        .sort((a, b) => b.updated - a.updated)
        .slice(0, 500),
      synopses,
      settings: { mode, direction, fit, quality },
      theme,
    };
  } catch {
    return null;
  }
}

let raw: string | null | undefined;
let snapshot = defaults;

export function readLibrary() {
  if (typeof window === "undefined") return defaults;
  try {
    const value = localStorage.getItem(key);
    if (raw !== value) {
      raw = value;
      snapshot = value ? (parse(value) ?? defaults) : defaults;
    }
  } catch {
    // Restricted storage keeps an in-memory session.
  }
  return snapshot;
}
function retainSynopses({ bookmarks, history, synopses }: Library) {
  if (!synopses) return;
  // Keep synopsis data for the titles most likely to form the next profile.
  const ids = new Set(
    [
      ...bookmarks.slice(0, 10),
      ...history.filter(({ page }) => page > 0).map(({ manga }) => manga),
      ...bookmarks.slice(10),
      ...history.map(({ manga }) => manga),
    ].map(({ id }) => id.toLowerCase()),
  );
  const kept: Record<string, SynopsisFeatures> = {};
  let count = 0;
  for (const id of ids) {
    if (!synopses[id]) continue;
    kept[id] = synopses[id];
    if (++count === maxLibrarySynopses) break;
  }
  return count ? kept : undefined;
}

function rememberSynopsis(
  library: Library,
  mangaId: string,
  synopsis?: SynopsisFeatures,
) {
  const { synopses } = library;
  if (!synopsis) return synopses;
  const id = mangaId.toLowerCase();
  const previous = synopses?.[id];
  if (
    previous?.language === synopsis.language &&
    previous.analyzerVersion === synopsis.analyzerVersion &&
    previous.terms.length === synopsis.terms.length &&
    previous.terms.every(
      ([term, count], index) =>
        term === synopsis.terms[index][0] && count === synopsis.terms[index][1],
    )
  )
    return synopses;
  return { ...synopses, [id]: synopsis };
}

function storeLibrary(value: Library) {
  const json = JSON.stringify(value);
  try {
    localStorage.setItem(key, json);
    raw = json;
    return true;
  } catch {
    return false;
  }
}

function save(value: Library) {
  snapshot = value.synopses
    ? { ...value, synopses: retainSynopses(value) }
    : value;
  const saved = storeLibrary(snapshot);
  // Leave synopsis data available for the session if storage only fits the core Library.
  if (
    !saved &&
    !(snapshot.synopses && storeLibrary({ ...snapshot, synopses: undefined }))
  ) {
    try {
      raw = localStorage.getItem(key);
    } catch {}
  }
  window.dispatchEvent(new Event(updateEvent));
  return saved;
}
function subscribe(callback: () => void) {
  window.addEventListener(updateEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(updateEvent, callback);
    window.removeEventListener("storage", callback);
  };
}
// Pemberitahuan perubahan Library membuat rak rekomendasi aktif memperbarui profilnya.
export const useLibrary = () =>
  useSyncExternalStore(subscribe, readLibrary, () => defaults);

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  save({ ...readLibrary(), theme });
}
// Bookmark baru masuk di depan, sesuai pemilihan 10 bookmark pertama untuk profil minat.
export function toggleBookmark(manga: TitleCard, synopsis?: SynopsisFeatures) {
  const current = readLibrary();
  const existing = current.bookmarks.some(({ id }) => id === manga.id);
  save({
    ...current,
    bookmarks: existing
      ? current.bookmarks.filter(({ id }) => id !== manga.id)
      : [manga, ...current.bookmarks].slice(0, 500),
    synopses: existing
      ? current.synopses
      : rememberSynopsis(current, manga.id, synopsis),
  });
}
export function clearReading(chapterId: string) {
  const current = readLibrary();
  save({
    ...current,
    history: current.history.filter((entry) => entry.chapterId !== chapterId),
  });
}
export function updateReading(
  entry: Omit<Reading, "updated">,
  synopsis?: SynopsisFeatures,
) {
  const current = readLibrary();
  const synopses = rememberSynopsis(current, entry.manga.id, synopsis);
  const [latest] = current.history;
  // Progres lama tetap bisa memperoleh genre meskipun posisi halaman sama.
  if (
    latest?.chapterId === entry.chapterId &&
    latest.page === entry.page &&
    latest.total === entry.total &&
    synopses === current.synopses &&
    (latest.manga.recommendationTags?.some(({ group }) => group === "genre") ||
      !entry.manga.recommendationTags?.some(({ group }) => group === "genre"))
  )
    return;
  save({
    ...current,
    synopses,
    history: [
      { ...entry, updated: Date.now() },
      ...current.history.filter(
        ({ chapterId }) => chapterId !== entry.chapterId,
      ),
    ].slice(0, 500),
  });
}
export function updateSettings(change: Partial<ReaderSettings>) {
  const current = readLibrary();
  save({ ...current, settings: { ...current.settings, ...change } });
}
export function importLibrary(
  json: string,
): "imported" | "temporary" | "invalid" {
  const incoming = parse(json);
  if (!incoming) return "invalid";
  const current = readLibrary();
  const history = new Map(
    current.history.map((item) => [item.chapterId, item]),
  );
  for (const entry of incoming.history) {
    if ((history.get(entry.chapterId)?.updated ?? -Infinity) < entry.updated)
      history.set(entry.chapterId, entry);
  }
  const saved = save({
    ...incoming,
    synopses: { ...incoming.synopses, ...current.synopses },
    bookmarks: [
      ...new Map(
        [...incoming.bookmarks, ...current.bookmarks].map((entry) => [
          entry.id,
          entry,
        ]),
      ).values(),
    ].slice(0, 500),
    history: [...history.values()]
      .sort((a, b) => b.updated - a.updated)
      .slice(0, 500),
  });
  return saved ? "imported" : "temporary";
}
