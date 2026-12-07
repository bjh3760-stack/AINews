# GitHub snapshot mirror

Each successfully published ChatGPT Site briefing is mirrored here as
`<briefing-id>.json` (for example, `2026-12-07-0900.json`).

The GitHub Pages build merges these files with the historical archive in
`data/briefings.ts`. A push to `main` triggers the Pages build and deploy, and
the homepage and integrated search include the mirrored briefings.

Only copy the final public briefing payload after the corresponding ChatGPT Site
snapshot has been deployed and live-verified. Do not include API keys, secrets,
Telegram handles or raw posts, private comparison ledgers, collection evidence,
unpublished candidates, or operational logs.
