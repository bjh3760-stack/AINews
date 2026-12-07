import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

declare const __GITHUB_PAGES__: boolean;

type SiteLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children: ReactNode;
};

function withGitHubPagesBasePath(href: string) {
  const target = new URL(href, "https://pages.invalid");
  const pathname = target.pathname === "/"
    ? "/"
    : `${target.pathname.replace(/\/+$/, "")}/`;
  return `/AINews${pathname}${target.search}${target.hash}`;
}

export function SiteLink({ href, ...props }: SiteLinkProps) {
  if (__GITHUB_PAGES__) {
    return <a href={withGitHubPagesBasePath(href)} {...props} />;
  }

  return <Link href={href} {...props} />;
}
