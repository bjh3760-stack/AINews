"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getArticleTags, type TaggableArticle } from "@/lib/article-tags";
import {
  getDisplayArticleSummary,
  getDisplayArticleTitle,
  getPublicSourceName,
  isPublicArticleUrl,
} from "@/lib/source-display";
import type { BriefingSectionItem, VisibleNewsItem } from "@/lib/briefing-types";

export const ArticleTags = ({ item }: { item: TaggableArticle }) => (
  <div className="article-tags" aria-label="기사 태그">
    <strong>#Tag</strong>
    <div>
      {getArticleTags(item).map((tag) => (
        <span key={tag}>#{tag}</span>
      ))}
    </div>
  </div>
);

export const ArticlePublicationDate = ({ value }: { value?: string }) =>
  value ? <time className="block text-xs text-muted-foreground" dateTime={value}>{value}</time> : null;

export function MainNewsTable({
  briefingId,
  items,
}: {
  briefingId: string;
  items: readonly VisibleNewsItem[];
}) {
  return (
    <div className="news-table">
      <Table>
        <colgroup>
          <col className="table-source-column" />
          <col className="table-story-column" />
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead>Source</TableHead>
            <TableHead>Title / 핵심 내용</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const title = getDisplayArticleTitle(briefingId, item.title, item.source);
            const summary = getDisplayArticleSummary(briefingId, item.summary, item.source);
            const publicUrl = isPublicArticleUrl(item.url ?? undefined) ? item.url! : null;
            return (
              <TableRow key={`${briefingId}-${item.newsGroup}-${item.category}-${item.displayRank}-${item.url ?? item.title}`}>
                <TableCell className="source-cell">
                  {publicUrl ? (
                    <a href={publicUrl} target="_blank" rel="noreferrer">
                      {getPublicSourceName(item.source)}
                    </a>
                  ) : (
                    <strong>{getPublicSourceName(item.source)}</strong>
                  )}
                </TableCell>
                <TableCell className="story-cell">
                  {publicUrl ? (
                    <a
                      className="story-title-link"
                      href={publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${title} 원문 열기`}
                    >
                      {title}
                    </a>
                  ) : (
                    <strong className="story-title-text">{title}</strong>
                  )}
                  <p>{summary}</p>
                  <ArticleTags item={item} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function SectionArticleTable({
  briefingId,
  items,
  wrapperClassName,
  sourceCellClassName,
  kickerLabel,
  keyPrefix,
}: {
  briefingId: string;
  items: readonly BriefingSectionItem[];
  wrapperClassName: string;
  sourceCellClassName: string;
  kickerLabel: string;
  keyPrefix: string;
}) {
  return (
    <div className={wrapperClassName}>
      {items.length > 0 ? (
        <Table>
          <colgroup>
            <col className="table-source-column" />
            <col className="table-story-column" />
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHead>Source</TableHead>
              <TableHead>Title / 핵심 내용</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const title = getDisplayArticleTitle(briefingId, item.title, item.source);
              const summary = getDisplayArticleSummary(briefingId, item.summary, item.source);
              const href = item.url ?? undefined;
              return (
                <TableRow key={`${briefingId}-${keyPrefix}-${item.source}-${item.rank}`}>
                  <TableCell className={sourceCellClassName}>
                    <span>{kickerLabel}</span>
                    <a href={href} target="_blank" rel="noreferrer">{item.source}</a>
                    <ArticlePublicationDate value={item.publicationDate} />
                  </TableCell>
                  <TableCell className="story-cell research-story-cell">
                    <a
                      className="story-title-link"
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${title} 원문 열기`}
                    >
                      {title}
                    </a>
                    <p>{summary}</p>
                    <ArticleTags item={item} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
