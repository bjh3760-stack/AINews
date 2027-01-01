"use client";

import { Archive, CalendarDays, Clock3 } from "lucide-react";

export type ArchiveRailEntry = {
  id: string;
  date: string;
  weekday: string;
  time: string;
  publicItemCount: number;
};

type ArchiveRailProps = {
  entries: readonly ArchiveRailEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
};

export function ArchiveRail({ entries, selectedId, onSelect }: ArchiveRailProps) {
  const dates = Array.from(new Set(entries.map((entry) => entry.date)));

  return (
    <aside className="archive-rail">
      <div className="archive-heading">
        <div>
          <Archive size={16} />
          <strong>BRIEFING DB</strong>
        </div>
        <span>{entries.length} snapshots</span>
      </div>

      <nav aria-label="날짜와 시간별 브리핑">
        {dates.map((date) => (
          <section className="archive-date" key={date}>
            <div className="date-row">
              <CalendarDays size={14} />
              <strong>{date}</strong>
              <span>{entries.find((item) => item.date === date)?.weekday}</span>
            </div>
            <div className="time-list">
              {entries
                .filter((entry) => entry.date === date)
                .map((entry) => (
                  <button
                    key={entry.id}
                    className={entry.id === selectedId ? "time-tab active" : "time-tab"}
                    onClick={() => onSelect(entry.id)}
                    aria-pressed={entry.id === selectedId}
                  >
                    <span className="timeline-dot" />
                    <Clock3 size={13} />
                    <strong>{entry.time}</strong>
                    <small>{entry.publicItemCount}건</small>
                  </button>
                ))}
            </div>
          </section>
        ))}
      </nav>
    </aside>
  );
}
