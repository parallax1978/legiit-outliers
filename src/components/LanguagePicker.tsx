"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  formatLanguagesSummary,
  normalizeLanguages,
} from "@/lib/language";

interface LanguagePickerProps {
  value: string[];
  onChange: (nextLanguages: string[]) => void;
  variant?: "panel" | "toolbar";
  align?: "left" | "right";
  showDefaultSuffix?: boolean;
  id?: string;
}

export function LanguagePicker({
  value,
  onChange,
  variant = "panel",
  align = "left",
  showDefaultSuffix = false,
  id,
}: LanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = normalizeLanguages(value);
  const selectedSet = new Set(selected);
  const isAny = selected.length === 0;
  const isEnglishOnly = selected.length === 1 && selected[0] === "en";

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function toggleLanguage(code: string) {
    if (selectedSet.has(code)) {
      onChange(selected.filter((c) => c !== code));
    } else {
      // Preserve canonical SUPPORTED_LANGUAGES ordering
      const nextSet = new Set([...selected, code]);
      const ordered = SUPPORTED_LANGUAGES.map((l) => l.code).filter((c) => nextSet.has(c));
      onChange(ordered);
    }
  }

  const label = formatLanguagesSummary(selected, showDefaultSuffix);

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        data-testid={variant === "toolbar" ? "toolbar-language-picker" : "panel-language-picker"}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={
          variant === "toolbar"
            ? `inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition cursor-pointer ${
                open
                  ? "border-[#8A12DC] bg-[#F3E8FF]/60 text-[#6E0DB1] ring-2 ring-[#E9D5FF]"
                  : "border-[#E5E7EB] bg-white text-[#0F172A] hover:border-[#D1D5DB]"
              }`
            : `mt-1.5 flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-white px-2.5 text-xs font-medium text-[#0F172A] transition cursor-pointer ${
                open
                  ? "border-[#8A12DC] ring-2 ring-[#E9D5FF]"
                  : "border-[#E5E7EB] hover:border-[#D1D5DB]"
              }`
        }
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <Globe className="h-3.5 w-3.5 shrink-0 text-[#8A12DC]" />
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose languages"
          className={`absolute top-full z-40 mt-2 w-72 rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-pop ${
            align === "right" ? "left-0 sm:left-auto sm:right-0" : "left-0"
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Post Languages
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChange(["en"])}
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  isEnglishOnly
                    ? "bg-[#F3E8FF] text-[#8A12DC]"
                    : "text-[#64748B] hover:bg-[#F7F7FB] hover:text-[#0F172A]"
                }`}
              >
                English only
              </button>
              <button
                type="button"
                onClick={() => onChange([])}
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  isAny
                    ? "bg-[#F3E8FF] text-[#8A12DC]"
                    : "text-[#64748B] hover:bg-[#F7F7FB] hover:text-[#0F172A]"
                }`}
              >
                Any
              </button>
            </div>
          </div>

          <div className="mt-2.5 grid max-h-64 grid-cols-2 gap-1 overflow-y-auto pr-0.5">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const checked = selectedSet.has(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={checked}
                  onClick={() => toggleLanguage(lang.code)}
                  className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs transition cursor-pointer ${
                    checked
                      ? "bg-[#F3E8FF]/70 font-semibold text-[#6E0DB1]"
                      : "font-medium text-[#0F172A] hover:bg-[#F7F7FB]"
                  }`}
                >
                  <span className="truncate">{lang.label}</span>
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                      checked
                        ? "border-[#8A12DC] bg-[#8A12DC] text-white"
                        : "border-[#D1D5DB] bg-white"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-2.5">
            <span className="text-[11px] text-[#64748B]">
              {isAny
                ? "Showing all languages"
                : `${selected.length} ${selected.length === 1 ? "language" : "languages"} selected`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full bg-[#8A12DC] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#6E0DB1] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
