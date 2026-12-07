#!/usr/bin/env python3
"""Collect public Telegram preview posts without MTProto or authentication.

The result is internal evidence. Never copy post URLs or channel handles into a
public briefing. A post is window eligible only when its own HTML supplies an
ISO timestamp in time[datetime].
"""

import argparse
import json
import os
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from lxml import html


ACTIVE = (
    "kwusa", "chinadagudong", "merITz_tech", "china_kis",
    "GlobalTechMoon", "KISemicon", "joonsungkim", "HANAchina",
    "autoteamkorea",
)
BATCHES = (ACTIVE[:4], ACTIVE[4:7], ACTIVE[7:])
PREVIEW_HOSTS = ("t.me", "telegram.me")


def parse_page(body, handle):
    """Return [(id, ISO datetime, text, external links), ...] from source HTML."""
    root = html.fromstring(body)
    posts = []
    for element in root.xpath('//*[@data-post]'):
        label = element.get("data-post", "")
        prefix, separator, number = label.rpartition("/")
        if not separator or prefix.lower() != handle.lower() or not number.isdigit():
            continue
        dates = element.xpath('.//time[@datetime]/@datetime')
        if len(dates) != 1:
            raise ValueError(f"missing/ambiguous publisher timestamp: {label}")
        published = datetime.fromisoformat(dates[0])
        if published.tzinfo is None:
            raise ValueError(f"timezone missing: {label}")
        content = element.xpath('.//*[contains(concat(" ", normalize-space(@class), " "), " tgme_widget_message_text ")]')
        text = "\n".join(" ".join(node.itertext()).strip() for node in content)
        urls = []
        for node in content:
            urls.extend(link for link in node.xpath('.//a/@href')
                        if link.startswith(("https://", "http://"))
                        and not any(host in link.lower() for host in
                                    ("t.me/", "telegram.me/", "tgstat", "telemetr")))
        posts.append({"post_id": int(number), "published": published.isoformat(),
                      "text": text, "external_links": list(dict.fromkeys(urls))})
    if not posts:
        raise ValueError("parser-empty page")
    ids = [post["post_id"] for post in posts]
    if ids != sorted(ids) or len(ids) != len(set(ids)):
        raise ValueError("non-monotonic or duplicate post IDs")
    return posts


def fetch(handle, host, before=None):
    url = f"https://{host}/s/{handle}"
    if before is not None:
        url += "?" + urlencode({"before": before})
    attempts = []
    def log(result):
        stamp = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
        attempts.append(f"{len(attempts) + 1}:{stamp}:{result}")
    for attempt in range(1, 6):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(request, timeout=8) as response:
                body = response.read(4_000_000)
            if b"Site Unavailable" in body:
                log("PROXY_UNAVAILABLE")
                break
            posts = parse_page(body, handle)
            log("OK")
            return posts, attempts, url
        except urllib.error.HTTPError as error:
            log(f"HTTP_{error.code}")
            if error.code not in (408, 429, 500, 502, 503, 504):
                break
        except (TimeoutError, urllib.error.URLError, ConnectionError) as error:
            log(type(error).__name__)
        except ValueError as error:
            log(f"INVALID_{error}")
            break
        if attempt < 5:
            time.sleep(min(attempt, 2))
    return [], attempts, url


def collect(handle, start, end, page_limit):
    evidence = {"handle": handle, "paths": [], "posts": [], "boundary": None,
                "unresolved_id_gaps": [], "pending_after_cutoff": [],
                "last_processed_id": None, "last_processed_timestamp": None,
                "latest_in_window_id": None, "latest_in_window_timestamp": None,
                "status": "BLOCKED"}
    for host in PREVIEW_HOSTS:
        known = {}
        before = None
        for page_number in range(1, page_limit + 1):
            page, attempts, url = fetch(handle, host, before)
            evidence["paths"].append({"url": url, "attempts": attempts})
            if not page:
                break
            for post in page:
                known[post["post_id"]] = post
            oldest = min(page, key=lambda post: post["post_id"])
            if datetime.fromisoformat(oldest["published"]) < start:
                evidence["boundary"] = {"post_id": oldest["post_id"],
                                         "published": oldest["published"]}
                break
            if before is not None and oldest["post_id"] >= before:
                evidence["paths"][-1]["error"] = "PAGINATION_NOT_ADVANCING"
                break
            before = oldest["post_id"]
        if known:
            ids = sorted(known)
            evidence["posts"] = [known[id_] for id_ in ids if
                                 start <= datetime.fromisoformat(known[id_]["published"]) < end]
            evidence["newest"] = {"post_id": ids[-1],
                                  "published": known[ids[-1]]["published"]}
            evidence["latest_confirmed_id"] = ids[-1]
            evidence["latest_confirmed_timestamp"] = known[ids[-1]]["published"]
            processed = [known[id_] for id_ in ids if
                         datetime.fromisoformat(known[id_]["published"]) < end]
            if processed:
                evidence["last_processed_id"] = processed[-1]["post_id"]
                evidence["last_processed_timestamp"] = processed[-1]["published"]
            if evidence["posts"]:
                evidence["latest_in_window_id"] = evidence["posts"][-1]["post_id"]
                evidence["latest_in_window_timestamp"] = evidence["posts"][-1]["published"]
            evidence["pending_after_cutoff"] = [
                {"post_id": id_, "published": known[id_]["published"]}
                for id_ in ids if datetime.fromisoformat(known[id_]["published"]) >= end
            ]
            evidence["unresolved_id_gaps"] = [
                [left + 1, right - 1] for left, right in zip(ids, ids[1:]) if right > left + 1
            ]
        if evidence["boundary"]:
            evidence["preferred_path"] = host
            evidence["status"] = "FALLBACK_LIVE" if host == "telegram.me" else "DIRECT_LIVE"
            break
        if known:
            evidence["status"] = "STALE_WARNING"
    evidence["no_new_item"] = bool(evidence["boundary"] and not evidence["posts"]
                                    and evidence["status"] in ("DIRECT_LIVE", "FALLBACK_LIVE"))
    return evidence


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf8", dir=path.parent,
                                     prefix=".collector-", delete=False) as file:
        json.dump(value, file, ensure_ascii=False, indent=2)
        file.write("\n")
        temporary = file.name
    os.replace(temporary, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, help="ISO window start, inclusive")
    parser.add_argument("--end", required=True, help="ISO window end, exclusive")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--page-limit", type=int, default=14)
    args = parser.parse_args()
    start, end = datetime.fromisoformat(args.start), datetime.fromisoformat(args.end)
    if not start.tzinfo or not end.tzinfo or start >= end:
        parser.error("start and end must be ordered, timezone-aware ISO timestamps")
    results = {}
    for batch_number, batch in enumerate(BATCHES, 1):
        for handle in batch:
            result = collect(handle, start, end, args.page_limit)
            results[handle] = result
            atomic_json(args.output.with_name(args.output.stem + "-checkpoint-" +
                                              result["handle"] + ".json"), result)
            print(result["handle"], result["status"], len(result["posts"]),
                  result["boundary"], flush=True)
        atomic_json(args.output.with_name(args.output.stem + f"-batch-{batch_number}-barrier.json"),
                    {"batch": batch_number, "completed_handles": list(batch),
                     "checkpointed": True, "timestamp_kst": datetime.now(
                         ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")})
    audit = {"start": start.isoformat(), "end": end.isoformat(),
             "total": len(results), "channels": [results[h] for h in ACTIVE]}
    atomic_json(args.output, audit)
    if len(results) != len(ACTIVE) or any(not x["boundary"] for x in results.values()):
        raise SystemExit("terminal channel inventory recorded; boundary incomplete")


if __name__ == "__main__":
    main()
