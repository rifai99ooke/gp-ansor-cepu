"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  CoverGrid,
  GridSkeleton,
  SectionHeading,
} from "@/components/catalogue";
import { useLibrary } from "@/lib/local";
import type { RecommendationCandidates } from "@/lib/mangadex/types";
import { recommend, recommendationLayouts } from "@/lib/recommendations";
import { t } from "@/lib/strings";

const empty: RecommendationCandidates = { candidates: [] };
const desktopQuery = "(width > 1000px)";
const desktopLimit =
  recommendationLayouts.desktop.matchSlots +
  recommendationLayouts.desktop.exploreSlots;

function subscribeToDesktop(notify: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function Recommended({
  popularIds,
  elsewhereIds,
}: {
  popularIds: string[];
  elsewhereIds: string[];
}) {
  const { bookmarks, history, synopses } = useLibrary();
  // Pergantian ukuran layar mengubah kuota algoritma menjadi 8 + 4 atau 4 + 2.
  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
  const [catalogue, setCatalogue] = useState<RecommendationCandidates | null>(
    null,
  );

  // Kandidat publik dimuat sekali per pemasangan komponen, lalu diperingkat di browser
  // menggunakan bookmark dan progres dari Library lokal.
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/catalogue/recommendations", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return empty;
        const result: RecommendationCandidates | null = await response.json();
        return Array.isArray(result?.candidates) ? result : empty;
      })
      .then((result) => {
        if (!controller.signal.aborted) setCatalogue(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogue(empty);
      });
    return () => controller.abort();
  }, []);

  // Tanggal UTC diperbarui pada render berikutnya, termasuk setelah Library berubah.
  const day = new Date().toISOString().slice(0, 10);
  // Perubahan Library menghitung ulang pilihan memakai kandidat yang sudah dimuat.
  const picks = useMemo(
    () =>
      recommend({
        candidates: (catalogue ?? empty).candidates,
        model: catalogue?.model,
        bookmarks,
        history,
        synopses,
        popularIds,
        elsewhereIds,
        day,
        layout: isDesktop ? "desktop" : "compact",
      }),
    [
      bookmarks,
      catalogue,
      day,
      elsewhereIds,
      history,
      isDesktop,
      popularIds,
      synopses,
    ],
  );

  if (catalogue && !picks.length) return null;
  const reasons = new Map(
    picks.map(({ manga, reason }) => [
      manga.id,
      reason.kind === "match"
        ? reason.basis === "synopsis"
          ? t.home.similarSynopsis(reason.source)
          : t.home.similarTo(reason.source, reason.tags)
        : reason.kind === "explore"
          ? t.home.explorePick
          : t.home.dailyPick,
    ]),
  );

  return (
    <section
      className="shelf recommended-shelf"
      aria-label={t.home.recommended}
    >
      <SectionHeading title={t.home.recommended} />
      {catalogue ? (
        <CoverGrid items={picks.map(({ manga }) => manga)} reasons={reasons} />
      ) : (
        <GridSkeleton count={desktopLimit} />
      )}
    </section>
  );
}
