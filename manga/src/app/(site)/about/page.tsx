import type { Metadata } from "next";
import { config } from "@/lib/mangadex";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: t.about };

export default function About() {
  const copy = t.aboutPage;
  return (
    <article className="inner-page prose-page">
      <h1>{copy.title}</h1>
      <p className="lead">{copy.intro}</p>
      <section>
        <h2>{copy.source}</h2>
        <p>{copy.sourceCopy}</p>
        <a href="https://api.mangadex.org/docs/" rel="noreferrer">
          {copy.docs}
        </a>
      </section>
      <section>
        <h2>{copy.groups}</h2>
        <p>{copy.groupCopy}</p>
      </section>
      <section>
        <h2>{copy.privacy}</h2>
        <p>{copy.privacyCopy}</p>
      </section>
      <section>
        <h2>{copy.removal}</h2>
        <p>{copy.removalCopy}</p>
        {config.takedownEmail ? (
          <a href={`mailto:${config.takedownEmail}`}>{copy.contact}</a>
        ) : (
          <p>{copy.noContact}</p>
        )}
      </section>
    </article>
  );
}
