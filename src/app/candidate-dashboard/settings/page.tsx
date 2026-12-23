import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import SettingsForm from "./SettingsForm";

export const dynamic = "force-dynamic";

export default async function CandidateSettingsPage() {
  const session = await getSession();
  if (!session?.user || !session.session) {
    redirect("/sign-in");
  }

  const { user } = session;
  const profile = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      username: true,
      bio: true,
      locale: true,
      timezone: true,
      avatarUrl: true,
    },
  });
  if (!profile) {
    throw new Error("Could not load the account profile.");
  }

  return (
    <main className="min-h-[calc(100dvh-64px)] bg-[#10070d] px-3 py-4 text-soft-ivory sm:px-6 xl:px-8 xl:py-6">
      <div className="mx-auto max-w-[1600px]">
        <p className="futura-medium text-[12px] uppercase tracking-[0.22em] text-[#d995ad]">
          Account
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="futura-light text-3xl sm:text-4xl">User settings</h1>
            <p className="mt-2 text-[14px] text-soft-ivory/55">
              Manage your profile and account preferences.
            </p>
          </div>
          <Link
            href="/candidate-dashboard"
            className="futura-medium rounded-full border border-white/20 px-5 py-2.5 text-[13px] transition-colors hover:bg-white/10"
          >
            Back to dashboard
          </Link>
        </div>
        <div className="mt-4">
          <SettingsForm
            name={user.name}
            email={user.email}
            authImage={user.image ?? null}
            avatarUrl={profile.avatarUrl ?? user.image ?? null}
            username={profile.username}
            bio={profile.bio}
            locale={profile.locale}
            timezone={profile.timezone}
          />
        </div>
      </div>
    </main>
  );
}
