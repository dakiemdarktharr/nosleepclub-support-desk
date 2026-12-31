import dictionary from "./en.json";

// The domain layer writes Vietnamese. English is looked up by that source text,
// so policy, stored records and tests keep one wording.
// A Map, so typed text such as "constructor" can never reach an object's built-in properties.
const english = new Map<string, string>(Object.entries(dictionary));
const vietnamese = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
// Field names are written in lower case inside a sentence: "bổ sung hệ thống, môi trường".
const lowerCase = new Map([...english].map(([key, value]) => [key.toLowerCase(), value]));
const cache = new Map<string, string>();
type Pattern = { pieces: string[]; slots: number[]; english: string };
let patterns: Pattern[] | undefined;

function compiledPatterns() {
  patterns ??= [...english]
    .filter(([key]) => key.includes("{0}"))
    .sort(([a], [b]) => b.length - a.length)
    .map(([key, value]) => ({
      pieces: key.split(/\{\d\}/),
      slots: [...key.matchAll(/\{(\d)\}/g)].map((match) => Number(match[1])),
      english: value,
    }));
  return patterns;
}

/** Reads the values between a pattern's fixed pieces in one pass. No regular expression, so long text stays cheap. */
function matchPattern({ pieces, slots }: Pattern, text: string): string[] | null {
  const last = pieces[pieces.length - 1], end = text.length - last.length;
  if (!text.startsWith(pieces[0]) || !text.endsWith(last)) return null;
  const values: string[] = [];
  let from = pieces[0].length;
  for (let index = 1; index < pieces.length; index++) {
    const at = index === pieces.length - 1 ? end : text.indexOf(pieces[index], from);
    if (at < from || at + pieces[index].length > text.length) return null;
    values[slots[index - 1]] = text.slice(from, at);
    from = at + pieces[index].length;
  }
  return values;
}

function lookup(text: string): string {
  const exact = english.get(text);
  if (exact !== undefined) return exact;
  if (!vietnamese.test(text)) return text;
  const label = text === text.toLowerCase() ? lowerCase.get(text) : undefined;
  if (label !== undefined) return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
  for (const pattern of compiledPatterns()) {
    const values = matchPattern(pattern, text);
    if (values)
      return pattern.english.replace(/\{(\d)\}/g, (_, index: string) => toEnglish(values[Number(index)] ?? ""));
  }
  for (const separator of [/(\n+)/, /((?<=[.?!])\s+)/, /(; | · | \/ )/, /(: |, )/]) {
    const parts = text.split(separator);
    if (parts.length > 1) return parts.map((part) => toEnglish(part)).join("");
  }
  return text;
}

export function toEnglish(source: string): string {
  const known = cache.get(source);
  if (known !== undefined) return known;
  const inner = source.replace(/[ \t]+/g, " ").trim();
  const start = source.slice(0, source.length - source.trimStart().length);
  const end = source.slice(source.trimEnd().length);
  const result = inner ? `${start}${lookup(inner)}${end}` : source;
  if (cache.size > 3000) cache.clear();
  cache.set(source, result);
  return result;
}

export const knownEnglish = (text: string) => english.get(text);
