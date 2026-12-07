"""Boundary and publisher timestamp checks for the public Telegram collector."""

import importlib.util
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch


path = Path(__file__).parents[1] / "scripts" / "telegram-public-collector.py"
spec = importlib.util.spec_from_file_location("telegram_public_collector", path)
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class CollectorTests(unittest.TestCase):
    def test_parses_post_timestamp_and_original_article_link(self):
        body = '''<div data-post="HANAchina/7">
          <div class="tgme_widget_message_text">A <a href="https://publisher.example/story">story</a></div>
          <time datetime="2026-09-22T23:27:06+00:00">23:27</time></div>'''
        post = collector.parse_page(body, "HANAchina")[0]
        self.assertEqual(post["post_id"], 7)
        self.assertEqual(post["published"], "2026-09-22T23:27:06+00:00")
        self.assertEqual(post["external_links"], ["https://publisher.example/story"])

    def test_rejects_clock_without_full_publisher_date(self):
        body = '<div data-post="HANAchina/7"><time>23:27</time></div>'
        with self.assertRaisesRegex(ValueError, "publisher timestamp"):
            collector.parse_page(body, "HANAchina")

    def test_pagination_crosses_pre_window_boundary(self):
        after = [{"post_id": 12, "published": "2026-09-21T04:00:00+00:00",
                  "text": "recent", "external_links": []},
                 {"post_id": 13, "published": "2026-09-21T06:00:00+00:00",
                  "text": "after cutoff", "external_links": []}]
        previous = [{"post_id": 10, "published": "2026-09-20T23:00:00+00:00",
                     "text": "old", "external_links": []}]
        pages = [(after, ["1:OK"], "https://telegram.me/s/HANAchina"),
                 (previous, ["1:OK"], "https://telegram.me/s/HANAchina?before=12")]
        with patch.object(collector, "fetch", side_effect=pages) as fetch:
            result = collector.collect("HANAchina",
                datetime.fromisoformat("2026-09-21T00:00:00+00:00"),
                datetime.fromisoformat("2026-09-21T05:00:00+00:00"), 4)
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(result["status"], "FALLBACK_LIVE")
        self.assertEqual([post["post_id"] for post in result["posts"]], [12])
        self.assertEqual(result["boundary"]["post_id"], 10)
        self.assertEqual(result["last_processed_id"], 12)
        self.assertEqual(result["pending_after_cutoff"][0]["post_id"], 13)


if __name__ == "__main__":
    unittest.main()
