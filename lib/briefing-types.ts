export type NewsGroup = "일반" | "China" | "Physical AI/Automotive";

export type BriefingNewsItem = {
  rank: number;
  title: string;
  summary: string;
  companies?: string[];
  source: string;
  url?: string | null;
  category: string;
  implication?: string;
  publicationDate?: string;
  priority?: string;
};

export type BriefingSectionItem = {
  rank: number;
  title: string;
  summary: string;
  companies?: string[];
  source: string;
  url?: string | null;
  implication?: string;
  publicationDate?: string;
};

export type PublicBriefing = {
  id: string;
  date: string;
  dateLabel?: string;
  weekday: string;
  time: string;
  window: string;
  status: string;
  capacitySignal: number;
  bandwidthSignal: number;
  technologySignal: number;
  executiveSummary: string[];
  items: BriefingNewsItem[];
  techBlogs: BriefingSectionItem[];
  marketResearch: BriefingSectionItem[];
};

export type VisibleNewsItem = BriefingNewsItem & {
  newsGroup: NewsGroup;
  displayRank: number;
};

export type BriefingManifestEntry = {
  id: string;
  date: string;
  dateLabel?: string;
  weekday: string;
  time: string;
  status: string;
  publicItemCount: number;
  month: string;
  monthFile?: string;
};
