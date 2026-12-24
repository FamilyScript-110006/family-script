"use client";

import CandidateSidebar from "./CandidateSidebar";
import styles from "./MobileNavigation.module.css";
import CandidateTopNavbar from "./CandidateTopNavbar";
import { useCandidateNavigation } from "./CandidateNavigationProvider";

export default function CandidateTreeShell({
  children,
  name,
  image,
}: Readonly<{
  children: React.ReactNode;
  name: string;
  image?: string | null;
}>) {
  const { collapsed } = useCandidateNavigation();

  return (
    <div className="h-dvh overflow-hidden bg-[#10070d] text-white">
      <CandidateSidebar />
      <CandidateTopNavbar name={name} image={image} />
      <main
        className={`${styles.canvas} relative mt-[64px] h-[calc(100vh-64px)] overflow-hidden transition-[margin-left] duration-300 max-sm:ml-[72px] ${
          collapsed ? "ml-[72px]" : "ml-[248px] max-lg:ml-[72px]"
        }`}
      >
        {children}
      </main>
    </div>
  );
}
