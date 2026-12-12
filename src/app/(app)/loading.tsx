import { Loader2 } from "lucide-react";

export default function AppLoading() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-53px)] max-w-3xl flex-col items-center justify-center gap-3 px-4 text-sm text-[#64748B]">
      <Loader2 className="h-6 w-6 animate-spin text-[#8A12DC]" />
      <span>Loading...</span>
    </div>
  );
}
