import { createFileRoute, notFound } from "@tanstack/react-router";
import { Index } from "./index";

const ALLOWED_SECTIONS = new Set(["home", "list", "games", "projects", "operations", "contact"]);

export const Route = createFileRoute("/$")({
  loader: ({ params }) => {
    const slug = (params._splat || "").replace(/\/+$/, "");
    if (!ALLOWED_SECTIONS.has(slug)) {
      throw notFound();
    }
  },
  component: Index,
});
