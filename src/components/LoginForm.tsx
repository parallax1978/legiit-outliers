"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  initialEmail?: string;
  nextPath?: string;
  initialError?: string;
}

export function LoginForm({ initialEmail = "", nextPath = "/search", initialError }: LoginFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    initialError === "link_expired"
      ? "That sign-in link expired or was already used. Enter your email to get a fresh one."
      : null,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
        callbackUrl.searchParams.set("next", nextPath);
      }

      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: cleaned,
        options: {
          emailRedirectTo: callbackUrl.toString(),
          shouldCreateUser: true,
        },
      });

      if (otpError) {
        setError(otpError.message);
      } else {
        setSentTo(cleaned);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send sign-in link.");
    } finally {
      setLoading(false);
    }
  }

  if (sentTo) {
    return (
      <div className="w-full max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-7 shadow-pop">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-bold tracking-tight text-[#0F172A]">Check your inbox</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
          We emailed a one-click sign-in link to{" "}
          <span className="font-semibold text-[#0F172A]">{sentTo}</span>. Click it to go straight
          into Legiit Outliers.
        </p>

        <div className="mt-5 rounded-lg border border-[#E5E7EB] bg-[#F7F7FB] p-3 text-xs text-[#64748B]">
          Didn&apos;t see it? Check your spam folder or request a fresh link below.
        </div>

        <button
          type="button"
          onClick={() => {
            setSentTo(null);
            setError(null);
          }}
          className="mt-5 w-full rounded-full border border-[#E5E7EB] bg-white py-2.5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F7F7FB] cursor-pointer"
        >
          Use a different email or resend
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-7 shadow-pop">
      <h2 className="text-2xl font-bold tracking-tight text-[#0F172A]">Sign in</h2>
      <p className="mt-1.5 text-sm text-[#64748B]">
        No password needed. New here? Enter your email and we&apos;ll create your free account
        automatically.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="email" className="block text-xs font-semibold text-[#0F172A]">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="shadow-glow inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#8A12DC] px-5 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending link...
            </>
          ) : (
            <>
              <Mail className="h-4 w-4" />
              Email Me a Sign-In Link
            </>
          )}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-[#94A3B8]">
        Free forever for outlier discovery. You&apos;ll land directly on the search page.
      </p>
    </div>
  );
}
