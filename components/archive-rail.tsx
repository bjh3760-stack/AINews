"use client";

import { Archive, CalendarDays, Clock3 } from "lucide-react";

declare const __GITHUB_PAGES__: boolean | undefined;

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
  getHref?: (id: string) => string;
};

export function ArchiveRail({ entries, selectedId, onSelect, getHref }: ArchiveRailProps) {
  const dates = Array.from(new Set(entries.map((entry) => entry.date)));
  const useNativeLinks = typeof __GITHUB_PAGES__ !== "undefined" && __GITHUB_PAGES__ && typeof getHref === "function";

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
                .map((entry) => {
                  const isSelected = entry.id === selectedId;
                  const className = isSelected ? "time-tab active" : "time-tab";
                  const content = (
                    <>
                      <span className="timeline-dot" />
                      <Clock3 size={13} />
                      <strong>{entry.time}</strong>
                      <small>{entry.publicItemCount}건</small>
                    </>
                  );

                  if (useNativeLinks) {
                    return (
                      <a
                        key={entry.id}
                        href={getHref(entry.id)}
                        className={className}
                        aria-current={isSelected ? "page" : undefined}
                      >
                        {content}
                      </a>
                    );
                  }

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={className}
                      onClick={() => onSelect(entry.id)}
                      aria-pressed={isSelected}
                    >
                      {content}
                    </button>
                  );
                })}
            </div>
          </section>
        ))}
      </nav>
    </aside>
  );
}
