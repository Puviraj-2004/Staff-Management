import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isSystemInitialized } from "@/lib/settings";
import { AdminSidebar } from "@/components/AdminSidebar";
import { AdminTopBar } from "@/components/AdminTopBar";

export default async function AdminLayout({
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

  if (user.role !== "ADMIN") {
    redirect("/app");
  }

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row text-slate-900 lg:gap-3 lg:pr-3">
      <AdminSidebar adminName={user.name} adminEmail={user.email} />
      <div className="flex-1 min-w-0 flex flex-col">
        <AdminTopBar staffCode={user.staffCode} />
        <main className="flex-1 p-4 sm:p-6 lg:px-6 lg:py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
