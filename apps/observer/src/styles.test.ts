import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The design audit (eval/harness/design_audit.mjs) checks focus rings in a
// browser. This test pins the CSS that fixed bug D07.

const css = readFileSync(new URL("./styles/app.css", import.meta.url), "utf8");

function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}

describe("join screen code field (design audit D07)", () => {
  it("draws the 3 px focus ring with a 2 px offset", () => {
    const ring = rule(".join__code:focus-visible");
    expect(ring).toMatch(/outline:\s*3px solid var\(--ps-focus\)/);
    expect(ring).toMatch(/outline-offset:\s*2px/);
  });

  it("comes after .search__input, which removes the outline", () => {
    expect(css.indexOf(".join__code:focus-visible")).toBeGreaterThan(
      css.indexOf(".search__input {"),
    );
  });
});
