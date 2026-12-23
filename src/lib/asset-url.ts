// Lovable serves these CDN paths; external hosts do not have that endpoint.
const ASSET_ORIGIN = "https://bluzor.lovable.app";

export function assetUrl(path: string): string {
  return path.startsWith("/__l5e/assets-v1/") ? new URL(path, ASSET_ORIGIN).href : path;
}