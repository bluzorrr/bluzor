import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const engine = readFileSync(path.join(root, "src/legacy/bluzor-engine.js"), "utf8");
const markup = readFileSync(path.join(root, "src/legacy/bluzor-body.html"), "utf8");
const migration = readFileSync(path.join(root, "drizzle/migrations/0000_shared_portfolio.sql"), "utf8");

// The stored owner passcode is a salted SHA-256 hash seeded by the migration.
const seed = migration.match(/owner_secret \(id, salt, hash\) VALUES \('main', '([0-9a-f]+)', '([0-9a-f]+)'\)/);
const matches = (passcode: string) =>
  !!seed && createHash("sha256").update(seed[1] + passcode).digest("hex") === seed[2];

describe("Owner passcode lock", () => {
  it("unlocks with pancakesaregood67", () => {
    expect(matches("pancakesaregood67")).toBe(true);
  });

  it("does not accept the old bluzor2026 passcode", () => {
    expect(matches("bluzor2026")).toBe(false);
  });

  it("never ships the passcode to visitors' browsers", () => {
    for (const source of [engine, markup, migration]) {
      expect(source).not.toContain("pancakesaregood67");
      expect(source).not.toContain("bluzor2026");
    }
  });
});
