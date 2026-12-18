import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { describe, expect, it } from "vitest";

const engine = readFileSync(path.resolve(__dirname, "../legacy/bluzor-engine.js"), "utf8");
function source(name: string) {
  const start = engine.indexOf(`    function ${name}(`);
  const end = engine.indexOf("\n    }", start) + 6;
  return engine.slice(start, end);
}

describe("Roblox contribution rules", () => {
  it("counts each Roblox community once and excludes individual owners", () => {
    const context = vm.createContext({});
    vm.runInContext(source("uniqueCommunityMembers"), context);
    expect(vm.runInContext(`uniqueCommunityMembers([
      {creatorType:'Group',creatorId:'7',communityMembers:100},
      {creatorType:'Group',creatorId:'7',communityMembers:100},
      {creatorType:'Group',creatorId:'8',communityMembers:50},
      {creatorType:'User',creatorId:'9',communityMembers:999}
    ])`, context)).toBe(150);
  });

  it("only marks explicitly verified creators as verified", () => {
    const context = vm.createContext({});
    vm.runInContext(source("verifiedBadge"), context);
    expect(vm.runInContext("verifiedBadge(true)", context)).toContain("Verified by Roblox");
    for (const value of ["false", "undefined", "'true'"]) {
      expect(vm.runInContext(`verifiedBadge(${value})`, context)).toBe("");
    }
  });

  it("clears private names from the page when owner mode is locked", () => {
    const list = { innerHTML: "Private community" };
    const context = vm.createContext({ document: { getElementById: () => list }, isOwnerUnlocked: false, privateCommunities: [{ name: "Secret" }] });
    vm.runInContext(source("renderPrivateCommunities"), context);
    vm.runInContext("renderPrivateCommunities()", context);
    expect(list.innerHTML).toBe("");
  });

  it("applies core game stats without losing cached supplementary stats", () => {
    const game = { universeId: "1", currentCCU: 10, peakCCU: 20, manualPeakCcu: 30, upVotes: 60, iconUrl: "cached" };
    const context = vm.createContext({ trackedGames: [game] });
    vm.runInContext(source("applyGameTelemetry"), context);
    vm.runInContext(`applyGameTelemetry({ universeId:'1',playing:40,visits:100,creatorVerified:true }, trackedGames)`, context);
    expect(game.currentCCU).toBe(40);
    expect(game.peakCCU).toBe(40);
    expect(game.upVotes).toBe(60);
    expect(game.iconUrl).toBe("cached");
  });
});
