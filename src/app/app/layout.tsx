import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isSystemInitialized } from "@/lib/settings";
import { StaffBottomNav } from "@/components/StaffBottomNav";
import { StaffTopBar } from "@/components/StaffTopBar";
import { NeonPreWarmer } from "@/components/NeonPreWarmer";

export default async function StaffPwaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const init = await isSystemInitialized();
  if (!init.dbConfigured || !init.hasAdmin) {
    redirect("/setup");
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-dvh pb-28 text-slate-900">
      <NeonPreWarmer />
      <StaffTopBar
        name={user.name}
        staffCode={user.staffCode}
        designation={user.designation}
        isAdmin={user.role === "ADMIN"}
      />
      <main className="max-w-lg mx-auto px-3.5 py-4">{children}</main>
      <StaffBottomNav />
    </div>
  );
}
