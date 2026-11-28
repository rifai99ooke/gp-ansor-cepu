export const synopsisAnalyzerVersion = 1;
export const maxSynopsisTerms = 64;
export const maxSynopsisTextLength = 16_000;
export const synopsisTerm = /^[\p{L}\p{M}\p{N}]{1,32}$/u;

export type SynopsisFeatures = {
  language: string;
  analyzerVersion: number;
  terms: [term: string, frequency: number][];
};

export function isSynopsisFeatures(value: unknown): value is SynopsisFeatures {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { language, analyzerVersion, terms } = value as Record<string, unknown>;
  if (
    typeof language !== "string" ||
    !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(language) ||
    typeof analyzerVersion !== "number" ||
    !Number.isSafeInteger(analyzerVersion) ||
    analyzerVersion < 1 ||
    !Array.isArray(terms) ||
    terms.length < 1 ||
    terms.length > maxSynopsisTerms
  )
    return false;

  const seen = new Set<string>();
  for (const pair of terms) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [term, frequency] = pair;
    if (
      typeof term !== "string" ||
      !synopsisTerm.test(term) ||
      seen.has(term) ||
      typeof frequency !== "number" ||
      !Number.isInteger(frequency) ||
      frequency < 1 ||
      frequency > maxSynopsisTextLength
    )
      return false;
    seen.add(term);
  }
  return true;
}

const stopWords = new Map([
  [
    "en",
    new Set(
      (
        "a about after all also am an and any are as at be because been before being " +
        "between both but by can could did do does doing down during each few for from " +
        "further had has have having he her here hers him his how i if in into is it its " +
        "just me more most my no nor not of once only or other our out over own same she " +
        "should so some such than that the their them then there these they this those " +
        "through to too under until up very was we were what when where which while who " +
        "whom why will with would you your"
      ).split(" "),
    ),
  ],
  [
    "id",
    new Set(
      (
        "ada adalah agar akan aku atau bahwa bagi bagaimana banyak bisa buat dalam dan " +
        "dari dengan di dia ini itu jadi juga jika karena ke kita lagi lebih " +
        "maka mereka namun oleh pada para saat saja sama sangat saya sebagai sebelum " +
        "sejak sekali seorang seperti serta setelah sudah tapi telah tentang tidak " +
        "untuk yang"
      ).split(" "),
    ),
  ],
]);

export function synopsisFeatures(
  description: string | undefined,
  language: string,
): SynopsisFeatures | undefined {
  if (!description) return;
  const locale = language.split("-")[0];
  const ignored = stopWords.get(locale);
  const text = description
    .slice(0, maxSynopsisTextLength)
    .split(/\n\s*---+\s*\n/, 1)[0]
    .replace(/\b(?:https?:\/\/|www\.)[^\s)]+/gi, " ")
    .normalize("NFKC")
    .toLocaleLowerCase(locale);
  const words = new Map<string, number>();

  for (const word of new Intl.Segmenter(locale, {
    granularity: "word",
  }).segment(text)) {
    if (!word.isWordLike) continue;
    const term = word.segment.replace(/[’']/g, "");
    if (!synopsisTerm.test(term) || !/\p{L}/u.test(term) || ignored?.has(term))
      continue;
    words.set(term, (words.get(term) ?? 0) + 1);
  }

  if (!words.size) return;
  const terms = [...words]
    .sort(([left, a], [right, b]) => b - a || left.localeCompare(right, "en"))
    .slice(0, maxSynopsisTerms);
  return { language, analyzerVersion: synopsisAnalyzerVersion, terms };
}
