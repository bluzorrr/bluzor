import { beforeEach, describe, expect, it, vi } from "vitest";
import { lookupCommunity, lookupGameStats, refreshBackgroundStats } from "@/lib/roblox.server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  rpc: mocks.rpc,
  from: (table: string) => table === "portfolio" ? {
    select: () => ({ eq: () => ({ single: async () => ({ data: { games: [{ universeId: "1", peakCCU: 500 }] }, error: null }) }) }),
  } : {
    select: () => ({ order: () => ({ order: () => ({ limit: async () => ({ data: [{ group_id: 7 }], error: null }) }) }) }),
    update: (value: unknown) => ({ eq: async () => { mocks.update(value); return { error: null }; } }),
  },
} }));

beforeEach(() => { vi.restoreAllMocks(); mocks.rpc.mockReset().mockResolvedValue({ error: null }); mocks.update.mockReset(); });

describe("background Roblox stats", () => {
  it("rejects a response for a different community ID", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: 8, name: "Wrong", memberCount: 10 })));
    await expect(lookupCommunity("7")).rejects.toThrow("Community ID mismatch");
  });

  it("retries the alternate Roblox host after failure", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce(Response.json({ id: 7, name: "Correct", memberCount: 123, hasVerifiedBadge: true }));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupCommunity("7")).toEqual({ id: "7", name: "Correct", memberCount: 123, verified: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("filters unrelated games from a batched response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [{ id: 1, name: "One", playing: 10, visits: 100 }, { id: 2, name: "Two", playing: 20, visits: 200 }] })));
    expect((await lookupGameStats(["1"])).map((game) => game.universeId)).toEqual(["1"]);
  });

  it("saves game and private community stats without any browser visitor", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.includes("/groups/") ?
      { id: 7, name: "Private", memberCount: 123 } : { data: [{ id: 1, name: "One", playing: 10, visits: 100 }] })));
    expect(await refreshBackgroundStats()).toEqual({ updatedGames: 1, updatedCommunities: 1, failures: 0 });
    expect(mocks.rpc).toHaveBeenCalledWith("apply_background_game_stats", { p_stats: [expect.objectContaining({ universeId: "1", currentCCU: 10, visits: 100 })] });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ member_count: 123, name: "Private" }));
  });

  it("never replaces stored counts with zero when Roblox is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));
    const result = await refreshBackgroundStats();
    expect(result.updatedGames).toBe(0);
    expect(result.failures).toBe(2);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith({ stats_updated_at: expect.any(String) });
  });
});