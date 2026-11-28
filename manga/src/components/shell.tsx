"use client";

import { BookOpen, Bookmark, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { readLibrary, setTheme, useLibrary } from "@/lib/local";
import { t } from "@/lib/strings";
import { SearchInput } from "./search-controls";

export function ShellHeader({ name }: { name: string }) {
  const path = usePathname();
  const { theme } = useLibrary();
  useEffect(() => {
    document.documentElement.dataset.theme = readLibrary().theme;
  }, [theme]);
  const Icon = theme === "dark" ? Moon : Sun;
  return (
    <header className="site-header">
      <div className="container-shell header-inner">
        <Link className="wordmark" href="/">
          <BookOpen size={23} aria-hidden />
          {name}
        </Link>
        <div className="header-actions">
          <SearchInput />
          <Link
            className="icon-button header-library"
            href="/library"
            prefetch={false}
            aria-label={t.library}
            title={t.library}
            aria-current={path === "/library" ? "page" : undefined}
          >
            <Bookmark size={19} aria-hidden />
          </Link>
          <button
            type="button"
            className="icon-button theme-button"
            aria-label={t.theme}
            title={t.themes[theme]}
            onClick={() => {
              setTheme(theme === "dark" ? "light" : "dark");
            }}
          >
            <Icon size={19} aria-hidden />
          </button>
        </div>
      </div>
    </header>
  );
}
