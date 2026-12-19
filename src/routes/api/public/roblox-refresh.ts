import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { z } from "zod";

export const Route = createFileRoute("/api/public/roblox-refresh")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const input = z.object({ kind: z.literal("roblox-stats") }).safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Invalid job" }, { status: 400 });
    const { refreshBackgroundStats } = await import("@/lib/roblox.server");
    try { return Response.json(await refreshBackgroundStats()); }
    catch { return Response.json({ error: "Tracking unavailable; existing stats preserved" }, { status: 503 }); }
  } } },
});