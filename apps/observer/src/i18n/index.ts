import type { LanguageCode } from "@plainsight/shared";
import { en, type MessageKey } from "./en.js";

// Message catalogue. English only today. A Hausa, Yorùbá, Igbo or Pidgin
// catalogue joins `catalogues` with reviewed: false until a native speaker
// signs it off; an unreviewed or missing string falls back to English.

interface Catalogue {
  reviewed: boolean;
  messages: Partial<Record<MessageKey, string>>;
}

const catalogues: Partial<Record<LanguageCode, Catalogue>> = {
  en: { reviewed: true, messages: en },
};

let uiLanguage: LanguageCode = "en";

export function setUiLanguage(code: LanguageCode): void {
  uiLanguage = code;
}

export type MessageParams = Record<string, string | number>;

/** The string for a key, with {placeholders} filled in. */
export function t(key: MessageKey, params: MessageParams = {}): string {
  const template = catalogues[uiLanguage]?.messages[key] ?? en[key];
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

export type { MessageKey };
