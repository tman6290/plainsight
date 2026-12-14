import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Layout rules the design audit checks in a browser (eval/harness/design_audit.mjs,
// `run_all.py --live`). These tests pin the CSS that fixed each bug, so a
// later edit cannot drop it unnoticed.

const css = ["app.css", "desk.css"]
  .map((name) =>
    readFileSync(new URL(`./styles/${name}`, import.meta.url), "utf8"),
  )
  .join("\n");

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string, within = css): string {
  const at = within.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return within.slice(within.indexOf("{", at) + 1, within.indexOf("}", at));
}

describe("queue rows (design audit D04)", () => {
  it("makes the whole row the tap target of its one link", () => {
    expect(rule(".row")).toMatch(/position:\s*relative/);
    const after = rule(".row__link::after");
    expect(after).toMatch(/content:\s*""/);
    expect(after).toMatch(/position:\s*absolute/);
    expect(after).toMatch(/inset:\s*0/);
  });
});

describe("severity buttons at 320 px (design audit D06)", () => {
  it("narrows the card padding under 360 px", () => {
    const at = css.indexOf("@media (max-width: 359.98px)");
    expect(at).toBeGreaterThan(-1);
    expect(rule(".card", css.slice(at))).toMatch(
      /padding-inline:\s*var\(--ps-space-4\)/,
    );
  });
});

describe("review desk back link (prompt 08, screenshot comparison)", () => {
  it("takes the design's link colour, not the browser's default blue", () => {
    expect(rule(".back-link")).toMatch(/color:\s*var\(--ps-action\)/);
  });
});
