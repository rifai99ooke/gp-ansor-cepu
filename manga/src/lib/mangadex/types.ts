import type { SynopsisFeatures } from "../synopsis-features";

export type RecommendationTag = {
  id: string;
  name: string;
  // Library versi 1 dapat berisi tema dari versi rekomendasi sebelumnya.
  group: "genre" | "theme";
};

export type RecommendationGenre = RecommendationTag & { group: "genre" };

export type TitleCard = {
  id: string;
  title: string;
  cover: string | null;
  coverLarge: string | null;
  status: "ongoing" | "completed" | "hiatus" | "cancelled";
  year: number | null;
  // Opsional agar bookmark dan riwayat Library versi 1 yang lama tetap dapat dibaca.
  recommendationTags?: RecommendationTag[];
};

export type RecommendationCandidate = TitleCard & {
  tags: RecommendationTag[];
  synopsisFeatures?: SynopsisFeatures;
  // Posisi di daftar populer memecahkan skor sama. Judul dari newest saja memakai null.
  popularityRank: number | null;
};

export type RecommendationModel = {
  version: string;
  language: string;
  analyzerVersion: number;
  tagIdf: Record<string, number>;
  synopsisIdf: Record<string, number>;
};

export type RecommendationCandidates = {
  candidates: RecommendationCandidate[];
  model?: RecommendationModel;
};

export type FeaturedTitle = TitleCard & {
  synopsis: string;
  genres: string[];
};

export type TitleDetail = TitleCard & {
  description: string;
  synopsisFeatures?: SynopsisFeatures;
  officialEdition: string | null;
  altTitles: string[];
  authors: string[];
  artists: string[];
  languages: string[];
  tags: { id: string; name: string; group: string }[];
  resetOnVolume: boolean;
};

export type Chapter = {
  id: string;
  mangaId: string;
  number: string | null;
  volume: string | null;
  title: string | null;
  groups: string[];
  groupIds: string[];
  language: string;
  date: string;
  unavailable: boolean;
} & (
  | { external: true; externalLink: string }
  | { external: false; externalLink?: never }
);

export type ReaderPages = { data: string[]; "data-saver": string[] };
