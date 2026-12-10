import { redirect } from "next/navigation";

import { auth } from "@/lib/auth/server";
import DashboardFeatureCards from "./components/DashboardFeatureCards";
import DashboardWelcome from "./components/DashboardWelcome";
import FamilyTimeline from "./components/FamilyTimeline";

export const dynamic = "force-dynamic";

export default async function CandidateDashboardPage() {
  const { data: session, error } = await auth.getSession();

  if (error) {
    throw new Error(
      `Could not verify the Neon Auth session (${error.status} ${error.code}).`,
    );
  }

  if (!session?.user || !session.session) {
    redirect("/sign-in");
  }

  const firstName = session.user.name.trim().split(/\s+/)[0] || "there";

  return (
    <main className="relative min-h-[calc(100vh-64px)] overflow-hidden bg-[radial-gradient(ellipse_at_68%_22%,#3e1125_0%,#2a0a18_52%,#1c0810_100%)] px-5 pb-8 pt-6 max-sm:px-3 max-sm:pt-5">
      <div className="mx-auto max-w-[1500px]">
        <DashboardWelcome firstName={firstName} />
        <div className="mt-8">
          <DashboardFeatureCards />
        </div>
        <FamilyTimeline />
      </div>
    </main>
  );
}
