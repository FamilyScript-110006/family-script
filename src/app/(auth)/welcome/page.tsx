import Link from "next/link";

import { JoinOptionCard, Stage } from "@/app/components/auth";

export default function WelcomePage() {
  return (
    <Stage>
      <p className="futura-light absolute left-1/2 top-[386px] w-[403px] -translate-x-1/2 -translate-y-1/2 text-center text-[20px] text-antique-gold">
        Select how you&rsquo;d like to join and get started.
      </p>

      <div className="absolute bottom-[103px] left-1/2 -translate-x-1/2">
        <JoinOptionCard
          type="family"
          title="GO TO FAMILY"
          description="Bring your family closer"
        />
      </div>

      <Link
        href="/sign-up"
        className="futura-light pointer-events-auto absolute bottom-[22px] left-1/2 flex h-[44px] min-w-[244px] -translate-x-1/2 items-center justify-center rounded-full bg-soft-ivory px-[30px] text-[18px] whitespace-nowrap !text-dark-burgundy transition-transform duration-200 ease-out hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-antique-gold"
      >
        Create a new account
      </Link>
    </Stage>
  );
}
