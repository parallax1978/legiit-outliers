import { CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { LoginForm } from "@/components/LoginForm";

interface LoginPageProps {
  searchParams: Promise<{ email?: string; next?: string; error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* Left Dark Plum Brand Panel (exact match to legiitkeywords.com/login) */}
      <div className="hero-dark flex flex-col justify-between px-6 py-8 text-white sm:px-12 sm:py-10">
        <div>
          <BrandLogo variant="dark" href="/" />
        </div>

        <div className="my-12 max-w-md lg:my-0">
          <p className="eyebrow text-[#E9D5FF]">BUILT FOR CREATORS WHO WANT REAL SIGNAL</p>
          <h1 className="mt-4 text-3xl font-bold leading-[1.12] tracking-tight text-white sm:text-4xl">
            Stop guessing what works.
            <br />
            <span className="text-gradient">Study posts that broke out.</span>
          </h1>

          <ul className="mt-7 space-y-3.5 text-sm text-white/80">
            {[
              "Search any keyword, niche, industry, or X creator username.",
              "Filter by real views, bookmarks, likes, follower count, and 20:1+ breakout ratio.",
              "Save standout posts into private collections and revisit saved searches anytime.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#E9D5FF]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-white/45">A Legiit product.</p>
      </div>

      {/* Right Light Card Panel */}
      <div className="flex min-h-[60vh] items-center justify-center bg-[#F7F7FB] px-4 py-12 sm:px-8 lg:min-h-screen">
        <LoginForm
          initialEmail={params.email ?? ""}
          nextPath={params.next ?? "/search"}
          initialError={params.error}
        />
      </div>
    </div>
  );
}
