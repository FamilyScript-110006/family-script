import { SignInForm, Stage } from "@/app/components/auth";
import { authReturnPath } from "@/lib/auth/return-path";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; callbackURL?: string | string[] }>;
}) {
  const { reason, callbackURL: requestedCallbackURL } = await searchParams;
  const callbackURL = authReturnPath(requestedCallbackURL);

  return (
    <Stage>
      <SignInForm reason={reason} callbackURL={callbackURL} />
    </Stage>
  );
}
