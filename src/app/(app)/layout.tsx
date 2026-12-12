import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { createClient } from "@/lib/supabase/server";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F7F7FB] text-[#0F172A]">
      <AppHeader userEmail={user.email ?? ""} />
      <main>{children}</main>
    </div>
  );
}
