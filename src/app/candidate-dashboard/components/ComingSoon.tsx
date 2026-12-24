import Image from "next/image";

export default function ComingSoon({ title, children }: { title: string; children: string }) {
  return (
    <main className="flex min-h-[calc(100dvh-64px)] flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,#481329,transparent_75%)] px-5 py-12 text-center">
      <Image
        src="/favicon/web-app-manifest-192x192.png"
        alt="Family Script"
        width={80}
        height={80}
        className="rounded-full border border-white/30 bg-[#f7f4ed]"
      />
      <p className="mt-8 text-xs uppercase tracking-[0.24em] text-[#e6b5c5]">Coming soon</p>
      <h1 className="mt-3 font-serif text-4xl sm:text-6xl">{title}</h1>
      <p className="mt-5 max-w-md text-base leading-relaxed text-white/75 sm:text-lg">{children}</p>
    </main>
  );
}
