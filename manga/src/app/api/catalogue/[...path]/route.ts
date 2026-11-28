import {
  config,
  getFeed,
  getReaderPages,
  getRecommendationCandidates,
  getTags,
  getTitle,
  getTitles,
  isUpstreamError,
  UpstreamError,
} from "@/lib/mangadex";
import { parseSearch, type SearchParams } from "@/lib/mangadex/query";
import { language, uuid } from "@/lib/mangadex/schema";
import { getRecommendationModel } from "@/lib/recommendation-index";

const listKeys = [
  "q",
  "sort",
  "status",
  "demographic",
  "include",
  "exclude",
  "page",
];

async function data(path: string[], query: URLSearchParams) {
  const [resource, id, subsection] = path;
  if (resource === "titles" && path.length === 1) {
    const values: SearchParams = {};
    for (const key of new Set(query.keys())) {
      if (!listKeys.includes(key)) throw new UpstreamError(400);
      const entries = query.getAll(key);
      if (key === "include" || key === "exclude") {
        if (
          entries.length > 12 ||
          entries.some((value) => !uuid.safeParse(value).success)
        )
          throw new UpstreamError(400);
        values[key] = entries;
      } else {
        if (entries.length > 1) throw new UpstreamError(400);
        values[key] = entries[0];
      }
    }
    return getTitles(parseSearch(values));
  }
  if (resource === "titles" && subsection === "chapters" && path.length === 3) {
    const lang = query.get("language") || config.language;
    if (
      !language.safeParse(lang).success ||
      query.size > Number(query.has("language"))
    )
      throw new UpstreamError(400);
    return getFeed(id, lang);
  }
  if (query.size) throw new UpstreamError(400);
  // Endpoint ini membagikan kandidat publik. Profil minat dihitung dari Library di browser.
  if (resource === "recommendations" && path.length === 1)
    return getRecommendationCandidates(await getRecommendationModel());
  if (resource === "titles" && path.length === 2) return getTitle(id);
  if (resource === "reader" && path.length === 2) return getReaderPages(id);
  if (resource === "tags" && path.length === 1) return getTags();
  throw new UpstreamError(404);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    return Response.json(
      await data((await params).path, new URL(request.url).searchParams),
      { headers },
    );
  } catch (error) {
    const status =
      isUpstreamError(error) && [400, 404, 429, 503].includes(error.status)
        ? error.status
        : 502;
    if (isUpstreamError(error) && error.retryAfter)
      headers.set("Retry-After", String(error.retryAfter));
    return Response.json({ error: status }, { status, headers });
  }
}

export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
