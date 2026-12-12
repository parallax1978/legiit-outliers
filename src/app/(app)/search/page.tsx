import { Suspense } from "react";
import { SearchWorkspace } from "@/components/SearchWorkspace";

export const dynamic = "force-dynamic";

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[70vh] max-w-3xl items-center justify-center px-4 text-sm text-[#64748B]">
          Loading search...
        </div>
      }
    >
      <SearchWorkspace />
    </Suspense>
  );
}
