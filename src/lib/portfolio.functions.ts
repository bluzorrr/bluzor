import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";

type PortfolioUpdate = Database["public"]["Tables"]["portfolio"]["Update"];
type Json = NonNullable<PortfolioUpdate["games"]>;

// Owner-only writes for the shared portfolio. The passcode is checked on the server against a
// salted hash, so visitors can read the games but never change them.

const passcodeSchema = z.string().min(1).max(200);
const gamesSchema = z
  .array(z.record(z.string(), z.unknown()))
  .max(200)
  .refine((games) => JSON.stringify(games).length < 1_000_000, "Portfolio is too large");

async function sha256Hex(text: string) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkPasscode(passcode: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("owner_secret")
    .select("salt, hash")
    .eq("id", "main")
    .maybeSingle();
  if (error || !data) {
    console.error("Owner secret lookup failed", error);
    return false;
  }
  const ok = (await sha256Hex(data.salt + passcode)) === data.hash;
  // Slow down guessing a little.
  if (!ok) await new Promise((resolve) => setTimeout(resolve, 600));
  return ok;
}

export const verifyOwnerPasscode = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ passcode: passcodeSchema }).parse(input))
  .handler(async ({ data }) => ({ ok: await checkPasscode(data.passcode) }));

export const savePortfolio = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        passcode: passcodeSchema,
        games: gamesSchema.optional(),
        baselineVisits: z.number().min(0).max(1e13).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    if (!(await checkPasscode(data.passcode))) return { ok: false, error: "unauthorized" as const, updatedAt: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const update: PortfolioUpdate = { updated_at: new Date().toISOString() };
    if (data.games) update.games = data.games as Json;
    if (data.baselineVisits !== undefined) update.baseline_visits = Math.round(data.baselineVisits);
    const { error } = await supabaseAdmin.from("portfolio").update(update).eq("id", "main");
    if (error) {
      console.error("Portfolio save failed", error);
      return { ok: false, error: "save_failed" as const, updatedAt: null };
    }
    return { ok: true, error: null, updatedAt: update.updated_at ?? null };
  });

export const changeOwnerPasscode = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ passcode: passcodeSchema, next: z.string().trim().min(4).max(200) }).parse(input),
  )
  .handler(async ({ data }) => {
    if (!(await checkPasscode(data.passcode))) return { ok: false };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const salt = randomSalt();
    const hash = await sha256Hex(salt + data.next);
    const { error } = await supabaseAdmin
      .from("owner_secret")
      .update({ salt, hash, updated_at: new Date().toISOString() })
      .eq("id", "main");
    if (error) {
      console.error("Passcode change failed", error);
      return { ok: false };
    }
    return { ok: true };
  });
