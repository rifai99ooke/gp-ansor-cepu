import type { Metadata } from "next";
import localFont from "next/font/local";
import { config } from "@/lib/mangadex";
import { t } from "@/lib/strings";
import "./globals.css";

const geist = localFont({
  src: "../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  display: "swap",
  variable: "--font-geist",
});

export const metadata: Metadata = {
  metadataBase: config.siteUrl,
  title: { default: config.name, template: `%s · ${config.name}` },
  description: t.appDescription,
};

const initializeTheme =
  "try{const s=JSON.parse(localStorage.getItem('folio.library.v1'));document.documentElement.dataset.theme=(s&&s.theme==='dark')?'dark':'light'}catch{document.documentElement.dataset.theme='light'}";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
