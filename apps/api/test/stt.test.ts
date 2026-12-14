import { describe, expect, it } from "vitest";
import type { Logger } from "../src/log.js";
import { createFakeProvider } from "../src/services/stt/fake.js";
import { LOCAL_PROVIDER } from "../src/services/stt/local.js";
import {
  createProviderSelector,
  sttSettingsFromEnv,
  type SttSettings,
} from "../src/services/stt/select.js";

function recorder(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  const write: Logger["info"] = (event, fields) =>
    void lines.push(JSON.stringify({ event, ...fields }));
  return { logger: { info: write, error: write }, lines };
}

function setup(
  settings: SttSettings | undefined,
  cloud = createFakeProvider({ name: "cloud" }),
) {
  const local = createFakeProvider({ name: LOCAL_PROVIDER });
  const { logger, lines } = recorder();
  const selector = createProviderSelector({
    fallback: local,
    providers: [cloud],
    ...(settings ? { settings } : {}),
    logger,
  });
  return { selector, local, cloud, lines };
}

describe("speech provider settings", () => {
  it("reads nothing from an empty environment: the default provider, no overrides", () => {
    expect(sttSettingsFromEnv({})).toEqual({
      provider: LOCAL_PROVIDER,
      byLanguage: {},
    });
  });

  it("reads STT_PROVIDER and one override per language, trimmed and in lower case", () => {
    expect(
      sttSettingsFromEnv({
        STT_PROVIDER: " Cloud ",
        STT_PROVIDER_YO: "cloud",
        STT_PROVIDER_PCM: "local",
        STT_PROVIDER_EN: "  ",
        STT_PROVIDER_FR: "cloud",
      }),
    ).toEqual({
      provider: "cloud",
      byLanguage: { yo: "cloud", pcm: "local" },
    });
  });
});

describe("speech provider selector", () => {
  it("picks the default provider when nothing is set", () => {
    const { selector, local, lines } = setup(undefined);
    for (const hint of ["ha", "yo", "ig", "pcm", "en", null] as const)
      expect(selector.pick(hint)).toBe(local);
    expect(lines).toEqual([]);
  });

  it("picks the provider STT_PROVIDER names, with or without a language hint", () => {
    const { selector, cloud } = setup({ provider: "cloud", byLanguage: {} });
    expect(selector.pick("yo")).toBe(cloud);
    expect(selector.pick(null)).toBe(cloud);
  });

  it("a language override wins for that language and leaves the others alone", () => {
    const { selector, local, cloud } = setup({
      provider: LOCAL_PROVIDER,
      byLanguage: { yo: "cloud" },
    });
    expect(selector.pick("yo")).toBe(cloud);
    expect(selector.pick("ha")).toBe(local);
    // No hint: the phone did not say which language, so no override applies.
    expect(selector.pick(null)).toBe(local);
  });

  it("an override can send one language back to the default", () => {
    const { selector, local, cloud } = setup({
      provider: "cloud",
      byLanguage: { pcm: LOCAL_PROVIDER },
    });
    expect(selector.pick("pcm")).toBe(local);
    expect(selector.pick("ig")).toBe(cloud);
  });

  it("fallback: an unknown name gets the default and one warning", () => {
    const { selector, local, lines } = setup({
      provider: "nosuch",
      byLanguage: {},
    });
    expect(selector.pick("ha")).toBe(local);
    expect(selector.pick("yo")).toBe(local);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toEqual({
      event: "stt_provider_fallback",
      wanted: "nosuch",
      reason: "unknown",
      using: LOCAL_PROVIDER,
    });
  });

  it("fallback: a provider with a missing setting gets the default and one warning", () => {
    const { selector, local, lines } = setup(
      { provider: "cloud", byLanguage: {} },
      createFakeProvider({ name: "cloud", configured: false }),
    );
    expect(selector.pick("ig")).toBe(local);
    expect(selector.pick(null)).toBe(local);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"reason":"not_configured"');
  });

  it("a language the provider must not get stays with the default, with no warning", () => {
    const { selector, local, cloud, lines } = setup(
      { provider: "cloud", byLanguage: { pcm: "cloud" } },
      createFakeProvider({ name: "cloud", unsupported: ["pcm"] }),
    );
    expect(selector.pick("pcm")).toBe(local);
    expect(selector.pick("ha")).toBe(cloud);
    expect(lines).toEqual([]);
  });

  it("the warning never repeats a value that does not look like a name", () => {
    const pasted = "sk live key 123/abc+==";
    const { selector, lines } = setup({ provider: pasted, byLanguage: {} });
    selector.pick("en");
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("sk live");
    expect(lines[0]).toContain('"wanted":"invalid_name"');
  });
});
