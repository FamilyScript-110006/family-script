import { Stage, VerifyEmailCode } from "@/app/components/auth";

export default async function VerifyEmailPendingPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; callbackURL?: string; sent?: string }>;
}) {
  const { email, sent, callbackURL } = await searchParams;

  return (
    <Stage>
      <VerifyEmailCode callbackURL={callbackURL} email={email} sent={sent === "1"} />
    </Stage>
  );
}
