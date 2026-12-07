#!/usr/bin/env python3
"""Audit dynamic first-party Tech Blog listings and verify canonical bodies.

This collector deliberately refuses to turn an empty server-rendered listing into
"zero news".  When a publisher hydrates its cards in the browser, provide a
rendered DOM snapshot named ``<slug>-listing.html`` in ``--rendered-dir``.  The
collector then opens every candidate body, verifies a publisher-owned date, and
keeps articles dated today or yesterday in Asia/Seoul.

The six profiles below are the complete active allowlist. Output is private
audit JSON, not public Site data.
"""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlsplit, urlunsplit

from lxml import html


KST = timezone(timedelta(hours=9))
TRANSIENT_HTTP = {408, 425, 429, 500, 502, 503, 504}
DATE_META_NAMES = {
    "article:published_time", "datepublished", "releasedate", "publishdate",
    "publication_date", "date", "dcterms.date",
}


@dataclass(frozen=True)
class SourceProfile:
    name: str
    slug: str
    listing_url: str
    article_pattern: re.Pattern[str]


PROFILES = (
    SourceProfile(
        "Samsung Semiconductor", "samsung-semiconductor",
        "https://semiconductor.samsung.com/news-events/tech-blog/",
        re.compile(r"^https://semiconductor\.samsung\.com/news-events/tech-blog/[^/?#]+/?$"),
    ),
    SourceProfile(
        "SK hynix", "sk-hynix",
        "https://news.skhynix.com/en/category/tech-and-ai/",
        re.compile(r"^https://news\.skhynix\.com/en/(?!category/|tag/|author/)[^/?#]+/?$"),
    ),
    SourceProfile(
        "Micron", "micron", "https://www.micron.com/about/blog",
        re.compile(r"^https://www\.micron\.com/about/blog/(?!blog-authors/)[^?#]+$"),
    ),
    SourceProfile(
        "CXMT", "cxmt", "https://www.cxmt.com/en/news.html",
        re.compile(r"^https://www\.cxmt\.com/en/news/info_\d+\.html$"),
    ),
    SourceProfile(
        "Kioxia", "kioxia", "https://www.kioxia.com/en-jp/news.html",
        re.compile(r"^https://(?:www\.kioxia\.com/en-jp/(?:about|business)/news/20\d{2}/[^/?#]+|www\.kioxia-holdings\.com/(?:en-jp|ja-jp)/[^?#]+)\.html$"),
    ),
    SourceProfile(
        "Sandisk", "sandisk", "https://www.sandisk.com/company/newsroom",
        re.compile(r"^https://www\.sandisk\.com/company/newsroom/(?:press-releases|blogs)/20\d{2}/[^/?#]+/?$"),
    ),
)


def canonical_url(value: str) -> str:
    parts = urlsplit(value)
    path = re.sub(r"/{2,}", "/", parts.path)
    if path != "/":
        path = path.rstrip("/")
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, "", ""))


def fetch(url: str, timeout: float) -> tuple[bytes | None, list[dict[str, str]]]:
    """Retry only transient failures; parser-empty is handled by path switching."""
    attempts: list[dict[str, str]] = []
    for attempt in range(1, 6):
        stamp = datetime.now(KST).isoformat(timespec="seconds")
        try:
            request = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 TechBlogCoverageAudit/1.0"},
            )
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read(8_000_000)
                status = getattr(response, "status", 200)
            attempts.append({"attempt": str(attempt), "timestamp": stamp,
                             "endpoint": url, "result": f"HTTP_{status}"})
            return body, attempts
        except urllib.error.HTTPError as error:
            attempts.append({"attempt": str(attempt), "timestamp": stamp,
                             "endpoint": url, "error": f"HTTP_{error.code}"})
            if error.code not in TRANSIENT_HTTP:
                break
        except (TimeoutError, urllib.error.URLError, ConnectionError) as error:
            attempts.append({"attempt": str(attempt), "timestamp": stamp,
                             "endpoint": url, "error": type(error).__name__})
        if attempt < 5:
            time.sleep(min(attempt, 2))
    return None, attempts


def parse_listing(body: bytes, profile: SourceProfile) -> list[str]:
    root = html.fromstring(body)
    found: list[str] = []
    for href in root.xpath("//a[@href]/@href"):
        value = canonical_url(urljoin(profile.listing_url, href.strip()))
        if value != canonical_url(profile.listing_url) and profile.article_pattern.match(value):
            found.append(value)
    return list(dict.fromkeys(found))


def iter_json(value: Any):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from iter_json(child)
    elif isinstance(value, list):
        for child in value:
            yield from iter_json(child)


def parse_date(value: str) -> tuple[date, str] | None:
    raw = re.sub(r"\s+", " ", value.strip()).strip("[]() ,.-")
    iso = raw.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(iso)
        if parsed.tzinfo:
            return parsed.astimezone(KST).date(), "timestamp"
        return parsed.date(), "date"
    except ValueError:
        pass
    for pattern, precision in (
        ("%B %d, %Y", "date"), ("%b %d, %Y", "date"),
        ("%d %B %Y", "date"), ("%d %b %Y", "date"),
        ("%m/%d/%Y", "date"), ("%Y/%m/%d", "date"),
    ):
        try:
            return datetime.strptime(raw, pattern).date(), precision
        except ValueError:
            continue
    return None


def article_evidence(body: bytes, url: str) -> dict[str, Any]:
    root = html.fromstring(body)
    title = ""
    date_values: list[tuple[str, str]] = []

    for node in root.xpath('//script[@type="application/ld+json"]'):
        try:
            payload = json.loads(node.text or "")
        except (TypeError, json.JSONDecodeError):
            continue
        for item in iter_json(payload):
            if not title and item.get("headline"):
                title = str(item["headline"]).strip()
            if item.get("datePublished"):
                date_values.append((str(item["datePublished"]), "json-ld:datePublished"))

    for meta in root.xpath("//meta[@content]"):
        key = (meta.get("property") or meta.get("name") or "").strip().lower()
        if key in DATE_META_NAMES:
            date_values.append((meta.get("content", ""), f"meta:{key}"))

    if not title:
        headings = root.xpath("//h1//text()")
        title = " ".join(text.strip() for text in headings if text.strip())
    if not title:
        title = " ".join(text.strip() for text in root.xpath("//title//text()") if text.strip())

    text = " ".join(part.strip() for part in root.xpath("//body//text()") if part.strip())
    for match in re.finditer(
        r"(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+20\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d{2}|\d{2}/\d{2}/20\d{2}",
        text,
        re.I,
    ):
        date_values.append((match.group(0), "body"))

    published = None
    for value, source in date_values:
        parsed = parse_date(value)
        if parsed:
            published = {"date_kst": parsed[0].isoformat(), "precision": parsed[1],
                         "value": value, "evidence": source}
            break
    return {
        "url": canonical_url(url), "title": title.strip(), "published": published,
        "body_verified": len(text) >= 400,
    }


def rendered_listing(profile: SourceProfile, rendered_dir: Path | None) -> bytes | None:
    if not rendered_dir:
        return None
    path = rendered_dir / f"{profile.slug}-listing.html"
    return path.read_bytes() if path.is_file() else None


def audit_source(profile: SourceProfile, today: date, rendered_dir: Path | None,
                 timeout: float) -> dict[str, Any]:
    previous = today - timedelta(days=1)
    listing_body, attempts = fetch(profile.listing_url, timeout)
    urls = parse_listing(listing_body, profile) if listing_body else []
    path = "RAW_LISTING"
    if not urls:
        rendered = rendered_listing(profile, rendered_dir)
        if rendered:
            urls = parse_listing(rendered, profile)
            path = "RENDERED_DOM"
        else:
            return {
                "source": profile.name, "listing_url": profile.listing_url,
                "status": "RENDER_REQUIRED", "path": "RAW_LISTING_EMPTY",
                "attempts": attempts, "latest": None, "in_scope": [],
                "next_action": f"capture hydrated DOM as {profile.slug}-listing.html",
            }

    articles = []
    boundary = None
    for url in urls:
        body, body_attempts = fetch(url, timeout)
        attempts.extend(body_attempts)
        if not body:
            continue
        evidence = article_evidence(body, url)
        articles.append(evidence)
        published = evidence.get("published")
        if published and date.fromisoformat(published["date_kst"]) < previous:
            boundary = evidence
            break

    dated = [item for item in articles if item.get("published")]
    latest = dated[0] if dated else None
    in_scope = [item for item in dated if
                previous <= date.fromisoformat(item["published"]["date_kst"]) <= today
                and item["body_verified"]]
    if not latest:
        status = "PARTIAL_DATE_UNVERIFIED"
    elif not boundary:
        status = "PARTIAL_BOUNDARY_MISSING"
    else:
        status = "COVERAGE_OK"
    return {
        "source": profile.name, "listing_url": profile.listing_url,
        "status": status, "path": path, "attempts": attempts,
        "latest": latest, "in_scope": in_scope,
        "pre_window_boundary": boundary,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--today", required=True, type=date.fromisoformat,
                        help="Asia/Seoul calendar date, YYYY-MM-DD")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--rendered-dir", type=Path)
    parser.add_argument("--timeout", type=float, default=12.0)
    parser.add_argument("--source", action="append",
                        choices=[profile.slug for profile in PROFILES])
    args = parser.parse_args()
    selected = [profile for profile in PROFILES
                if not args.source or profile.slug in args.source]
    results = [audit_source(profile, args.today, args.rendered_dir, args.timeout)
               for profile in selected]
    payload = {
        "coverage_date_kst": args.today.isoformat(),
        "previous_date_kst": (args.today - timedelta(days=1)).isoformat(),
        "generated_at_kst": datetime.now(KST).isoformat(timespec="seconds"),
        "sources": results,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(args.output.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
                         encoding="utf-8")
    temporary.replace(args.output)
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    if any(result["status"].startswith(("RENDER_REQUIRED", "PARTIAL")) for result in results):
        raise SystemExit(2)


if __name__ == "__main__":
    main()
