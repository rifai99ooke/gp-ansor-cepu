"use client";

import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SyntheticEvent } from "react";
import type { FeaturedTitle } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";
import { Cover } from "./catalogue";

const rotationInterval = 5000;
const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(notify: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

function subscribeToVisibility(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
}

export function SpotlightSlides({
  slides,
  heading: Heading,
}: {
  slides: FeaturedTitle[];
  heading: "h1" | "h2";
}) {
  const [index, setIndex] = useState(0);
  const [artwork, setArtwork] = useState<{
    shown: FeaturedTitle;
    previous: FeaturedTitle | null;
  }>({ shown: slides[0], previous: null });
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(true);
  const feature = useRef<HTMLDivElement>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );
  const tabVisible = useSyncExternalStore(
    subscribeToVisibility,
    () => !document.hidden,
    () => true,
  );

  const current = index % slides.length;
  const manga = slides[current];
  const incoming = artwork.shown.id !== manga.id;
  const previous = incoming ? artwork.shown : artwork.previous;
  const layers = previous ? [previous, manga] : [manga];
  const next = slides[(current + 1) % slides.length];
  const playing =
    !reducedMotion &&
    tabVisible &&
    inView &&
    !hovered &&
    !focused &&
    slides.length > 1;

  useEffect(() => {
    if (!feature.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting && entry.intersectionRatio >= 0.15);
      },
      { threshold: 0.15 },
    );
    observer.observe(feature.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const advance = window.setTimeout(
      () => setIndex((current) => current + 1),
      rotationInterval,
    );
    const preload = window.setTimeout(() => {
      const source = window.matchMedia("(max-width: 580px)").matches
        ? next.cover
        : next.coverLarge;
      if (!source) return;
      const image = new window.Image();
      image.fetchPriority = "low";
      image.src = source;
    }, rotationInterval / 2);
    return () => {
      window.clearTimeout(advance);
      window.clearTimeout(preload);
    };
  }, [current, next, playing]);

  function move(direction: number) {
    setIndex((index) => (index + direction + slides.length) % slides.length);
  }

  function reveal(layer: HTMLDivElement) {
    if (!layer.isConnected || !layer.hasAttribute("data-pending")) return;
    setArtwork((current) =>
      current.shown.id === manga.id
        ? current
        : { shown: manga, previous: current.shown },
    );
  }

  function onArtworkLoad(event: SyntheticEvent<HTMLDivElement>) {
    const layer = event.currentTarget;
    const image = event.target;
    if (
      !(image instanceof HTMLImageElement) ||
      !layer.hasAttribute("data-pending")
    )
      return;
    void image.decode().then(
      () => reveal(layer),
      () => reveal(layer),
    );
  }

  function layerState(slide: FeaturedTitle) {
    const selected = slide.id === manga.id;
    return {
      "data-pending": selected && incoming ? "" : undefined,
      "data-fading": selected && !incoming && previous ? "" : undefined,
    };
  }

  return (
    <>
      <div className="spotlight-backdrop" aria-hidden>
        {layers.map((slide) => (
          <div
            key={slide.id}
            className="spotlight-art"
            style={{ backgroundImage: `url("${slide.coverLarge}")` }}
            {...layerState(slide)}
          />
        ))}
      </div>
      <div
        className="spotlight-feature"
        ref={feature}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <div className="spotlight-cover">
          {layers.map((slide) => (
            <div
              key={slide.id}
              className="spotlight-art"
              aria-hidden={slide.id !== manga.id}
              onLoadCapture={onArtworkLoad}
              onErrorCapture={(event) => reveal(event.currentTarget)}
              {...layerState(slide)}
            >
              <Cover manga={slide} large priority />
            </div>
          ))}
        </div>
        <div className="spotlight-heading">
          <Heading title={manga.title} aria-live={playing ? "off" : "polite"}>
            {manga.title}
          </Heading>
          {manga.genres.length > 0 && (
            <ul className="spotlight-genres">
              {manga.genres.map((genre) => (
                <li key={genre}>{genre}</li>
              ))}
            </ul>
          )}
        </div>
        <p className="spotlight-synopsis">
          {manga.synopsis || t.home.synopsisUnavailable}
        </p>
        <div className="spotlight-actions">
          <Link
            href={`/manga/${manga.id}`}
            prefetch={false}
            className="button primary"
          >
            {t.home.viewManga}
            <ArrowRight size={17} aria-hidden />
          </Link>
          {slides.length > 1 && (
            <div
              className="spotlight-controls"
              role="group"
              aria-label={t.home.spotlightControls}
            >
              <button
                type="button"
                className="icon-button"
                aria-label={t.home.previousSpotlight}
                onClick={() => move(-1)}
              >
                <ChevronLeft size={17} aria-hidden />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={t.home.nextSpotlight}
                onClick={() => move(1)}
              >
                <ChevronRight size={17} aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
