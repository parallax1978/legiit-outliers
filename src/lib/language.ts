export interface LanguageOption {
  code: string;
  label: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "ja", label: "Japanese" },
  { code: "zh", label: "Chinese" },
  { code: "ko", label: "Korean" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
  { code: "ru", label: "Russian" },
  { code: "tr", label: "Turkish" },
  { code: "id", label: "Indonesian" },
  { code: "pl", label: "Polish" },
] as const;

const LANGUAGE_MAP = new Map<string, string>(
  SUPPORTED_LANGUAGES.map((l) => [l.code, l.label]),
);

const CODE_ALIASES: Record<string, string> = {
  jp: "ja",
  cn: "zh",
  zhs: "zh",
  zht: "zh",
  kr: "ko",
  in: "id",
  br: "pt",
  english: "en",
  spanish: "es",
  french: "fr",
  german: "de",
  portuguese: "pt",
  italian: "it",
  dutch: "nl",
  japanese: "ja",
  chinese: "zh",
  korean: "ko",
  arabic: "ar",
  hindi: "hi",
  russian: "ru",
  turkish: "tr",
  indonesian: "id",
  polish: "pl",
};

export function normalizeLanguageCode(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  if (!cleaned || cleaned === "und" || cleaned === "zxx" || cleaned === "qme" || cleaned === "qht") {
    return null;
  }
  const mapped = CODE_ALIASES[cleaned] ?? cleaned;
  if (/^[a-z]{2}$/.test(mapped)) return mapped;
  return null;
}

export function normalizeLanguages(raw: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const code = normalizeLanguageCode(item);
    if (code && LANGUAGE_MAP.has(code) && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

export function getLanguageLabel(code: string): string {
  return LANGUAGE_MAP.get(code.toLowerCase()) ?? code.toUpperCase();
}

export function formatLanguagesSummary(languages: readonly string[], includeDefaultSuffix = false): string {
  const clean = normalizeLanguages(languages);
  if (clean.length === 0) return "Any language";
  if (clean.length === 1) {
    const label = getLanguageLabel(clean[0]);
    if (includeDefaultSuffix && clean[0] === "en") return "English (default)";
    return label;
  }
  if (clean.length === 2) {
    return `${getLanguageLabel(clean[0])}, ${getLanguageLabel(clean[1])}`;
  }
  return `${clean.length} languages (${clean.slice(0, 3).map((c) => c.toUpperCase()).join(", ")}${clean.length > 3 ? "…" : ""})`;
}

// High-precision stopwords for Latin-script languages (selected to minimize overlap with English)
const LATIN_STOPWORDS: Record<string, Set<string>> = {
  en: new Set([
    "the", "and", "that", "have", "for", "with", "this", "from", "they", "would",
    "there", "their", "what", "about", "which", "when", "just", "your", "into",
    "could", "some", "them", "other", "than", "then", "only", "here", "should",
    "been", "were", "will", "you", "are", "not", "but", "all", "can", "how",
    "our", "out", "don't", "it's", "i've", "you're", "we're", "here's", "that's",
  ]),
  es: new Set([
    "que", "para", "con", "por", "como", "los", "las", "una", "pero", "más",
    "está", "están", "cuando", "quién", "quien", "todo", "todos", "esta", "este",
    "esto", "eso", "porque", "desde", "hasta", "sobre", "también", "sin", "muy",
    "nadie", "nunca", "siempre", "hacer", "puede", "puedes", "tengo", "tienes",
    "quiero", "donde", "dónde", "ahora", "antes", "después", "mismo", "mejor",
    "cada", "años", "aquí", "así", "del", "sus", "mis", "tus", "hay", "fue",
    "ser", "son", "solo", "sólo", "pidió", "arranquen", "sitio", "configuren",
  ]),
  fr: new Set([
    "les", "des", "une", "pour", "dans", "avec", "est", "sur", "mais", "plus",
    "pas", "vous", "nous", "tout", "tous", "cette", "sont", "comme", "fait",
    "grâce", "grace", "j'ai", "c'est", "qu'il", "d'un", "d'une", "l'ia", "n'est",
    "meilleur", "aussi", "très", "bien", "sans", "être", "avoir", "faire", "comment",
    "voici", "voilà", "donc", "alors", "entre", "chez", "depuis", "même", "peut",
    "votre", "notre", "leurs", "aux", "qui", "quoi", "où", "créé", "crée",
  ]),
  de: new Set([
    "und", "die", "der", "das", "mit", "für", "auf", "ist", "nicht", "ein",
    "eine", "einen", "einem", "einer", "wie", "auch", "sich", "sind", "wird",
    "noch", "nach", "oder", "aber", "wenn", "über", "mehr", "kann", "hier",
    "habe", "haben", "sein", "seine", "dieser", "diese", "dieses", "jetzt",
    "schon", "immer", "alles", "ohne", "durch", "gegen", "wurde", "werden",
    "warum", "keine", "kein", "mein", "dein", "unser", "sehr",
  ]),
  pt: new Set([
    "não", "nao", "para", "uma", "mais", "como", "por", "são", "você",
    "voce", "isso", "este", "esta", "esse", "essa", "pelo", "pela", "dos", "das",
    "mas", "foi", "tem", "muito", "pode", "fazer", "tudo", "todos", "aqui", "onde",
    "quando", "quem", "também", "tambem", "sem", "seu", "sua", "seus", "suas",
    "meu", "minha", "nosso", "nossa", "entre", "sobre", "ainda", "agora", "melhor",
    "só", "até", "então", "entao", "já", "porque", "estão", "estao", "nos", "nas",
    "aos", "num", "numa", "dessa", "desse", "disso", "nesta", "neste",
  ]),
  it: new Set([
    "che", "per", "con", "una", "sono", "della", "degli", "delle", "anche", "più",
    "perché", "perche", "questo", "questa", "questi", "queste", "come", "tutto",
    "tutti", "non", "nel", "nella", "nei", "nelle", "sul", "sulla", "degli",
    "molto", "fare", "puoi", "può", "essere", "hanno", "stato", "sempre", "senza",
    "solo", "dopo", "prima", "quando", "dove", "cosa", "ecco", "quindi", "ancora",
  ]),
  nl: new Set([
    "het", "een", "van", "voor", "met", "zijn", "niet", "naar", "maar", "deze",
    "ook", "als", "bij", "uit", "nog", "wel", "meer", "hoe", "wat", "waar",
    "hier", "alle", "wordt", "worden", "hebben", "heeft", "hebt", "kunnen",
    "moet", "geen", "over", "door", "tegen", "onder", "tussen", "zonder", "omdat",
    "eigenlijk", "altijd", "alleen", "gewoon", "echt", "mijn", "jouw", "onze",
  ]),
  tr: new Set([
    "bir", "için", "icin", "ile", "ama", "çok", "cok", "değil", "degil", "daha",
    "olan", "olarak", "gibi", "kadar", "nasıl", "nasil", "neden", "şimdi", "simdi",
    "sadece", "her", "tüm", "tum", "bunu", "bunun", "şunu", "veya", "ya", "da",
    "hem", "hiç", "hic", "artık", "artik", "sonra", "önce", "once", "burada",
    "benim", "senin", "bizim", "onun", "var", "yok",
  ]),
  id: new Set([
    "yang", "dan", "untuk", "dengan", "ini", "dari", "tidak", "bisa", "akan",
    "pada", "juga", "atau", "karena", "sudah", "saya", "kamu", "kita", "mereka",
    "lebih", "hanya", "harus", "seperti", "cara", "buat", "kalau", "kalau", "jadi",
    "semua", "banyak", "belum", "masih", "lagi", "sangat", "banget", "enggak",
    "nggak", "cuma", "biar", "pakai", "pake", "langsung",
  ]),
  pl: new Set([
    "nie", "się", "sie", "jest", "jak", "dla", "przez", "też", "tez", "tylko",
    "można", "mozna", "tego", "tym", "tak", "ale", "czy", "już", "juz", "bardzo",
    "wszystko", "gdzie", "kiedy", "dlaczego", "tutaj", "teraz", "zawsze", "nigdy",
    "więcej", "wiecej", "bez", "pod", "nad", "przed", "przy", "który", "która",
    "które", "ktory", "ktora", "ktore", "może", "moze", "masz", "mam", "mają",
  ]),
};

/**
 * Deterministically detects the ISO 639-1 language code of an X post.
 * Non-Latin scripts (ja/ko/zh/ar/hi/ru) are identified authoritatively by Unicode range;
 * Latin-script posts use stopword + diacritic scoring combined with any Grok/X lang hint.
 */
export function detectPostLanguage(text: string, langHint?: string | null): string | null {
  const normalizedHint = normalizeLanguageCode(langHint);
  const stripped = (text ?? "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[a-z0-9-]+\s*\.\s*(?:com|org|net|io|co|ai|dev|app|gov|edu|uk|de|fr|es|br|jp)\b/gi, " ")
    .replace(/(?:^|\s)\.\s*(?:com|org|net|io|co|ai|dev|app)\b/gi, " ")
    .replace(/@[A-Za-z0-9_]+/g, " ")
    .replace(/#[A-Za-z0-9_]+/g, " ")
    .trim();

  if (!stripped) {
    return normalizedHint;
  }

  // 1. Authoritative non-Latin script checks
  const jpKana = (stripped.match(/[\u3040-\u309f\u30a0-\u30ff]/g) ?? []).length;
  if (jpKana >= 2) return "ja";

  const koHangul = (stripped.match(/[\uac00-\ud7af\u1100-\u11ff]/g) ?? []).length;
  if (koHangul >= 2) return "ko";

  const cjkHan = (stripped.match(/[\u4e00-\u9fff]/g) ?? []).length;
  if (cjkHan >= 2) return "zh";

  const arabic = (stripped.match(/[\u0600-\u06ff]/g) ?? []).length;
  if (arabic >= 3) return "ar";

  const devanagari = (stripped.match(/[\u0900-\u097f]/g) ?? []).length;
  if (devanagari >= 3) return "hi";

  const cyrillic = (stripped.match(/[\u0400-\u04ff]/g) ?? []).length;
  if (cyrillic >= 3) return "ru";

  // 2. Latin-script stopword + distinctive character scoring
  const tokens = stripped
    .toLowerCase()
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .match(/[a-zà-öø-ÿğşıİćęłńśźż']+/gi);

  if (!tokens || tokens.length === 0) {
    return normalizedHint;
  }

  const scores: Record<string, number> = {};
  for (const code of Object.keys(LATIN_STOPWORDS)) {
    scores[code] = 0;
  }

  for (const tok of tokens) {
    for (const [code, sw] of Object.entries(LATIN_STOPWORDS)) {
      if (sw.has(tok)) {
        scores[code] += 1;
      }
    }
  }

  // Distinctive script/orthography signals
  if (/[¿¡ñ]/.test(stripped)) scores.es += 2.5;
  if (/[ãõ]/.test(stripped)) scores.pt += 3;
  if (/[ßäöü]/i.test(stripped) && scores.de >= 1) scores.de += 2;
  if (/[ğşıİ]/.test(stripped)) scores.tr += 3;
  if (/[łąćęśźż]/i.test(stripped)) scores.pl += 3;
  if (/\b(?:j'ai|c'est|d'un|d'une|qu'il|n'est|l'ia)\b/i.test(stripped)) scores.fr += 2.5;
  if (/[éèêëàùçœ]/i.test(stripped) && scores.fr >= 2) scores.fr += 1.5;

  // Mild tie-breaker for Grok/X lang hint when it's a Latin-script language
  if (normalizedHint && normalizedHint in scores) {
    scores[normalizedHint] += 1.5;
  }

  let bestCode = "en";
  let bestScore = scores.en;
  for (const [code, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestCode = code;
    }
  }

  // Require a solid margin over English before classifying Latin text as non-English
  // so English posts mentioning one foreign proper noun never get misclassified.
  if (bestCode !== "en") {
    if (bestScore >= 2.5 && bestScore >= scores.en + 1.5) {
      return bestCode;
    }
    if (normalizedHint && normalizedHint !== "en" && normalizedHint in scores && scores[normalizedHint] >= 2) {
      return normalizedHint;
    }
  }

  if (scores.en >= 1 || tokens.length >= 2) {
    return "en";
  }

  return normalizedHint ?? "en";
}
