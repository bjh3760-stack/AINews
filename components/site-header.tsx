import Link from "next/link";
import { Database, Search } from "lucide-react";

export function SiteHeader({ active }: { active: "briefings" | "search" }) {
  return (
    <header className="app-header">
      <Link className="brand" href="/" aria-label="AI Tech Daily Brief 홈">
        <div className="brand-symbol">A<span>/</span>S</div>
        <div>
          <strong>AI TECH DAILY BRIEF</strong>
          <span>Storage Intelligence Desk</span>
        </div>
      </Link>

      <nav className="site-nav" aria-label="사이트 주요 메뉴">
        <Link className={active === "briefings" ? "active" : ""} href="/">
          <Database size={16} />
          <span>브리핑 DB</span>
        </Link>
        <Link className={active === "search" ? "active" : ""} href="/search">
          <Search size={16} />
          <span>통합검색</span>
        </Link>
      </nav>
    </header>
  );
}
