"use client";

type LoadStatusBannerProps = {
  variant: "loading" | "error";
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  dataStatus?: string;
};

export function LoadStatusBanner({
  variant,
  message,
  retryLabel = "다시 시도",
  onRetry,
  dataStatus,
}: LoadStatusBannerProps) {
  const isError = variant === "error";

  return (
    <div
      className={isError ? "briefing-load-status error" : "briefing-load-status loading"}
      role={isError ? "alert" : "status"}
      aria-live={isError ? undefined : "polite"}
      data-search-index-status={dataStatus}
    >
      <span>{message}</span>
      {isError && onRetry && (
        <button
          type="button"
          className="status-retry-btn"
          onClick={onRetry}
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}
