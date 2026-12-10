import { redirect } from "next/navigation";

import CandidateNavigationProvider from "@/app/candidate-dashboard/components/CandidateNavigationProvider";
import CandidateTreeShell from "../candidate-dashboard/components/CandidateTreeShell";
import { getSession } from "@/lib/auth/session";

export default async function TreeLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  return (
    <CandidateNavigationProvider>
      <CandidateTreeShell
        name={session.user.name}
        image={session.user.image}
      >
        {children}
      </CandidateTreeShell>
    </CandidateNavigationProvider>
  );
}
