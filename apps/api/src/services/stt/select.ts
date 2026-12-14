import { LANGUAGE_CODES, type LanguageCode } from "@plainsight/shared";
import type { Logger } from "../../log.js";
import { LOCAL_PROVIDER } from "./local.js";
import type { TranscriptionProvider } from "./types.js";

// Which provider transcribes a recording.
//
//   STT_PROVIDER       the provider for each recording. Default: local.
//   STT_PROVIDER_YO    an override for one language (HA, YO, IG, PCM, EN). It
//                      applies when the observer chose that language.
//
// With neither set, each recording goes to the model service, as before this
// file existed. A name that is unknown, or a provider that lacks a setting,
// falls back to the default with one warning in the log.

export interface SttSettings {
  provider: string;
  byLanguage: Partial<Record<LanguageCode, string>>;
}

export const DEFAULT_STT_SETTINGS: SttSettings = {
  provider: LOCAL_PROVIDER,
  byLanguage: {},
};

const clean = (value: string | undefined): string | undefined => {
  const name = value?.trim().toLowerCase();
  return name ? name : undefined;
};

/** Reads the settings from the environment. Any value is accepted here; the selector judges it. */
export function sttSettingsFromEnv(
  env: Record<string, string | undefined>,
): SttSettings {
  const byLanguage: Partial<Record<LanguageCode, string>> = {};
  for (const code of LANGUAGE_CODES) {
    const name = clean(env[`STT_PROVIDER_${code.toUpperCase()}`]);
    if (name) byLanguage[code] = name;
  }
  return { provider: clean(env.STT_PROVIDER) ?? LOCAL_PROVIDER, byLanguage };
}

export interface ProviderSelector {
  /** The provider for a recording with this language hint. Never throws. */
  pick(languageHint: LanguageCode | null): TranscriptionProvider;
  /** The default provider, which also takes over when another one fails. */
  readonly fallback: TranscriptionProvider;
}

export interface ProviderSelectorOptions {
  /** The default provider. Always usable. */
  fallback: TranscriptionProvider;
  /** The other providers the app knows. */
  providers?: readonly TranscriptionProvider[];
  settings?: SttSettings;
  logger: Logger;
}

const SAFE_NAME = /^[a-z0-9_-]{1,40}$/;

export function createProviderSelector(
  options: ProviderSelectorOptions,
): ProviderSelector {
  const { fallback, logger } = options;
  const settings = options.settings ?? DEFAULT_STT_SETTINGS;
  const known = new Map<string, TranscriptionProvider>();
  for (const provider of [...(options.providers ?? []), fallback])
    known.set(provider.name, provider);
  const warned = new Set<string>();

  /** One line per problem, not one per report. The value is logged only when it looks like a name. */
  function warn(wanted: string, reason: "unknown" | "not_configured"): void {
    const key = `${reason}:${wanted}`;
    if (warned.has(key)) return;
    warned.add(key);
    logger.info("stt_provider_fallback", {
      wanted: SAFE_NAME.test(wanted) ? wanted : "invalid_name",
      reason,
      using: fallback.name,
    });
  }

  return {
    fallback,
    pick(languageHint) {
      const wanted =
        (languageHint ? settings.byLanguage[languageHint] : undefined) ??
        settings.provider;
      if (wanted === fallback.name) return fallback;
      const provider = known.get(wanted);
      if (!provider) {
        warn(wanted, "unknown");
        return fallback;
      }
      if (!provider.configured()) {
        warn(wanted, "not_configured");
        return fallback;
      }
      // A language the provider must not get stays with the default. This is a
      // rule, not a fault, so it writes no warning.
      if (!provider.supports(languageHint)) return fallback;
      return provider;
    },
  };
}
