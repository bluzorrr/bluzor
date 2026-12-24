<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The home page is the user's original static HTML, kept verbatim in `src/legacy/` (`bluzor-body.html` markup, `bluzor-engine.js` script) and mounted by `src/routes/index.tsx`; the script runs once as a classic script so its inline `onclick` globals work. Why: the user requires the page to stay identical to their file, so edit those files instead of rewriting it in React.
- `src/styles.css` carries Tailwind v3 parity overrides (v3 palette, radius/blur scale, line-height, space-y, gradients, layered Font Awesome). Why: the original was built on the Tailwind v3 CDN and must render identically on v4.
- Games and the visits offset are shared through the `portfolio` table (public read); owner writes go through database RPCs (`verify_owner_passcode`, `save_portfolio`, `change_owner_passcode`, security definer) that check the passcode against a salted hash in `owner_secret`. `src/routes/index.tsx` exposes this to the legacy script as `window.__bluzorCloud`. Why: visitors must see the owner's games, and the passcode must never ship to the browser, and the site must also run on hosts without the service key (e.g. Vercel).

- Private community contributions stay in `community_contributions` with no public table grants or read policies; passcode-checked RPCs expose owner details, while a fixed aggregate RPC exposes only member totals. Never merge them into public portfolio JSON. Why: hiding a list visually does not protect private contribution details.
- Scheduled Roblox tracking uses the authenticated `/api/public/roblox-refresh` callback and service-only stat merges; community and batch lookups use fixed-host server routes. Why: tracking must survive absent visitors without trusting public writes or exposing private communities.
- Resolve Lovable CDN pointer paths through `src/lib/asset-url.ts` when passing media into the legacy page; keep ordinary local paths unchanged. Why: external hosts lack Lovable's asset endpoint, so CDN media must use the verified public Lovable origin.

- The legacy theme builder stores structured theme/page settings through the passcode-checked save_theme_settings RPC; render edits as text or validated HTTPS media URLs, never executable HTML/CSS. Why: owner-only editing must work across hosts without exposing write access or scripts.
