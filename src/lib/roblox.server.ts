import { z } from "zod";

const communitySchema = z.object({
  id: z.number().int().positive(), name: z.string(), memberCount: z.number().nonnegative(),
  hasVerifiedBadge: z.boolean().optional(),
});

export async function robloxJson(path: string, host: "groups" | "games" | "thumbnails") {
  // Direct Roblox requests avoid browser CORS and third-party CORS relays.
  for (const domain of ["roblox.com", "roproxy.com"]) {
    try {
      const response = await fetch(`https://${host}.${domain}${path}`, { signal: AbortSignal.timeout(2500) });
      if (response.ok) return await response.json() as unknown;
    } catch { /* Try the alternate host; callers retain cached stats on failure. */ }
  }
  throw new Error("Roblox is temporarily unavailable");
}

export async function lookupCommunity(id: string) {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) throw new Error("Invalid community ID");
  const group = communitySchema.parse(await robloxJson(`/v1/groups/${id}`, "groups"));
  if (String(group.id) !== id) throw new Error("Community ID mismatch");
  return { id, name: group.name, memberCount: group.memberCount, verified: group.hasVerifiedBadge === true };
}

const gamesSchema = z.object({ data: z.array(z.object({
  id: z.number(), playing: z.number().nonnegative(), visits: z.number().nonnegative(),
  favoritedCount: z.number().nonnegative().optional(), name: z.string(),
  creator: z.object({ id: z.number(), name: z.string(), type: z.string(), hasVerifiedBadge: z.boolean().optional() }).optional(),
})) });

export async function lookupGameStats(ids: string[]) {
  const result = gamesSchema.parse(await robloxJson(`/v1/games?universeIds=${ids.join(",")}&languageCode=en`, "games"));
  return result.data.filter((game) => ids.includes(String(game.id))).map((game) => ({
    universeId: String(game.id), currentCCU: game.playing, visits: game.visits,
    favorites: game.favoritedCount ?? 0, name: game.name,
    ...(game.creator ? { creatorId: String(game.creator.id), creatorName: game.creator.name,
      creatorType: game.creator.type, creatorVerified: game.creator.hasVerifiedBadge === true } : {}),
    statsUpdatedAt: new Date().toISOString(),
  }));
}

export async function refreshBackgroundStats() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: portfolio, error } = await supabaseAdmin.from("portfolio").select("games").eq("id", "main").single();
  if (error) throw error;
  const games = z.array(z.record(z.unknown())).parse(portfolio.games ?? []);
  const ids = [...new Set(games.map((game) => String(game["universeId"])).filter((id) => /^[1-9]\d*$/.test(id)))].slice(0, 200);
  let updatedGames = 0;
  let failures = 0;
  for (let offset = 0; offset < ids.length; offset += 50) {
    try {
      const stats = await lookupGameStats(ids.slice(offset, offset + 50));
      const { error: saveError } = await supabaseAdmin.rpc("apply_background_game_stats", { p_stats: stats });
      if (saveError) throw saveError;
      updatedGames += stats.length;
    } catch { failures++; }
  }
  const publicGroups = [...new Map(games.filter((game) => game["creatorType"] === "Group")
    .sort((a, b) => String(a["communityUpdatedAt"] ?? "").localeCompare(String(b["communityUpdatedAt"] ?? "")))
    .map((game) => [String(game["creatorId"]), game])).keys()].slice(0, 5);
  const publicPending = [...publicGroups];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let id = publicPending.shift(); id; id = publicPending.shift()) {
      try {
        const group = await lookupCommunity(id);
        const patches = games.filter((game) => String(game["creatorId"]) === id && game["creatorType"] === "Group")
          .map((game) => ({ universeId: String(game["universeId"]), communityMembers: group.memberCount,
            creatorVerified: group.verified, communityUpdatedAt: new Date().toISOString() }));
        const { error: saveError } = await supabaseAdmin.rpc("apply_background_game_stats", { p_stats: patches });
        if (saveError) throw saveError;
      } catch { failures++; }
    }
  }));
  // Bound each run; oldest private groups are refreshed first, including after failures.
  const { data: communities, error: groupError } = await supabaseAdmin.from("community_contributions")
    .select("group_id").order("stats_updated_at").order("group_id").limit(5);
  if (groupError) throw groupError;
  let updatedCommunities = 0;
  const pending = [...(communities ?? [])];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let group = pending.shift(); group; group = pending.shift()) {
      try {
        const fresh = await lookupCommunity(String(group.group_id));
        const { error: saveError } = await supabaseAdmin.from("community_contributions").update({
          name: fresh.name, member_count: fresh.memberCount, verified: fresh.verified,
          stats_updated_at: new Date().toISOString(),
        }).eq("group_id", group.group_id);
        if (saveError) throw saveError;
        updatedCommunities++;
      } catch {
        failures++;
        await supabaseAdmin.from("community_contributions").update({ stats_updated_at: new Date().toISOString() }).eq("group_id", group.group_id);
      }
    }
  }));
  return { updatedGames, updatedCommunities, failures };
}