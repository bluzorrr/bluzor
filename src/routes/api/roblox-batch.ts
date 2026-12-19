import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/roblox-batch")({
  server: { handlers: { GET: async ({ request }) => {
    const params = new URL(request.url).searchParams;
    const input = z.object({ ids: z.string().regex(/^[1-9]\d*(,[1-9]\d*){0,199}$/), kind: z.enum(["games", "votes", "icons", "thumbnails"]) })
      .safeParse({ ids: params.get("ids"), kind: params.get("kind") });
    if (!input.success) return Response.json({ error: "Invalid lookup" }, { status: 400 });
    const { ids, kind } = input.data;
    const paths = {
      games: `/v1/games?universeIds=${ids}&languageCode=en`, votes: `/v1/games/votes?universeIds=${ids}`,
      icons: `/v1/games/icons?universeIds=${ids}&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false`,
      thumbnails: `/v1/games/multiget/thumbnails?universeIds=${ids}&countPerUniverse=1&defaults=true&size=768x432&format=Png`,
    };
    try {
      const { robloxJson } = await import("@/lib/roblox.server");
      return Response.json(await robloxJson(paths[kind], kind === "games" || kind === "votes" ? "games" : "thumbnails"),
        { headers: { "Cache-Control": "public, max-age=5" } });
    } catch { return Response.json({ error: "Roblox temporarily unavailable; retain cached stats" }, { status: 503 }); }
  } } },
});