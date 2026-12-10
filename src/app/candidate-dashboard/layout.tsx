import { redirect } from "next/navigation";

import { auth } from "@/lib/auth/server";
import CandidateDashboardShell from "./components/CandidateDashboardShell";
import CandidateNavigationProvider from "./components/CandidateNavigationProvider";

export default async function CandidateDashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { data: session, error } = await auth.getSession();

  if (error) {
    throw new Error(
      `Could not verify the Neon Auth session (${error.status} ${error.code}).`,
    );
  }

  if (!session?.user || !session.session) {
    redirect("/sign-in");
  }

  return (
    <CandidateNavigationProvider>
      <CandidateDashboardShell
        name={session.user.name}
        image={session.user.image}
      >
        {children}
      </CandidateDashboardShell>
    </CandidateNavigationProvider>
  );
}
