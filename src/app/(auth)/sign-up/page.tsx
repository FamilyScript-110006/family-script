import { SignUpForm, Stage } from "@/app/components/auth";
import { authReturnPath } from "@/lib/auth/return-path";

export default async function SignUpPage({searchParams}: {searchParams:Promise<{callbackURL?:string}>}) {
  return (
    <Stage>
      <SignUpForm callbackURL={authReturnPath((await searchParams).callbackURL)} />
    </Stage>
  );
}
