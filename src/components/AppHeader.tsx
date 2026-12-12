"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Clock, Loader2, LogOut, Search, type LucideIcon } from "lucide-react";
import { BrandLogo } from "./BrandLogo";

interface AppHeaderProps {
  userEmail: string;
}

function NavItemContent({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending && (
        <span
          role="progressbar"
          aria-label={`Loading ${label}`}
          className="pointer-events-none fixed top-0 left-0 right-0 z-50 h-[3px] overflow-hidden bg-[#E9D5FF]/70"
        >
          <span className="nav-progress-bar block h-full" />
        </span>
      )}
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
      <span className="hidden xs:inline sm:inline">{label}</span>
    </>
  );
}

export function AppHeader({ userEmail }: AppHeaderProps) {
  const pathname = usePathname();

  const navItems = [
    { href: "/search", label: "Search", icon: Search },
    { href: "/saved", label: "Saved", icon: Bookmark },
    { href: "/saved-searches", label: "Saved Searches", icon: Clock },
  ];

  function handleSearchHomeClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (pathname === "/search") {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent("outliers:reset-search"));
    }
  }

  return (
    <header className="sticky top-0 z-30 h-[53px] border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <BrandLogo href="/search" onClick={handleSearchHomeClick} />

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={item.href === "/search" ? handleSearchHomeClick : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition active:scale-[0.98] ${
                  active
                    ? "bg-[#F3E8FF] text-[#8A12DC]"
                    : "text-[#64748B] hover:bg-[#F7F7FB] hover:text-[#0F172A]"
                }`}
              >
                <NavItemContent icon={item.icon} label={item.label} />
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <span
            className="hidden max-w-[180px] truncate rounded-full bg-[#F7F7FB] px-3 py-1 text-xs text-[#64748B] md:inline-block"
            title={userEmail}
          >
            {userEmail}
          </span>
          <form action="/api/auth/signout" method="post">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-[#D1D5DB] hover:text-[#0F172A] cursor-pointer"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
