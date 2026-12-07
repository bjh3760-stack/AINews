#!/usr/bin/env python3
"""Atomically merge a completed active-source run into the existing state."""
import argparse
import json
import os
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ACTIVE = ["kwusa", "chinadagudong", "merITz_tech", "china_kis", "GlobalTechMoon",
          "KISemicon", "joonsungkim", "HANAchina", "autoteamkorea"]
BATCHES = [ACTIVE[:4], ACTIVE[4:7], ACTIVE[7:]]

def atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent,
                                     prefix=".checkpoint-", delete=False) as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        temporary = stream.name
    os.replace(temporary, path)

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--run-id", required=True)
parser.add_argument("--collector", type=Path, required=True)
parser.add_argument("--baseline", required=True)
parser.add_argument("--selected-counts", default="{}",
                    help="JSON object mapping handles to selected/published counts")
parser.add_argument("--audit-supplement", type=Path,
                    help="JSON object merged into the run checkpoint after source reconciliation")
args = parser.parse_args()
run_id = args.run_id
collector_path = args.collector if args.collector.is_absolute() else ROOT / args.collector
selected_counts = json.loads(args.selected_counts)
run = json.loads(collector_path.read_text())
by_handle = {row["handle"]: row for row in run["channels"]}
assert len(by_handle) == len(ACTIVE) and set(by_handle) == set(ACTIVE)
assert all(row.get("status") in {
               "DIRECT_LIVE", "POST_LIVE", "FALLBACK_LIVE",
               "CORROBORATED_LIVE", "STALE_WARNING", "BLOCKED",
           }
           and row.get("paths")
           and sum(len(path.get("attempts", [])) for path in row["paths"]) >= 1
           and (row.get("status") == "BLOCKED"
                or (row.get("boundary") and row.get("newest")))
           for row in by_handle.values())

state_path = ROOT / ".briefing-internal/telegram-state.json"
state = json.loads(state_path.read_text())
state_channels = {entry["handle"]: entry for entry in state.get("channels", [])}
for handle in ACTIVE:
    row = by_handle[handle]
    last_processed_id = row.get("last_processed_id")
    last_processed_time = row.get("last_processed_timestamp")
    first_path = row["paths"][0]
    record = state_channels.setdefault(handle, {})
    common = {
        "handle": handle,
        "unresolved_id_gaps": row.get("unresolved_id_gaps", []),
        "last_external_anchor_source": None,
        "last_external_anchor_timestamp": None,
        "last_terminal_state": row["status"],
        "last_run_id": run_id,
        "last_run_attempts": sum(len(path["attempts"]) for path in row["paths"]),
        "last_run_retry_count": sum(max(0, len(path["attempts"]) - 1) for path in row["paths"]),
        "last_run_external_calls": 0,
        "last_run_checkpoint_persisted": True,
        "last_run_no_new_item": row["no_new_item"],
        "last_run_selected_published_count": selected_counts.get(handle, 0),
    }
    if row["status"] == "BLOCKED":
        # A blocked current-run attempt is a valid terminal state, but it must
        # not erase the most recent publisher-verified tip or dated boundary.
        common.update({
            "direct_failure_streak": int(record.get("direct_failure_streak", 0)) + 1,
            "preferred_path_success_streak": 0,
        })
    else:
        latest = row["newest"]
        boundary = row["boundary"]
        common.update({
            "last_verified_post_id": last_processed_id,
            "last_verified_timestamp": last_processed_time,
            "latest_confirmed_id": latest["post_id"],
            "latest_confirmed_timestamp": latest["published"],
            "latest_in_window_id": row.get("latest_in_window_id"),
            "latest_in_window_timestamp": row.get("latest_in_window_timestamp"),
            "pre_window_boundary_id": boundary["post_id"],
            "pre_window_boundary_timestamp": boundary["published"],
            "last_successful_endpoint_type": "telegram-owned-raw-html",
            "last_successful_endpoint_url": first_path["url"],
            "preferred_path": first_path["url"],
            "preferred_path_success_streak": int(record.get("preferred_path_success_streak", 0)) + 1,
            "direct_failure_streak": 0,
            "posting_velocity_estimate": None,
        })
    record.update(common)
totals = {key: sum(1 for row in by_handle.values() if row["status"] == key)
          for key in ["DIRECT_LIVE", "POST_LIVE", "FALLBACK_LIVE", "CORROBORATED_LIVE", "STALE_WARNING", "BLOCKED"]}
totals["TOTAL"] = sum(totals.values())
assert totals["TOTAL"] == 9
state_revision = f"v44.5-{run_id}"
audit_relpath = f".briefing-internal/{run_id}-checkpoint.json"
state.update({"updated_for": run_id, "active_channel_count": 9,
              "last_v44_checkpoint": {"run_id": run_id, "status": "TELEGRAM_COVERAGE_ASSERT",
              "audit_path": audit_relpath,
              "terminal_totals": totals, "state_revision": state_revision,
              "retry_count": sum(sum(max(0, len(p["attempts"])-1) for p in r["paths"])
                                  for r in by_handle.values()),
              "next_action": "continue source groups and reconcile candidates"}})
state["channels"] = [state_channels[handle] for handle in ACTIVE]
atomic(state_path, state)

audit = {"run_id": run_id, "window": {"start_kst": run["start"], "end_kst": run["end"],
        "baseline": args.baseline}, "source_order": ["telegram", "china_sites_toms_hardware", "tech_blog", "global_research"],
        "telegram": {"collector": "scripts/telegram-public-collector.py", "attempted": 9,
        "checkpoint_persisted": 9, "channels": [by_handle[h] for h in ACTIVE],
        "terminal_totals": totals, "total_external_discovery_calls": 0,
        "excluded_handles_accessed": 0}}
audit["selection"] = {"telegram_valid_news": sum(len(r["posts"]) for r in by_handle.values()),
                      "telegram_selected": sum(selected_counts.values())}
audit["telegram_coverage_assert"] = True
audit["content_ready"] = False
if args.audit_supplement:
    supplement_path = (args.audit_supplement if args.audit_supplement.is_absolute()
                       else ROOT / args.audit_supplement)
    supplement = json.loads(supplement_path.read_text())
    audit.update(supplement)
    if audit.get("content_ready"):
        state["last_v44_checkpoint"].update({
            "status": "CONTENT_READY",
            "next_action": "build, publish, and live-verify the reconciled payload",
        })
        atomic(state_path, state)
atomic(ROOT / audit_relpath, audit)
for index, batch in enumerate(BATCHES, 1):
    atomic(ROOT / f".briefing-internal/{run_id}-batch-{index}-barrier.json",
           {"run_id": run_id, "batch": index, "completed_handles": batch,
            "terminal_totals": totals, "state_revision": state_revision,
            "checkpoint_persisted": True})
print("TOTAL=9", totals)
