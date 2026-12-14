import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";

const eras = [
  { year: "1900", position: "4%" },
  { year: "1927", position: "25%" },
  { year: "1953", position: "48%" },
  { year: "1980", position: "71%" },
  { year: "2000", position: "91%" },
];

export default function FamilyTimeline() {
  return (
    <section className="mt-5 overflow-hidden rounded-[8px] border border-[#dfd2d7]/20 bg-[#42101f]/55 px-5 py-4">
      <div className="flex items-center justify-between">
        <h2 className="futura-medium text-[10px] uppercase tracking-[0.22em] text-[#c7abb4]">
          Your family through time
        </h2>
        <Link
          href="/timeline"
          aria-label="Open family timeline"
          className="inline-flex size-8 items-center justify-center text-[#f5edef]/80 transition-colors hover:text-white"
        >
          <FiArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      <div className="relative mt-7 h-[62px]">
        <div className="absolute left-0 right-0 top-[22px] h-px bg-[#dfd2d7]/20" />
        {eras.map((era) => (
          <div
            key={era.year}
            className="absolute -translate-x-1/2"
            style={{ left: era.position }}
          >
            <span className="absolute left-1/2 top-[17px] size-1.5 -translate-x-1/2 rounded-full border border-[#f5edef]/50 bg-[#42101f]" />
            <span className="futura-light absolute left-1/2 top-[38px] -translate-x-1/2 text-[9px] text-[#c7abb4]">
              {era.year}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
