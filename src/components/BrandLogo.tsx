import Link from "next/link";

interface BrandLogoProps {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  href?: string;
}

export function BrandLogo({ variant = "light", size = "md", href = "/" }: BrandLogoProps) {
  const iconBoxClass =
    size === "lg" ? "h-10 w-10 rounded-xl" : size === "sm" ? "h-6 w-6 rounded-md" : "h-7 w-7 rounded-lg";
  const svgSize = size === "lg" ? 22 : size === "sm" ? 13 : 16;
  const textClass =
    size === "lg"
      ? "text-2xl font-bold tracking-tight"
      : size === "sm"
        ? "text-[14px] font-bold tracking-tight"
        : "text-[15px] font-bold tracking-tight";

  const content = (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        className={`brand-gradient inline-flex items-center justify-center shrink-0 ${iconBoxClass}`}
        aria-hidden="true"
      >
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
      </span>
      <span className={textClass}>
        <span className={variant === "dark" ? "text-white" : "text-[#0F172A]"}>Legiit</span>
        <span className={variant === "dark" ? "text-[#E9D5FF]" : "text-[#8A12DC]"}>Outliers</span>
      </span>
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex items-center focus:outline-none">
      {content}
    </Link>
  );
}
