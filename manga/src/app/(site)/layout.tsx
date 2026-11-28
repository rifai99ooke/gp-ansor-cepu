import Link from "next/link";
import { ShellHeader } from "@/components/shell";
import { config } from "@/lib/mangadex";
import { t } from "@/lib/strings";

export default function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        {t.skip}
      </a>
      <ShellHeader name={config.name} />
      <main id="main" className="container-shell main-shell">
        {children}
      </main>
      <footer className="site-footer">
        <div className="container-shell footer-inner">
          <p>
            <a href="https://mangadex.org" rel="noreferrer">
              {t.credit}
            </a>{" "}
            <span aria-hidden>·</span> {t.independent}
          </p>
          <Link href="/about">{t.about}</Link>
        </div>
      </footer>
    </div>
  );
}
