import type {
  RecommendationCandidate,
  RecommendationModel,
  RecommendationGenre,
} from "./mangadex/types";
import { synopsisFeatures, type SynopsisFeatures } from "./synopsis-features";

export const maxSynopsisVocabulary = 3_000;

export type CorpusTitle = {
  id: string;
  genreIds: string[];
  synopsis?: string;
};

export type ProfileTitle = {
  title: string;
  genres: RecommendationGenre[];
  synopsis?: SynopsisFeatures;
  weight: number;
};

export type MatchReason = {
  kind: "match";
  source: string;
  tags: string[];
  basis?: "synopsis";
};

function inverseDocumentFrequency(
  documents: string[][],
  minFrequency = 1,
  limit = Infinity,
) {
  const counts = new Map<string, number>();
  for (const document of documents) {
    for (const term of new Set(document))
      counts.set(term, (counts.get(term) ?? 0) + 1);
  }

  return Object.fromEntries(
    [...counts]
      .filter(([, count]) => count >= minFrequency)
      .sort(([left, a], [right, b]) => b - a || left.localeCompare(right, "en"))
      .slice(0, limit)
      .map(([term, count]) => [
        term,
        1 + Math.log((documents.length + 1) / (count + 1)),
      ]),
  );
}

export function buildIdf(corpus: CorpusTitle[], language: string) {
  const titles = [
    ...new Map(corpus.map((title) => [title.id, title])).values(),
  ];
  const genres = titles.map(({ genreIds }) => genreIds);
  const synopses = titles.flatMap(({ synopsis }) => {
    const summary = synopsisFeatures(synopsis, language);
    return summary ? [summary.terms.map(([term]) => term)] : [];
  });

  return {
    documents: { tags: genres.length, synopsis: synopses.length },
    tagIdf: inverseDocumentFrequency(genres),
    synopsisIdf: inverseDocumentFrequency(synopses, 2, maxSynopsisVocabulary),
  };
}

type Vector = Map<string, number>;

function vectorsFor(
  genres: RecommendationGenre[],
  synopsis: SynopsisFeatures | undefined,
  model: RecommendationModel,
) {
  const genreWeights = new Map(
    genres.map(({ id }) => {
      const genreId = id.toLowerCase();
      const idf = Object.hasOwn(model.tagIdf, genreId)
        ? model.tagIdf[genreId]
        : 1;
      return [genreId, idf];
    }),
  );
  const synopsisTfidf: Vector = new Map();
  if (
    synopsis?.language === model.language &&
    synopsis.analyzerVersion === model.analyzerVersion
  ) {
    for (const [term, frequency] of synopsis.terms) {
      if (Object.hasOwn(model.synopsisIdf, term))
        synopsisTfidf.set(term, frequency * model.synopsisIdf[term]);
    }
  }
  return { genres: genreWeights, synopsis: synopsisTfidf };
}

function distribute(vector: Vector, weight: number): Vector {
  let total = 0;
  for (const value of vector.values()) total += value;
  return new Map(
    [...vector].map(([term, value]) => [term, weight * (value / total)]),
  );
}

function sumVectors(vectors: Vector[]) {
  const values: Vector = new Map();
  for (const vector of vectors) {
    for (const [term, value] of vector)
      values.set(term, (values.get(term) ?? 0) + value);
  }
  return { values, norm: Math.hypot(...values.values()) };
}

function dot(candidate: Vector, profile: Vector) {
  let sum = 0;
  for (const [term, value] of candidate)
    sum += value * (profile.get(term) ?? 0);
  return sum;
}

function cosine(candidate: Vector, profile: ReturnType<typeof sumVectors>) {
  if (!candidate.size || !profile.norm) return null;
  const value =
    dot(candidate, profile.values) /
    (Math.hypot(...candidate.values()) * profile.norm);
  // Preserve the popularity tie-break when rounding error separates equal scores.
  return Math.round(value * 1e12) / 1e12;
}

export function createContentScorer(
  profile: ProfileTitle[],
  model: RecommendationModel,
) {
  const sources = profile.map((source) => {
    const values = vectorsFor(source.genres, source.synopsis, model);
    return {
      source,
      genres: distribute(values.genres, source.weight),
      synopsis: distribute(values.synopsis, source.weight),
    };
  });
  const genreProfile = sumVectors(sources.map(({ genres }) => genres));
  const synopsisProfile = sumVectors(sources.map(({ synopsis }) => synopsis));

  return (manga: RecommendationCandidate, genres: RecommendationGenre[]) => {
    const candidate = vectorsFor(genres, manga.synopsisFeatures, model);
    const genreScore = cosine(candidate.genres, genreProfile);
    const synopsisScore = cosine(candidate.synopsis, synopsisProfile);
    const genreContribution =
      (genreScore ?? 0) * (synopsisScore === null ? 1 : 0.6);
    const synopsisContribution =
      (synopsisScore ?? 0) * (genreScore === null ? 1 : 0.4);
    const score = genreContribution + synopsisContribution;
    const basis =
      synopsisContribution > genreContribution ? "synopsis" : "genres";
    let strongest: ProfileTitle | undefined;
    let highest = 0;
    if (score > 0) {
      for (const source of sources) {
        const contribution = dot(candidate[basis], source[basis]);
        if (contribution > highest) {
          highest = contribution;
          strongest = source.source;
        }
      }
    }

    let reason: MatchReason | undefined;
    if (strongest) {
      const sharedGenres = strongest.genres
        .filter(({ id }) => candidate.genres.has(id.toLowerCase()))
        .sort(
          (a, b) =>
            candidate.genres.get(b.id.toLowerCase())! -
              candidate.genres.get(a.id.toLowerCase())! ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 2)
        .map(({ name }) => name);
      reason =
        basis === "synopsis"
          ? { kind: "match", source: strongest.title, tags: [], basis }
          : { kind: "match", source: strongest.title, tags: sharedGenres };
    }
    return { score, reason };
  };
}
