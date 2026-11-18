import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import bodyMarkup from "@/legacy/bluzor-body.html?raw";
import engineSource from "@/legacy/bluzor-engine.js?raw";

const TITLE = "Bluzor — Roblox & Discord Community Manager";
const DESCRIPTION =
  "Scaling and Improving Roblox Games. Live-tracked Roblox games, My Games, and Discord community operations by Bluzor.";

export const Route = createFileRoute("/")({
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

declare global {
  interface Window {
    __bluzorEngineLoaded?: boolean;
  }
}

function Index() {
  useEffect(() => {
    // The original page's script runs as a classic script so its inline onclick handlers find
    // their global functions. It must only run once per page load.
    if (window.__bluzorEngineLoaded) return;
    window.__bluzorEngineLoaded = true;
    const script = document.createElement("script");
    script.textContent = engineSource;
    document.body.appendChild(script);
  }, []);

  return <div className="contents" dangerouslySetInnerHTML={{ __html: bodyMarkup }} />;
}
