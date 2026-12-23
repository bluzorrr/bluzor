import { describe, expect, it } from "vitest";
import { assetUrl } from "../lib/asset-url";

describe("External-host media addresses", () => {
  it("serves Lovable CDN media from the public asset host, not Vercel", () => {
    const path = "/__l5e/assets-v1/example/christmas_string_lights.png";
    expect(assetUrl(path)).toBe(`https://bluzor.lovable.app${path}`);
  });
  it("keeps local files and existing absolute addresses unchanged", () => {
    expect(assetUrl("/background_music.mp3")).toBe("/background_music.mp3");
    expect(assetUrl("https://example.com/image.png")).toBe("https://example.com/image.png");
  });
});