import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import bodyMarkup from "@/legacy/bluzor-body.html?raw";
import engineSource from "@/legacy/bluzor-engine.js?raw";
import themeBuilderSource from "@/legacy/theme-builder.js?raw";
import epicFace from "@/assets/epic_smiley.webp.asset.json";
import christmasMusic from "@/assets/christmas_music.mp3.asset.json";
import halloweenMusic from "@/assets/halloween_music.mp3.asset.json";
import epicMusic from "@/assets/epic_music.mp3.asset.json";
import stringLights from "@/assets/christmas_string_lights.png.asset.json";
import presentImage from "@/assets/christmas_present.png.asset.json";
import pumpkinImage from "@/assets/halloween_pumpkin.png.asset.json";
import { assetUrl } from "@/lib/asset-url";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { OfflineIndicator } from "@/components/OfflineIndicator";

const pageMarkup = bodyMarkup
  .replace("__BLUZOR_VERIFIED_SRC__", "/verified.png")
  .replace("__BLUZOR_AVATAR_SRC__", "/bluzor_avatar.webp");

const TITLE = "Bluzor — Roblox & Discord Community Manager";
const DESCRIPTION =
  "Scaling and Improving Roblox Games. Live-tracked Roblox games, My Games, and Discord community operations by Bluzor.";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { communitySearch?: string; communityPage?: number } => ({
    ...(typeof search["communitySearch"] === "string" ? { communitySearch: search["communitySearch"] } : {}),
    ...(Number.isFinite(Number(search["communityPage"])) ? { communityPage: Number(search["communityPage"]) } : {}),
  }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type WebsiteStyle = "normal" | "christmas" | "halloween" | "epic";
type CloudPortfolio = { games: unknown[] | null; baselineVisits: number; updatedAt: string | null; websiteStyle: WebsiteStyle; themeSettings: Json };

// Bridge the original page script uses to read the shared games and make owner-only saves.
type BluzorCloud = {
  load: () => Promise<CloudPortfolio | null>;
  verify: (passcode: string) => Promise<boolean>;
  save: (
    passcode: string,
    payload: { games?: Record<string, unknown>[]; baselineVisits?: number },
  ) => Promise<{ ok: boolean; error: string | null; updatedAt: string | null }>;
  communityTotal: () => Promise<number>;
  saveThemeSettings: (passcode: string, settings: Json) => Promise<boolean>;
  setStyle: (passcode: string, style: WebsiteStyle) => Promise<boolean>;
  loadCommunities: (passcode: string) => Promise<unknown[]>;
  saveCommunity: (passcode: string, community: { id: string; name: string; memberCount: number; verified: boolean }, remove?: boolean) => Promise<boolean>;
  changePasscode: (passcode: string, next: string) => Promise<boolean>;
};

const bluzorCloud: BluzorCloud = {
  load: async () => {
    const { data, error } = await supabase
      .from("portfolio")
      .select("games, baseline_visits, updated_at, website_style, theme_settings")
      .eq("id", "main")
      .maybeSingle();
    if (error || !data) return null;
    return {
      games: Array.isArray(data.games) ? (data.games as unknown[]) : null,
      baselineVisits: Number(data.baseline_visits ?? 0),
      updatedAt: data.updated_at,
      websiteStyle: data.website_style as WebsiteStyle,
      themeSettings: data.theme_settings,
    };
  },
  saveThemeSettings: async (passcode, settings) => {
    const { data, error } = await supabase.rpc("save_theme_settings", { p_passcode: passcode, p_settings: settings });
    return !error && data === true;
  },
  // Passcode checks and owner saves run inside the database, so they work on any host.
  setStyle: async (passcode, style) => {
    const { data, error } = await supabase.rpc("set_website_style", { p_passcode: passcode, p_style: style });
    return !error && data === true;
  },
  verify: async (passcode) => {
    const { data, error } = await supabase.rpc("verify_owner_passcode", { p_passcode: passcode });
    return !error && data === true;
  },
  save: async (passcode, payload) => {
    const args: { p_passcode: string; p_games?: Json; p_baseline_visits?: number } = {
      p_passcode: passcode,
    };
    if (payload.games) args.p_games = payload.games as Json;
    if (payload.baselineVisits !== undefined) args.p_baseline_visits = payload.baselineVisits;
    const { data, error } = await supabase.rpc("save_portfolio", args);
    if (error || !data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, error: "save_failed", updatedAt: null };
    }
    const result = data as { ok?: boolean; error?: string | null; updatedAt?: string | null };
    return { ok: result.ok === true, error: result.error ?? null, updatedAt: result.updatedAt ?? null };
  },
  communityTotal: async () => {
    const { data, error } = await supabase.rpc("private_community_member_total");
    if (error) throw error;
    return Number(data ?? 0);
  },
  loadCommunities: async (passcode) => {
    const { data, error } = await supabase.rpc("load_owner_communities", { p_passcode: passcode });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  },
  saveCommunity: async (passcode, community, remove = false) => {
    const { data, error } = await supabase.rpc("save_owner_community", {
      p_passcode: passcode, p_id: Number(community.id), p_name: community.name,
      p_members: community.memberCount, p_verified: community.verified, p_remove: remove,
    });
    return !error && data === true;
  },
  changePasscode: async (passcode, next) => {
    const { data, error } = await supabase.rpc("change_owner_passcode", {
      p_passcode: passcode,
      p_next: next,
    });
    return !error && data === true;
  },
};

declare global {
  interface Window {
    __bluzorEngineLoaded?: boolean;
    __bluzorSounds?: { hover: string; click: string; music: string; styles?: Partial<Record<WebsiteStyle, string>> };
    __bluzorEpicFace?: string;
    __bluzorDecorImages?: { lights: string; present: string; pumpkin: string };
    __bluzorCloud?: BluzorCloud;
  }
}

export function Index() {
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const [mobileMenuSlot, setMobileMenuSlot] = useState<HTMLElement | null>(null);
  const [heroSlot, setHeroSlot] = useState<HTMLElement | null>(null);
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const actionsRow = document.querySelector("header > div > div:last-child");
    if (actionsRow) {
      let mount = actionsRow.querySelector<HTMLElement>("[data-pwa-slot='header']");
      if (!mount) {
        mount = document.createElement("span");
        mount.className = "contents";
        mount.setAttribute("data-pwa-slot", "header");
        const musicBtn = document.getElementById("music-toggle");
        if (musicBtn && musicBtn.parentElement === actionsRow) {
          actionsRow.insertBefore(mount, musicBtn);
        } else {
          actionsRow.appendChild(mount);
        }
      }
      setHeaderSlot(mount);
    }

    const mobileNavList = document.querySelector("#mobile-nav > div");
    if (mobileNavList) {
      let menuMount = mobileNavList.querySelector<HTMLElement>("[data-pwa-slot='menu']");
      if (!menuMount) {
        menuMount = document.createElement("div");
        menuMount.className = "border-t border-white/[0.06]";
        menuMount.setAttribute("data-pwa-slot", "menu");
        mobileNavList.appendChild(menuMount);
      }
      setMobileMenuSlot(menuMount);
    }

    const heroInstallEl = document.getElementById("hero-install-slot");
    if (heroInstallEl) setHeroSlot(heroInstallEl);

    const footerInstallEl = document.getElementById("footer-install-slot");
    if (footerInstallEl) setFooterSlot(footerInstallEl);

    // The original page's script runs as a classic script so its inline onclick handlers find
    // their global functions. It must only run once per page load.
    if (window.__bluzorEngineLoaded) return;
    window.__bluzorEngineLoaded = true;
    window.__bluzorEpicFace = assetUrl(epicFace.url);
    window.__bluzorDecorImages = { lights: assetUrl(stringLights.url), present: assetUrl(presentImage.url), pumpkin: assetUrl(pumpkinImage.url) };
    window.__bluzorSounds = {
      hover: "/ui_hover.mp3",
      click: "/ui_click.mp3",
      music: "/background_music.mp3",
      styles: { christmas: assetUrl(christmasMusic.url), halloween: assetUrl(halloweenMusic.url), epic: assetUrl(epicMusic.url) },
    };
    window.__bluzorCloud = bluzorCloud;
    const script = document.createElement("script");
    script.textContent = themeBuilderSource + "\n" + engineSource;
    document.body.appendChild(script);
  }, []);

  return (
    <>
      <div className="contents" suppressHydrationWarning dangerouslySetInnerHTML={{__html: pageMarkup}} />
      {headerSlot && createPortal(<PWAInstallButton variant="header" />, headerSlot)}
      {mobileMenuSlot && createPortal(<PWAInstallButton variant="menu" />, mobileMenuSlot)}
      {heroSlot && createPortal(<PWAInstallButton variant="hero" />, heroSlot)}
      {footerSlot && createPortal(<PWAInstallButton variant="footer" />, footerSlot)}
      <OfflineIndicator />
    </>
  );
}
