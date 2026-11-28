import type { ReactNode } from "react";
import type { FeaturedTitle } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";
import { SpotlightSlides } from "./spotlight-slides";

export async function Spotlight({
  data,
  heading = "h1",
  fallback = null,
}: {
  data: Promise<{ featured: FeaturedTitle[] } | null>;
  heading?: "h1" | "h2";
  fallback?: ReactNode;
}) {
  const slides = (await data)?.featured;
  return slides?.length ? (
    <SpotlightSlides slides={slides} heading={heading} />
  ) : (
    fallback
  );
}

export function SpotlightSkeleton() {
  return (
    <div className="spotlight-feature spotlight-skeleton" role="status">
      <span className="sr-only">{t.loading}</span>
      <div className="spotlight-cover cover skeleton" aria-hidden />
      <div className="spotlight-heading" aria-hidden>
        <div className="skeleton skeleton-text" />
        <div className="skeleton skeleton-meta" />
      </div>
      <div className="spotlight-synopsis" aria-hidden>
        <div className="skeleton skeleton-text" />
        <div className="skeleton skeleton-text" />
      </div>
      <div className="spotlight-actions skeleton action-skeleton" aria-hidden />
    </div>
  );
}
