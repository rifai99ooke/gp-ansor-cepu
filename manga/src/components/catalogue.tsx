import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import type { TitleCard } from "@/lib/mangadex/types";
import { t } from "@/lib/strings";

export function Cover({
  manga,
  large = false,
  priority = false,
}: {
  manga: TitleCard;
  large?: boolean;
  priority?: boolean;
}) {
  const source = large ? manga.coverLarge : manga.cover;
  const alt = t.coverAlt(manga.title);
  if (large && source && manga.cover) {
    const { props } = getImageProps({
      src: source,
      alt,
      width: 512,
      height: 768,
      unoptimized: true,
      loading: priority ? "eager" : "lazy",
      fetchPriority: priority ? "high" : undefined,
    });
    return (
      <div className="cover">
        <picture>
          <source media="(max-width: 580px)" srcSet={manga.cover} />
          <img {...props} alt={alt} />
        </picture>
      </div>
    );
  }
  return (
    <div className="cover">
      {source ? (
        <Image
          unoptimized
          src={source}
          alt={alt}
          width={large ? 512 : 256}
          height={large ? 768 : 384}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
        />
      ) : (
        <BookOpen size={28} aria-label={t.noCover} role="img" />
      )}
    </div>
  );
}

// Alasan dari hasil pemeringkatan dipasangkan ke kartu berdasarkan ID manga.
export function CoverGrid({
  items,
  priority = false,
  reasons,
}: {
  items: TitleCard[];
  priority?: boolean;
  reasons?: ReadonlyMap<string, string>;
}) {
  return (
    <ul className="cover-grid">
      {items.map((manga, index) => (
        <li key={manga.id}>
          <Link
            href={`/manga/${manga.id}`}
            prefetch={false}
            className="cover-card"
          >
            <Cover manga={manga} priority={priority && index === 0} />
            <h3>{manga.title || t.untitled}</h3>
            <span className="card-meta">
              {t.statuses[manga.status]}
              {manga.year && (
                <>
                  {" "}
                  <span aria-hidden>·</span> {manga.year}
                </>
              )}
            </span>
            {reasons?.has(manga.id) && (
              <span className="card-meta recommendation-reason">
                {reasons.get(manga.id)}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function GridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="cover-grid skeleton-grid" role="status" aria-live="polite">
      <span className="sr-only">{t.loading}</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden>
          <div className="cover skeleton" />
          <div className="skeleton skeleton-text" />
          <div className="skeleton skeleton-meta" />
        </div>
      ))}
    </div>
  );
}

export function SectionHeading({
  title,
  href,
}: {
  title: string;
  href?: string;
}) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {href && (
        <Link href={href} prefetch={false} className="text-link">
          {t.home.browse}
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function BackLink({
  href = "/",
  children = t.detail.back,
}: {
  href?: string;
  children?: string;
}) {
  return (
    <Link className="text-link back-link" href={href} prefetch={false}>
      <ArrowLeft size={17} aria-hidden />
      {children}
    </Link>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <p>{title}</p>
      {children}
    </div>
  );
}
