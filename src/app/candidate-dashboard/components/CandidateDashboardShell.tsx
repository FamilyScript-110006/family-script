"use client";

import CandidateSidebar from "./CandidateSidebar";
import styles from "./MobileNavigation.module.css";
import CandidateTopNavbar from "./CandidateTopNavbar";
import { useCandidateNavigation } from "./CandidateNavigationProvider";

export default function CandidateDashboardShell({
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
    <div className="min-h-screen bg-[#210912] text-[#f6f1ed]">
      <CandidateSidebar />
      <CandidateTopNavbar name={name} image={image} />
      <div
        className={`${styles.dashboard} min-h-screen pt-[64px] transition-[padding-left] duration-300 max-sm:pl-[72px] ${
          collapsed ? "pl-[72px]" : "pl-[248px] max-lg:pl-[72px]"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
