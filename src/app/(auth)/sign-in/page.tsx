import { SignInForm, Stage } from "@/app/components/auth";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; callbackURL?: string | string[] }>;
}) {
  const { reason, callbackURL: requestedCallbackURL } = await searchParams;
  const callbackURL =
    typeof requestedCallbackURL === "string" &&
    /^\/invitations\/tree\/[0-9a-f-]{36}$/i.test(requestedCallbackURL)
      ? requestedCallbackURL
      : "/candidate-dashboard";

  return (
    <Stage>
      <SignInForm reason={reason} callbackURL={callbackURL} />
    </Stage>
  );
}
