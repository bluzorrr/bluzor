import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const legacyDir = path.resolve(__dirname, "../legacy");
const engine = readFileSync(path.join(legacyDir, "bluzor-engine.js"), "utf8");
const markup = readFileSync(path.join(legacyDir, "bluzor-body.html"), "utf8");

describe("Owner passcode lock", () => {
  it("unlocks with pancakesaregood67 by default", () => {
    expect(engine).toContain(
      'let OWNER_PASSCODE = localStorage.getItem(STORAGE_KEY_PASSCODE) || "pancakesaregood67";',
    );
  });

  it("no longer accepts the old bluzor2026 default", () => {
    expect(engine).not.toContain("bluzor2026");
  });

  it("does not show the passcode to visitors on the page", () => {
    expect(markup).not.toContain("pancakesaregood67");
    expect(markup).not.toContain("bluzor2026");
  });
});
