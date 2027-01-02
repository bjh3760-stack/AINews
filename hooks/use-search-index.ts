"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadTieredSearchIndex } from "@/lib/public-data-client";
import type { SearchRecord } from "@/lib/search-client";
import type { SearchManifestV2, SearchShardDescriptor } from "@/lib/search-codec";

export type SearchIndexStatus = "loading" | "partial" | "ready" | "error";

export function useSearchIndex(initialRecords: SearchRecord[]) {
  const [records, setRecords] = useState<SearchRecord[]>(initialRecords);
  const [indexStatus, setIndexStatus] = useState<SearchIndexStatus>("loading");
  const [indexError, setIndexError] = useState<string | null>(null);
  const [coldProgress, setColdProgress] = useState({ loaded: 0, total: 0 });

  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const manifestRef = useRef<SearchManifestV2 | null>(null);
  const groupsRef = useRef<Map<string, SearchRecord[]>>(new Map());
  const failedShardsRef = useRef<SearchShardDescriptor[]>([]);

  const runSearchLoad = useCallback((mode: "initial" | "retry") => {
    const seq = ++requestSeqRef.current;
    const isStale = () => !mountedRef.current || requestSeqRef.current !== seq;

    const retryOnly = mode === "retry" && failedShardsRef.current.length > 0 && manifestRef.current
      ? [...failedShardsRef.current]
      : undefined;

    setIndexError(null);
    setIndexStatus(retryOnly ? "partial" : "loading");

    loadTieredSearchIndex({
      forceManifest: mode === "retry" && !retryOnly,
      existingManifest: retryOnly ? manifestRef.current : null,
      existingGroups: retryOnly ? groupsRef.current : undefined,
      retryOnlyShards: retryOnly,
      isStale,
      onUpdate: (progress) => {
        if (isStale()) return;
        manifestRef.current = progress.manifest;
        setRecords(progress.records);
        setColdProgress({ loaded: progress.loadedColdShards, total: progress.totalColdShards });
        if (progress.phase === "complete") {
          failedShardsRef.current = [];
          setIndexStatus("ready");
          setIndexError(null);
        } else if (progress.phase === "partial-error") {
          failedShardsRef.current = progress.failedShards;
          setIndexStatus("error");
          if (progress.failedShards.length > 0) {
            setIndexError(
              `과거 아카이브 일부(${progress.failedShards.length}개 월)를 불러오지 못했습니다. 현재 ${progress.records.length}건만 검색할 수 있습니다.`,
            );
          } else {
            setIndexError(
              `전체 검색 색인 무결성 검증에 실패했습니다(${progress.records.length}/${progress.manifest.totalCount}건). 다시 시도해 주세요.`,
            );
          }
        } else {
          setIndexStatus("partial");
        }
      },
    })
      .then((res) => {
        if (isStale()) return;
        manifestRef.current = res.manifest;
        groupsRef.current = res.groups;
        failedShardsRef.current = res.failedShards;
        setRecords(res.records);
        if (res.failedShards.length === 0 && !res.integrityError) {
          setIndexStatus("ready");
          setIndexError(null);
        } else {
          setIndexStatus("error");
          if (res.integrityError) {
            setIndexError(
              `전체 검색 색인 무결성 검증에 실패했습니다(${res.records.length}/${res.manifest.totalCount}건). 다시 시도해 주세요.`,
            );
          }
        }
      })
      .catch(() => {
        if (isStale()) return;
        failedShardsRef.current = [];
        setIndexStatus("error");
        setIndexError("전체 검색 색인을 불러오지 못했습니다. 현재 최신 40건만 검색할 수 있습니다.");
      });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    runSearchLoad("initial");
    return () => {
      mountedRef.current = false;
    };
  }, [runSearchLoad]);

  const retryIndex = useCallback(() => {
    runSearchLoad("retry");
  }, [runSearchLoad]);

  return {
    records,
    indexStatus,
    indexError,
    coldProgress,
    retryIndex,
  };
}
