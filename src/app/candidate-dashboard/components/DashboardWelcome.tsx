"use client";

import { useSyncExternalStore } from "react";

function subscribeToClock(refresh: () => void) {
  const timer = window.setInterval(refresh, 60_000);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", refresh);
  };
}

function localGreeting() {
  const hour = new Date().getHours();
  if (hour < 5 || hour >= 18) return "Good evening";
  return hour < 12 ? "Good morning" : "Good afternoon";
}

export default function DashboardWelcome({ firstName }: { firstName: string }) {
  const greeting = useSyncExternalStore(subscribeToClock, localGreeting, () => "");

  return (
    <section className="pt-2">
      <p className="futura-medium mb-4 min-h-4 text-[10px] uppercase tracking-[0.24em] text-[#c8abb3]">
        {greeting}
      </p>
      <h1 className="futura-light max-w-3xl text-[48px] leading-[1.08] text-[#f6f1ed] max-sm:text-[34px]">
        {firstName.trim() ? `Welcome, ${firstName.trim()}!` : "Welcome!"}
      </h1>
    </section>
  );
}
