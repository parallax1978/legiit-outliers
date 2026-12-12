"use client";

import Link, { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";

interface BrandLogoProps {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  href?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

function LogoMark({
  variant,
  size,
  loading = false,
}: {
  variant: "light" | "dark";
  size: "sm" | "md" | "lg";
  loading?: boolean;
}) {
  const iconBoxClass =
    size === "lg" ? "h-10 w-10 rounded-xl" : size === "sm" ? "h-6 w-6 rounded-md" : "h-7 w-7 rounded-lg";
  const svgSize = size === "lg" ? 22 : size === "sm" ? 13 : 16;
  const textClass =
    size === "lg"
      ? "text-2xl font-bold tracking-tight"
      : size === "sm"
        ? "text-[14px] font-bold tracking-tight"
        : "text-[15px] font-bold tracking-tight";

  return (
    <span className={`inline-flex items-center gap-2 select-none transition-opacity ${loading ? "opacity-80" : ""}`}>
      <span
        className={`brand-gradient inline-flex items-center justify-center shrink-0 ${iconBoxClass}`}
        aria-hidden="true"
      >
        {loading ? (
          <Loader2 width={svgSize} height={svgSize} className="animate-spin text-white" />
        ) : (
          <svg
            width={svgSize}
            height={svgSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 17l6-6 4 3.5L21 5" />
            <path d="M15 5h6v6" />
          </svg>
        )}
      </span>
      <span className={textClass}>
        <span className={variant === "dark" ? "text-white" : "text-[#0F172A]"}>Legiit</span>
        <span className={variant === "dark" ? "text-[#E9D5FF]" : "text-[#8A12DC]"}>Outliers</span>
      </span>
    </span>
  );
}

function BrandLogoLinkContent({
  variant,
  size,
}: {
  variant: "light" | "dark";
  size: "sm" | "md" | "lg";
}) {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending && (
        <span
          role="progressbar"
          aria-label="Loading page"
          className="pointer-events-none fixed top-0 left-0 right-0 z-50 h-[3px] overflow-hidden bg-[#E9D5FF]/70"
        >
          <span className="nav-progress-bar block h-full" />
        </span>
      )}
      <LogoMark variant={variant} size={size} loading={pending} />
    </>
  );
}

export function BrandLogo({ variant = "light", size = "md", href = "/", onClick }: BrandLogoProps) {
  if (!href) return <LogoMark variant={variant} size={size} />;
  return (
    <Link
      href={href}
      onClick={onClick}
      className="inline-flex items-center transition active:scale-[0.98] hover:opacity-90 focus:outline-none"
    >
      <BrandLogoLinkContent variant={variant} size={size} />
    </Link>
  );
}
