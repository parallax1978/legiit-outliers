"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Clock, LogOut, Search } from "lucide-react";
import { BrandLogo } from "./BrandLogo";

interface AppHeaderProps {
  userEmail: string;
}

export function AppHeader({ userEmail }: AppHeaderProps) {
  const pathname = usePathname();

  const navItems = [
    { href: "/search", label: "Search", icon: Search },
    { href: "/saved", label: "Saved", icon: Bookmark },
    { href: "/saved-searches", label: "Saved Searches", icon: Clock },
  ];

  return (
    <header className="sticky top-0 z-30 h-[53px] border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <BrandLogo href="/search" />

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[#F3E8FF] text-[#8A12DC]"
                    : "text-[#64748B] hover:bg-[#F7F7FB] hover:text-[#0F172A]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">{item.label}</span>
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
