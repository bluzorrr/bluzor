import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/community")({
  server: { handlers: { GET: async ({ request }) => {
    const id = z.string().regex(/^[1-9]\d*$/).safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success || !Number.isSafeInteger(Number(id.data))) return Response.json({ error: "Invalid community ID" }, { status: 400 });
    try {
      const { lookupCommunity } = await import("@/lib/roblox.server");
      return Response.json(await lookupCommunity(id.data), { headers: { "Cache-Control": "public, max-age=10" } });
    } catch {
      return Response.json({ error: "Roblox lookup unavailable. Try again shortly; the ID may still be correct." }, { status: 503 });
    }
  } } },
});