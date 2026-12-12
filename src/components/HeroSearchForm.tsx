"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight } from "lucide-react";

interface HeroSearchFormProps {
  isSignedIn: boolean;
}

export function HeroSearchForm({ isSignedIn }: HeroSearchFormProps) {
  const router = useRouter();
  const [value, setValue] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (isSignedIn) {
      router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
      return;
    }
    if (trimmed && trimmed.includes("@") && trimmed.includes(".")) {
      router.push(`/login?email=${encodeURIComponent(trimmed)}`);
    } else if (trimmed) {
      router.push(`/login?next=${encodeURIComponent(`/search?q=${encodeURIComponent(trimmed)}`)}`);
    } else {
      router.push("/login");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={isSignedIn ? "Try SEO, fitness, AI, or @creator..." : "Enter a topic (SEO, fitness) or email"}
        aria-label={isSignedIn ? "Search topic or creator" : "Topic or email"}
        className="h-12 w-full rounded-full border border-white/15 bg-white/10 px-5 text-sm text-white placeholder:text-white/50 backdrop-blur transition focus:border-[#A855F7] focus:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8A12DC]/40 sm:max-w-[260px]"
      />
      <button
        type="submit"
        className="shadow-glow inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#8A12DC] px-7 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] cursor-pointer"
      >
        {isSignedIn ? "Search Outliers" : "Start Searching Free"}
        <ChevronRight className="h-4 w-4" />
      </button>
    </form>
  );
}
