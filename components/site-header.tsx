import { Database, Search } from "lucide-react";
import { SiteLink } from "@/components/site-link";

export function SiteHeader({ active }: { active: "briefings" | "search" }) {
  return (
    <header className="app-header">
      <SiteLink className="brand" href="/" aria-label="AI Tech Daily Brief 홈">
        <div className="brand-symbol">A<span>/</span>S</div>
        <div>
          <strong>AI TECH DAILY BRIEF</strong>
          <span>Storage Intelligence Desk</span>
        </div>
      </SiteLink>

      <nav className="site-nav" aria-label="사이트 주요 메뉴">
        <SiteLink className={active === "briefings" ? "active" : ""} href="/">
          <Database size={16} />
          <span>브리핑 DB</span>
        </SiteLink>
        <SiteLink className={active === "search" ? "active" : ""} href="/search">
          <Search size={16} />
          <span>통합검색</span>
        </SiteLink>
      </nav>
    </header>
  );
}
