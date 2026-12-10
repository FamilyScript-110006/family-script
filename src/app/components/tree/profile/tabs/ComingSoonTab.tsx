export default function ComingSoonTab({ title, blurb }: { title: string; blurb: string }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center">
      <span className="futura-medium rounded-full border border-white/15 px-3 py-1 text-[11px] uppercase tracking-[0.22em] text-soft-ivory/70">
        Coming soon
      </span>
      <h3 className="futura-light mt-5 text-[24px]">{title}</h3>
      <p className="futura-light mt-2 max-w-[32ch] text-[14px] leading-relaxed text-soft-ivory/60">{blurb}</p>
    </div>
  );
}
