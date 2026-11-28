"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import type { Search as SearchState } from "@/lib/mangadex/query";
import { t } from "@/lib/strings";

export function SearchInput() {
  return (
    <Suspense fallback={<SearchForm query="" />}>
      <SearchFromUrl />
    </Suspense>
  );
}

function SearchFromUrl() {
  const params = useSearchParams();
  const query = params.get("q")?.trim().slice(0, 120) ?? "";
  return <SearchForm query={query} />;
}

function SearchForm({ query }: { query: string }) {
  const router = useRouter();
  const path = usePathname();
  const previousPath = useRef(path);
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const pathChanged = previousPath.current !== path;
    previousPath.current = path;
    if (
      input.current &&
      (pathChanged || document.activeElement !== input.current)
    )
      input.current.value = query;
  }, [path, query]);
  useEffect(() => {
    const syncHistory = () => {
      clearTimeout(timeout.current);
      if (input.current)
        input.current.value =
          new URLSearchParams(window.location.search).get("q") || "";
    };
    window.addEventListener("popstate", syncHistory);
    return () => {
      clearTimeout(timeout.current);
      window.removeEventListener("popstate", syncHistory);
    };
  }, [path]);

  function submit(q: string, replace: boolean) {
    const params = new URLSearchParams(
      path === "/" ? window.location.search : "",
    );
    const previous = params.get("q");
    if (q.trim()) params.set("q", q.trim());
    else params.delete("q");
    if (previous !== params.get("q")) params.delete("page");
    const url = params.size ? "/?" + params.toString() : "/";
    if (replace && path === "/") router.replace(url, { scroll: false });
    else router.push(url, { scroll: path !== "/" });
  }

  return (
    <form
      action="/"
      role="search"
      className="header-search"
      onSubmit={(event) => {
        event.preventDefault();
        clearTimeout(timeout.current);
        submit(input.current?.value || "", false);
      }}
    >
      <Search className="header-search-icon" size={16} aria-hidden />
      <input
        ref={input}
        name="q"
        type="search"
        maxLength={120}
        defaultValue={query}
        placeholder={t.home.placeholder}
        aria-label={t.home.placeholder}
        onChange={(event) => {
          const value = event.currentTarget.value;
          clearTimeout(timeout.current);
          timeout.current = setTimeout(() => submit(value, true), 350);
        }}
      />
      <button className="button primary" type="submit" aria-label={t.search}>
        <span className="search-submit-label">{t.search}</span>
        <Search className="search-submit-icon" size={15} aria-hidden />
      </button>
    </form>
  );
}

type Tag = { id: string; name: string };
export function SearchFilters({
  state,
  tags,
}: {
  state: SearchState;
  tags: Tag[];
}) {
  const router = useRouter();
  const { sort, status, demographic, include, exclude } = state;
  return (
    <details className="search-filters">
      <summary className="button">
        <SlidersHorizontal size={17} aria-hidden />
        {t.results.filters}
      </summary>
      <form
        action="/"
        key={JSON.stringify([sort, status, demographic, include, exclude])}
        onSubmit={(event) => {
          event.preventDefault();
          const params = new URLSearchParams();
          new FormData(event.currentTarget).forEach((value, key) => {
            if (value) params.append(key, String(value));
          });
          router.push("/?" + params, { scroll: false });
        }}
      >
        <input type="hidden" name="q" value={state.q} />
        <div className="filter-fields">
          <label>
            {t.results.sort}
            <select name="sort" defaultValue={state.sort}>
              {Object.entries(t.results.sorts).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.results.status}
            <select name="status" defaultValue={state.status}>
              <option value="">{t.results.any}</option>
              {Object.entries(t.statuses).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.results.demographic}
            <select name="demographic" defaultValue={state.demographic}>
              <option value="">{t.results.any}</option>
              {Object.entries(t.results.demographics).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {tags.length > 0 && (
          <div className="tag-filters">
            {(["include", "exclude"] as const).map((kind) => (
              <details key={kind} open={state[kind].length > 0 || undefined}>
                <summary>{t.results[kind]}</summary>
                <fieldset className="tag-options">
                  <legend className="sr-only">{t.results[kind]}</legend>
                  {tags.map(({ id, name }) => (
                    <label key={id} className="filter-chip">
                      <input
                        type="checkbox"
                        name={kind}
                        value={id}
                        defaultChecked={state[kind].includes(id)}
                      />
                      <span className="chip">{name}</span>
                    </label>
                  ))}
                </fieldset>
              </details>
            ))}
          </div>
        )}
        <div className="actions">
          <button className="button primary" type="submit">
            {t.results.apply}
          </button>
          <Link
            href={state.q ? "/?" + new URLSearchParams({ q: state.q }) : "/"}
            className="button"
          >
            {t.results.clear}
          </Link>
        </div>
      </form>
    </details>
  );
}
