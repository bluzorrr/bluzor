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
  it("ranks games by current CCU while retaining their original edit indices", () => {
    const context = vm.createContext({});
    vm.runInContext(source("compareGameCCU"), context);
    expect(vm.runInContext(`[{game:{currentCCU:4,universeId:'1'},globalIndex:0},{game:{currentCCU:99,universeId:'2'},globalIndex:1}].sort(compareGameCCU).map(g=>g.globalIndex)`, context)).toEqual([1, 0]);
  });

  it("sorts communities by members and shows five per page with global ranks", () => {
    const context = vm.createContext({});
    vm.runInContext(source("communityPageData"), context);
    const page = vm.runInContext(`communityPageData(Array.from({length:7},(_,i)=>({id:String(i+1),name:'Group '+(i+1),memberCount:i*10})), '', 2)`, context);
    expect(page.items.map((item: {rank: number}) => item.rank)).toEqual([6, 7]);
    expect(page.items.map((item: {community: {id: string}}) => item.community.id)).toEqual(['2', '1']);
    expect(page.pages).toBe(2);
    expect(vm.runInContext(`communityPageData(Array.from({length:7},(_,i)=>({id:String(i+1),name:'Group '+(i+1),memberCount:i*10})), '', 1).items.length`, context)).toBe(5);
  });

  it("searches community names and IDs and clamps an empty result to page one", () => {
    const context = vm.createContext({});
    vm.runInContext(source("communityPageData"), context);
    vm.runInContext(`var groups=[{id:'123',name:'Test Studio',memberCount:10},{id:'456',name:'Other',memberCount:20}]`, context);
    expect(vm.runInContext(`communityPageData(groups,'STUDIO',1).items[0].community.id`, context)).toBe('123');
    expect(vm.runInContext(`communityPageData(groups,'456',1).items[0].rank`, context)).toBe(1);
    expect(vm.runInContext(`communityPageData(groups,'missing',9).page`, context)).toBe(1);
    expect(vm.runInContext(`communityPageData(groups,'missing',9).total`, context)).toBe(0);
  });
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
