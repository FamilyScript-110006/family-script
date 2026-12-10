"use client";

import { createContext, useContext, useState } from "react";

const CandidateNavigationContext = createContext<{
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}>({
  collapsed: false,
  setCollapsed: () => undefined,
});

export function useCandidateNavigation() {
  return useContext(CandidateNavigationContext);
}

export default function CandidateNavigationProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [collapsed, setCollapsed] = useState(true);


  return (
    <CandidateNavigationContext.Provider
      value={{ collapsed, setCollapsed }}
    >
      {children}
    </CandidateNavigationContext.Provider>
  );
}
