import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";

function TreePreview() {
  const nodes = [
    ["10%", "18%"], ["31%", "12%"], ["64%", "17%"], ["82%", "26%"],
    ["17%", "42%"], ["43%", "38%"], ["66%", "45%"], ["88%", "55%"],
    ["23%", "68%"], ["51%", "72%"], ["78%", "76%"], ["38%", "88%"],
  ];

  return (
    <div className="relative h-[170px] overflow-hidden" aria-hidden="true">
      <div className="absolute inset-x-[10%] bottom-3 top-2 opacity-40">
        {["12%", "34%", "56%", "78%"].map((left) => (
          <span key={left} className="absolute top-0 h-full w-px bg-[#c9aab5]/30" style={{ left }} />
        ))}
        {["22%", "48%", "74%"].map((top) => (
          <span key={top} className="absolute left-0 h-px w-full bg-[#c9aab5]/20" style={{ top }} />
        ))}
      </div>
      {nodes.map(([left, top], index) => (
        <span
          key={`${left}-${top}`}
          className={`absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${index % 4 === 0 ? "size-3.5 bg-[#e7dde0]" : "bg-[#bba7af]"}`}
          style={{ left, top }}
        />
      ))}
    </div>
  );
}

function ScriptPreview() {
  return (
    <div className="flex h-[170px] flex-col items-center justify-end pb-3" aria-hidden="true">
      <div className="flex h-[118px] items-end gap-2">
        {[38, 58, 82, 62, 48, 92, 72, 54, 78, 44, 66, 34].map((height, index) => (
          <span
            key={index}
            className="w-[3px] rounded-t-full bg-[#eadfe3]"
            style={{ height: `${height}px`, opacity: 0.55 + (index % 3) * 0.14 }}
          />
        ))}
      </div>
      <span className="futura-medium mt-3 rounded-full bg-[#fbfaf7] px-3 py-1.5 text-[9px] text-[#521126]">
        1 teaser waiting
      </span>
    </div>
  );
}

function PublishPreview() {
  return (
    <div className="flex h-[170px] items-center justify-center" aria-hidden="true">
      <div className="flex w-[82%] -space-x-1.5">
        <div className="flex h-[124px] w-[56%] flex-col justify-end rounded-[4px] bg-[#f8f4ee] p-3 text-[#5a2639] shadow-lg">
          <span className="futura-light text-[9px]">Kitchen of</span>
          <span className="futura-medium mt-1 text-[16px]">Four Cities</span>
          <span className="mt-2 text-[7px] uppercase tracking-[0.16em]">A family book by Asha Mehra</span>
        </div>
        <div className="mt-5 h-[124px] w-[56%] rounded-[4px] bg-[#efebe5] p-3 shadow-lg">
          <p className="text-[8px] leading-4 text-[#6a4c55]">Recipes travel farther than people imagine.</p>
          <div className="mt-3 h-12 w-full bg-[#7b1738]" />
        </div>
      </div>
    </div>
  );
}

const cards = [
  { title: "Tree", href: "/tree", preview: <TreePreview />, footer: "46 people · 5 generations" },
  { title: "Script", href: "#", preview: <ScriptPreview />, footer: "12 stories · 4 in progress" },
  { title: "Publish", href: "#", preview: <PublishPreview />, footer: "1 book in draft · 3 published" },
];

export default function DashboardFeatureCards() {
  return (
    <section className="grid grid-cols-3 gap-4 max-md:grid-cols-1" aria-label="Family work areas">
      {cards.map((card) => (
        <Link
          key={card.title}
          href={card.href}
          className="group min-h-[390px] overflow-hidden rounded-[8px] border border-[#dfd2d7]/20 bg-[#42101f]/70 transition-transform duration-300 hover:-translate-y-1"
        >
          <div className="flex h-14 items-center justify-between px-5">
            <h2 className="futura-medium text-[15px] text-[#f5edef]">{card.title}</h2>
            <FiArrowRight aria-hidden="true" className="size-4 text-[#f5edef]/70 transition-transform group-hover:translate-x-1" />
          </div>
          {card.preview}
          <div className="h-12 border-t border-[#f0e7ea]/8 px-5 pt-3 text-[10px] text-[#c7abb4]">
            {card.footer}
          </div>
        </Link>
      ))}
    </section>
  );
}
