import type { Chapter } from "./mangadex/types";

export type Release = { key: string; chapters: Chapter[] };
export type Volume = { name: string | null; releases: Release[] };

export function groupChapters(chapters: Chapter[], resetOnVolume: boolean) {
  const volumes = new Map<string | null, Volume>();
  const releases = new Map<string, Release>();
  for (const chapter of chapters) {
    const number = chapter.number;
    const key =
      number === null
        ? chapter.id
        : JSON.stringify([resetOnVolume ? chapter.volume : null, number]);
    const existing = releases.get(key);
    if (existing) {
      existing.chapters.push(chapter);
      continue;
    }
    const release = { key, chapters: [chapter] };
    releases.set(key, release);
    const volume = volumes.get(chapter.volume);
    if (volume) volume.releases.push(release);
    else
      volumes.set(chapter.volume, {
        name: chapter.volume,
        releases: [release],
      });
  }
  return [...volumes.values()];
}

export function preferredRelease(
  release: Release | undefined,
  current?: Chapter,
) {
  const available =
    release?.chapters.filter(({ unavailable }) => !unavailable) ?? [];
  return (
    available.find(({ groupIds }) =>
      current?.groupIds.some((id) => groupIds.includes(id)),
    ) ||
    available.find(({ external }) => !external) ||
    available[0]
  );
}
