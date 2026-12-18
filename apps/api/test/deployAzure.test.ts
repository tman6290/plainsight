import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  hostName,
  parseArgs,
  quoteForCmd,
} from "../../../deploy/azure/deploy.mjs";

const script = resolve(
  fileURLToPath(new URL("../../../deploy/azure/deploy.mjs", import.meta.url)),
);

describe("deploy/azure/deploy.mjs", () => {
  it("targets Team Farinu's resource group and region by default", () => {
    const o = parseArgs(["check"]);
    expect(o.command).toBe("check");
    expect(o.group).toBe("rg-ai4elections-team-Farinu");
    expect(o.location).toBe("southafricanorth");
    expect(hostName(DEFAULTS.observerLabel, DEFAULTS.location)).toBe(
      "plainsight-observer.southafricanorth.cloudapp.azure.com",
    );
  });

  it("refuses values that could carry a second command", () => {
    for (const args of [
      ["check", "--size", "B4ms;rm"],
      ["check", "--ref", "HEAD && calc"],
      ["check", "--group", "rg|x"],
      ["check", "--observer-label", "Bad_Label"],
      ["check", "--observer-label", "same", "--dashboard-label", "same"],
      ["check", "--size"],
      ["check", "--unknown"],
      ["check", "--email", "not-an-email"],
      ["check", "--ssh-from", "0.0.0.0/0"],
      ["check", "--ssh-from", "1.2.3.4"],
    ]) {
      expect(() => parseArgs(args)).toThrow();
    }
  });

  it("quotes for cmd.exe only what needs it, and never a double quote", () => {
    expect(quoteForCmd("plainsight-vm")).toBe("plainsight-vm");
    expect(quoteForCmd("C:\\Users\\x\\cloud-init.yaml")).toBe(
      "C:\\Users\\x\\cloud-init.yaml",
    );
    expect(quoteForCmd("a b&c")).toBe('"a b&c"');
    expect(() => quoteForCmd('a"b')).toThrow();
    expect(() => quoteForCmd("100%")).toThrow();
  });

  it("creates nothing in a dry run and names only the team's resources", () => {
    const out = execFileSync(
      process.execPath,
      [script, "create", "--dry-run"],
      {
        encoding: "utf8",
      },
    );
    const commands = out
      .split("\n")
      .filter((l) => l.startsWith("[dry run] az"));
    expect(commands.length).toBeGreaterThan(5);
    for (const c of commands) {
      if (/ create /.test(c) && !/ssh-keygen/.test(c)) {
        expect(c).toContain("--resource-group rg-ai4elections-team-Farinu");
      }
      expect(c).not.toMatch(/\bdelete\b/);
    }
    expect(out).toContain("--source-address-prefixes 203.0.113.7/32");
    expect(out).toContain("--size Standard_D4s_v5");
    // The second address gets its own existence check and the subnet named.
    expect(out).toMatch(
      /ip-config create .*--vnet-name plainsight-vnet --subnet default/,
    );
  });

  it("takes a range for SSH when a mobile network shows two addresses", () => {
    expect(parseArgs(["ssh-open", "--ssh-from", "102.89.0.0/16"]).sshFrom).toBe(
      "102.89.0.0/16",
    );
  });
});
