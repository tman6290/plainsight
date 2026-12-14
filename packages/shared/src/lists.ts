import { z } from "zod";
import categoriesJson from "../data/categories.json" with { type: "json" };
import languagesJson from "../data/languages.json" with { type: "json" };

// The JSON files in ../data are the one source for categories, the severity
// scale and language codes. TypeScript and Python both read them.

const categorySchema = z.strictObject({
  id: z.string().regex(/^[a-z_]+$/),
  label: z.string().min(1),
  description: z.string().min(1),
  typical_severity: z.number().int().min(0).max(4),
});

const severitySchema = z.strictObject({
  level: z.number().int().min(0).max(4),
  label: z.string().min(1),
  description: z.string().min(1),
});

const categoriesFileSchema = z.strictObject({
  version: z.number().int(),
  status: z.string(),
  note: z.string(),
  categories: z.array(categorySchema).min(1),
  severity: z.array(severitySchema).length(5),
});

/** Language codes are fixed by the project brief. The file must match them. */
export const LANGUAGE_CODES = ["ha", "yo", "ig", "pcm", "en"] as const;
export const languageCodeSchema = z.enum(LANGUAGE_CODES);
export type LanguageCode = z.infer<typeof languageCodeSchema>;

const languageSchema = z.strictObject({
  code: languageCodeSchema,
  name: z.string().min(1),
  label: z.string().min(1),
  label_reviewed: z.boolean(),
});

const languagesFileSchema = z.strictObject({
  version: z.number().int(),
  note: z.string(),
  languages: z.array(languageSchema).length(LANGUAGE_CODES.length),
});

export type Category = z.infer<typeof categorySchema>;
export type SeverityLevel = z.infer<typeof severitySchema>;
export type Language = z.infer<typeof languageSchema>;

const categoriesFile = categoriesFileSchema.parse(categoriesJson);
const languagesFile = languagesFileSchema.parse(languagesJson);

export const CATEGORIES: readonly Category[] = categoriesFile.categories;
export const SEVERITY_SCALE: readonly SeverityLevel[] = categoriesFile.severity;
/** In the fixed display order: Hausa, Yorùbá, Igbo, Pidgin, English. */
export const LANGUAGES: readonly Language[] = languagesFile.languages;

export function isCategoryId(value: string): boolean {
  return CATEGORIES.some((category) => category.id === value);
}

export function languageByCode(code: LanguageCode): Language {
  const found = LANGUAGES.find((language) => language.code === code);
  if (!found) throw new Error(`languages.json lacks the code ${code}`);
  return found;
}
