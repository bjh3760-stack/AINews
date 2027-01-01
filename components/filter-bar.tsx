"use client";

type SingleFilterBarProps = {
  className: string;
  ariaLabel: string;
  options: readonly string[];
  selected: string;
  totalCount: number;
  counts: Readonly<Record<string, number>>;
  onSelect: (option: string) => void;
  buttonType?: "button";
};

export function FilterBar({
  className,
  ariaLabel,
  options,
  selected,
  totalCount,
  counts,
  onSelect,
  buttonType,
}: SingleFilterBarProps) {
  return (
    <div className={className} aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          type={buttonType}
          key={option}
          onClick={() => onSelect(option)}
          className={selected === option ? "active" : ""}
          aria-pressed={selected === option}
        >
          {option === "전체"
            ? `전체 · ${totalCount}`
            : `${option} · ${counts[option] ?? 0}`}
        </button>
      ))}
    </div>
  );
}

type MultiRowFilterBarProps = {
  gridClassName: string;
  rowClassName: string;
  ariaLabel: string;
  currentSourcePolicy: boolean;
  rows: readonly (readonly string[])[];
  selected: string;
  totalCount: number;
  counts: Readonly<Record<string, number>>;
  onSelect: (option: string) => void;
};

export function MultiRowFilterBar({
  gridClassName,
  rowClassName,
  ariaLabel,
  currentSourcePolicy,
  rows,
  selected,
  totalCount,
  counts,
  onSelect,
}: MultiRowFilterBarProps) {
  return (
    <div className={gridClassName} aria-label={ariaLabel}>
      {rows.map((sources, rowIndex) => (
        <div
          className={rowClassName}
          role="group"
          aria-label={currentSourcePolicy ? ariaLabel : `${ariaLabel} ${rowIndex + 1}열`}
          key={`tech-blog-filter-row-${rowIndex + 1}`}
        >
          {rowIndex > 0 && (
            <button
              type="button"
              className="tech-blog-filter-spacer"
              tabIndex={-1}
              aria-hidden="true"
              disabled
            >
              {`전체 · ${totalCount}`}
            </button>
          )}
          {sources.map((source) => (
            <button
              type="button"
              key={source}
              onClick={() => onSelect(source)}
              className={selected === source ? "active" : ""}
              aria-pressed={selected === source}
            >
              {source === "전체"
                ? `전체 · ${totalCount}`
                : `${source} · ${counts[source] ?? 0}`}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
