# Dynamic Tech Blog source runbook

Samsung Semiconductor, SK hynix, Micron, CXMT, Kioxia, and Sandisk are the
complete active **Tech Blog** allowlist. This scope reduction applies only to
Tech Blog; the existing Main News/Telegram pipeline and the four Global Market
Research publishers remain active. Some listings render all or part of their
news cards after JavaScript executes, so a successful HTTP status with no
article cards is **not** evidence of zero news.

## Mandatory collection steps

1. Open the exact official listing URL in `scripts/tech-blog-source-audit.py`.
2. Parse first-party article URLs from the raw response.
3. If parsing returns no articles or stale cards, immediately load the same URL
   in a JavaScript-capable browser and capture the hydrated DOM. Save it as
   `<slug>-listing.html`; do not label the source `COVERAGE_OK_0` yet.
4. Walk cards newest to oldest until a publisher-dated item older than the
   previous Asia/Seoul calendar date is confirmed.
5. Open every potentially in-range canonical article. Establish its date from
   JSON-LD `datePublished`, publication meta tags, or publisher body text. A
   listing/search timestamp is discovery evidence only.
6. Keep all body-verified items dated today or yesterday. Compare canonical URL,
   normalized title, and event identity with the rolling 72-hour private ledger.
   If that ledger is unavailable, record `72H_COMPARE_SKIPPED_NO_LEDGER`, retain
   exact URL/title checks against the accessible published archive, and continue.
7. Persist the latest verified title/date/URL, in-range count, dated boundary,
   exact path used, and every retry. `RENDER_REQUIRED` or a missing boundary is
   `PARTIAL` and must block a false zero-result declaration.

## Source-specific paths

| Source | Official listing inspected | Hydrated-card signal | Body date priority |
|---|---|---|---|
| Samsung Semiconductor | https://semiconductor.samsung.com/news-events/tech-blog/ | Tech Blog article cards | JSON-LD `datePublished`, `releaseDate` |
| SK hynix | https://news.skhynix.com/en/category/tech-and-ai/ | Tech & AI article cards | body date, then JSON-LD/meta |
| Micron | https://www.micron.com/about/blog | `.cmp-blog__tile` cards; AEM search component | JSON-LD `datePublished`, displayed `Published:` |
| CXMT | https://www.cxmt.com/en/news.html | official news cards | body date, then JSON-LD/meta |
| Kioxia | https://www.kioxia.com/en-jp/news.html | official news list | publisher listing date, then canonical body/meta |
| Sandisk | https://www.sandisk.com/company/newsroom | hydrated Press Release/Blogs cards | `article:published_time`, body dateline |

Run the audit after a rendered-DOM capture:

```bash
python3 scripts/tech-blog-source-audit.py \
  --today 2026-10-14 \
  --rendered-dir .briefing-internal/rendered \
  --output .briefing-internal/2026-10-14-tech-blog-audit.json
```

The script retries transient fetch failures up to five total attempts. Parser
empty/stale content switches to the rendered path immediately instead of
repeating an invalid parser result.
