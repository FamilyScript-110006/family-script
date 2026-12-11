"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiBookOpen,
  FiClock,
  FiGitBranch,
  FiHome,
  FiSend,
} from "react-icons/fi";
import { useCandidateNavigation } from "./CandidateNavigationProvider";

const navigation = [
  { label: "Home", href: "/candidate-dashboard", icon: FiHome },
  { label: "Tree", href: "/tree", icon: FiGitBranch },
  { label: "Timeline", href: "/candidate-dashboard", icon: FiClock },
  { label: "Script", href: "/candidate-dashboard", icon: FiBookOpen },
  { label: "Publish", href: "/candidate-dashboard", icon: FiSend },
];

export default function CandidateSidebar() {
  const pathname = usePathname();
  const { collapsed, setCollapsed } = useCandidateNavigation();

  return (
    <aside
      onMouseEnter={() => setCollapsed(false)}
      onMouseLeave={() => setCollapsed(true)}
      className={`fixed inset-y-0 left-0 z-[1000] flex flex-col bg-[#4a1023] text-white transition-[width] duration-300 max-sm:w-[72px] ${
        collapsed ? "w-[72px]" : "w-[248px] max-lg:w-[72px]"
      }`}
    >
      <Link
        href="/candidate-dashboard"
        aria-label="Candidate dashboard home"
        className={`flex h-[88px] items-center justify-start max-sm:h-20 ${
          collapsed ? "pl-6 pr-2" : "px-6"
        } max-lg:pl-6 max-lg:pr-2`}
      >
        <span
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/80 bg-[#f7f4ed] transition-[width,height] duration-300 ${
            collapsed ? "size-9" : "size-[44px] max-lg:size-9"
          }`}
        >
          <Image
            src="/favicon/web-app-manifest-192x192.png"
            alt="Family Script"
            width={44}
            height={44}
            className="size-full shrink-0 object-cover"
          />
        </span>
      </Link>

      <nav
        className={`mt-1 flex flex-col gap-1 pl-2.5 max-lg:pr-0 ${
          collapsed ? "pr-0" : "pr-2.5"
        }`}
        aria-label="Candidate dashboard"
      >
        {navigation.map(({ label, href, icon: Icon }) => {
          const active =
            (label === "Home" && pathname === "/candidate-dashboard") ||
            (label === "Tree" && pathname.startsWith("/tree"));

          return (
            <Link
              key={label}
              href={href}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`flex h-[52px] items-center justify-start gap-4 rounded-lg text-[13px] uppercase tracking-[0.22em] transition-colors max-lg:pr-0 max-sm:h-12 ${
                collapsed ? "pl-3 pr-0" : "px-3"
              } ${
                active
                  ? "bg-[#6d2940] text-white"
                  : "text-white/85 hover:bg-white/8 hover:text-white"
              }`}
            >
              <Icon aria-hidden="true" className="size-[22px] shrink-0 stroke-[1.7]" />
              <span className={`futura-medium ${collapsed ? "hidden" : "max-lg:hidden"}`}>
                {label}
              </span>
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        className="futura-medium mx-5 mb-6 mt-auto h-10 rounded-lg bg-[#6d2940] px-3 text-xs text-white/95 transition-colors hover:bg-[#7b3048] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-lg:mx-2 max-lg:px-1 max-sm:mb-4"
      >
        <span className={collapsed ? "hidden" : "max-lg:hidden"}>Manage cookies or opt out</span>
        <span className={collapsed ? "inline" : "hidden max-lg:inline"}>Cookies</span>
      </button>
    </aside>
  );
}
