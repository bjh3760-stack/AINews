"use client";

import { Archive } from "lucide-react";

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

const SPRITE_STYLE = {
  position: "absolute",
  width: 0,
  height: 0,
  overflow: "hidden",
} as const;

function ArchiveIconSprite() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={SPRITE_STYLE} focusable="false">
      <defs>
        <symbol id="archive-icon-calendar" viewBox="0 0 24 24">
          <path d="M8 2v3" />
          <path d="M16 2v3" />
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18" />
          <path d="M8 13h.01" />
          <path d="M12 13h.01" />
          <path d="M16 13h.01" />
          <path d="M8 17h.01" />
          <path d="M12 17h.01" />
          <path d="M16 17h.01" />
        </symbol>
        <symbol id="archive-icon-clock" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6h4" />
        </symbol>
      </defs>
    </svg>
  );
}

function CalendarSpriteIcon() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="lucide lucide-calendar-days"
      aria-hidden="true"
    >
      <use href="#archive-icon-calendar" />
    </svg>
  );
}

function ClockSpriteIcon() {
  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="lucide lucide-clock3 lucide-clock-3"
      aria-hidden="true"
    >
      <use href="#archive-icon-clock" />
    </svg>
  );
}

export function ArchiveRail({ entries, selectedId, onSelect, getHref }: ArchiveRailProps) {
  const dates = Array.from(new Set(entries.map((entry) => entry.date)));
  const useNativeLinks = typeof __GITHUB_PAGES__ !== "undefined" && __GITHUB_PAGES__ && typeof getHref === "function";

  return (
    <aside className="archive-rail">
      <ArchiveIconSprite />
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
              <CalendarSpriteIcon />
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
                      <ClockSpriteIcon />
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
