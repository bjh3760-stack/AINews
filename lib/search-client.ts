export type SearchSection = "주요 뉴스" | "글로벌 시장조사" | "Tech Blog";

export const SEARCH_PAGE_SIZE = 40;

export type CompactSearchRecord = {
  id: string;
  briefingId: string;
  date: string;
  time: string;
  section: SearchSection;
  category: string;
  source: string;
  title: string;
  summary: string;
  url?: string;
  tags: string[];
  rank: number;
};

export type SearchRecord = CompactSearchRecord & {
  searchText: string;
};

export const normalizeSearchText = (value: string) =>
  value
    .normalize("NFKC")
    .toLocaleLowerCase("ko-KR")
    .replace(/[#·/_,.–—()\[\]{}:;!?'“”‘’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const withSearchText = (record: CompactSearchRecord): SearchRecord => ({
  ...record,
  searchText: normalizeSearchText([
    record.date,
    record.time,
    record.section,
    record.category,
    record.source,
    record.title,
    record.summary,
    ...record.tags,
  ].join(" ")),
});

export function hydrateSearchRecords(records: readonly CompactSearchRecord[]): SearchRecord[] {
  return records.map(withSearchText);
}

export function searchArticles(
  records: readonly SearchRecord[],
  query: string,
  section: "전체" | SearchSection,
): SearchRecord[] {
  const terms = normalizeSearchText(query).split(" ").filter(Boolean);

  return records.filter((record) => {
    if (section !== "전체" && record.section !== section) return false;
    return terms.every((term) => record.searchText.includes(term));
  });
}
