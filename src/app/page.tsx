import { redirect } from "next/navigation";
import { isSystemInitialized } from "@/lib/settings";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initStatus = await isSystemInitialized();
  if (!initStatus.dbConfigured || !initStatus.hasAdmin) {
    redirect("/setup");
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role === "ADMIN") {
    redirect("/admin");
  }

  redirect("/app");
}
