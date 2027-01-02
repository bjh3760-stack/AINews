"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BriefingManifestEntry, PublicBriefing } from "@/lib/briefing-types";
import {
  getCachedBriefing,
  getPublicBasePath,
  loadBriefingById,
} from "@/lib/public-data-client";

declare const __GITHUB_PAGES__: boolean | undefined;

type UseBriefingLoaderOptions = {
  latestBriefing: PublicBriefing;
  manifest: readonly BriefingManifestEntry[];
  selectedId: string;
  setSelectedId: (id: string) => void;
  onResetFilters: () => void;
};

export function useBriefingLoader({
  latestBriefing,
  manifest,
  selectedId,
  setSelectedId,
  onResetFilters,
}: UseBriefingLoaderOptions) {
  const [selected, setSelected] = useState<PublicBriefing>(latestBriefing);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadTargetBriefing = useCallback(async (id: string, scrollHash?: string) => {
    const seq = ++requestSeqRef.current;
    setSelectedId(id);
    onResetFilters();
    setLoadError(null);

    const cached = getCachedBriefing(id);
    if (cached) {
      setSelected(cached);
      setLoadingId(null);
      if (scrollHash === "#news" && typeof document !== "undefined") {
        document.getElementById("news")?.scrollIntoView();
      }
      return;
    }

    setLoadingId(id);
    try {
      const loaded = await loadBriefingById(id, manifest);
      if (requestSeqRef.current !== seq) return;
      if (loaded) {
        setSelected(loaded);
        if (scrollHash === "#news" && typeof document !== "undefined") {
          window.requestAnimationFrame(() => {
            document.getElementById("news")?.scrollIntoView();
          });
        }
      } else {
        setLoadError("선택한 브리핑 데이터를 찾지 못했습니다.");
      }
    } catch {
      if (requestSeqRef.current !== seq) return;
      setLoadError("과거 브리핑 데이터를 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (requestSeqRef.current === seq) {
        setLoadingId(null);
      }
    }
  }, [manifest, onResetFilters, setSelectedId]);

  useEffect(() => {
    const syncFromUrl = () => {
      const path = window.location.pathname.replace(/\/+$/, "");
      const isHomePath = path === "" || path === "/AINews";
      if (!isHomePath) return;
      const params = new URLSearchParams(window.location.search);
      const requestedId = params.get("briefing");
      if (requestedId && manifest.some((entry) => entry.id === requestedId)) {
        void loadTargetBriefing(requestedId, window.location.hash);
      } else {
        void loadTargetBriefing(latestBriefing.id, window.location.hash);
      }
    };

    const initialRequested = new URLSearchParams(window.location.search).get("briefing");
    if (
      (initialRequested && initialRequested !== latestBriefing.id && manifest.some((entry) => entry.id === initialRequested))
      || window.location.hash === "#news"
    ) {
      syncFromUrl();
    }

    const isGitHubPages = typeof __GITHUB_PAGES__ !== "undefined" && __GITHUB_PAGES__;
    if (isGitHubPages) {
      return undefined;
    }

    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [latestBriefing.id, loadTargetBriefing, manifest]);

  const getBriefingHref = useCallback((id: string) => {
    const basePath = getPublicBasePath();
    return id === latestBriefing.id
      ? `${basePath}/`
      : `${basePath}/?briefing=${encodeURIComponent(id)}`;
  }, [latestBriefing.id]);

  const selectBriefing = useCallback((id: string) => {
    const nextUrl = getBriefingHref(id);
    const isGitHubPages = typeof __GITHUB_PAGES__ !== "undefined" && __GITHUB_PAGES__;
    if (typeof window !== "undefined") {
      if (isGitHubPages) {
        window.location.assign(nextUrl);
        return;
      }
      window.history.pushState({ briefingId: id }, "", nextUrl);
    }
    void loadTargetBriefing(id);
  }, [getBriefingHref, loadTargetBriefing]);

  const retrySelectedBriefing = useCallback(() => {
    void loadTargetBriefing(
      selectedId,
      typeof window !== "undefined" ? window.location.hash : undefined,
    );
  }, [loadTargetBriefing, selectedId]);

  return {
    selected,
    loadingId,
    loadError,
    getBriefingHref,
    selectBriefing,
    retrySelectedBriefing,
  };
}
