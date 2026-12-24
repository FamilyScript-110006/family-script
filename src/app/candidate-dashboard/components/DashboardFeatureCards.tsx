import Link from "next/link";
import { FiArrowUpRight, FiFeather } from "react-icons/fi";
import { LuSprout } from "react-icons/lu";
import s from "./DashboardArt.module.css";

function TreePreview() {
  return (
    <svg viewBox="0 0 320 204" className={s.tree}>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path d="M128 185 Q160 182 160 141 Q160 182 192 185 M143 188 Q160 184 160 155 Q160 184 177 188 M160 154V31" />
        {[1, -1].map((side) => (
          <g
            key={side}
            transform={side === 1 ? undefined : "translate(320 0) scale(-1 1)"}
          >
            <path d="M160 164 C158 116 101 144 94 88 M160 154 Q166 102 126 66 M130 128 Q89 125 61 143" />
            <g className={s.twigs}>
              <path d="M101 108 Q71 107 46 80 M80 104 Q57 110 35 103 M95 96 Q96 67 72 53 M129 136 Q112 144 108 158 M146 101 Q120 94 113 83 M136 80 Q144 57 137 36" />
              {[
                [45, 80, -56],
                [34, 103, -99],
                [72, 53, -30],
                [108, 158, -145],
                [112, 83, -25],
                [137, 36, 12],
                [65, 99, -54],
                [86, 73, -8],
                [99, 128, -80],
                [131, 64, -34],
              ].map(([x, y, r], i) => (
                <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
                  <path
                    className={s.leaf}
                    fill={i % 3 === 0 ? "#edb6ac" : "#efce94"}
                    stroke="none"
                    d="M0 0 Q-12 -11 0 -23 Q11 -9 0 0"
                  />
                </g>
              ))}
            </g>
          </g>
        ))}
      </g>
      {[
        [160, 145],
        [95, 91],
        [225, 91],
        [61, 143],
        [259, 143],
        [126, 66],
        [194, 66],
        [160, 33],
        [160, 96],
      ].map(([cx, cy], i) => (
        <g key={i} transform={`translate(${cx} ${cy})`}>
          <g className={s.bud}>
            <circle r={i ? 9 : 14} stroke="currentColor" fill="#502333" />
            <circle r={i ? 5 : 9} fill={i ? "#f7debe" : "#edb95f"} />
          </g>
        </g>
      ))}
    </svg>
  );
}

function ScriptPreview() {
  return (
    <div className={s.journal}>
      <div className={s.paper}>
        <span>Once upon</span>
        <i />
      </div>
      <div className={s.flip}>
        <div className={s.cover}>
          <FiFeather size={30} />
          <em>My stories</em>
        </div>
        <div className={s.inside}>
          <span>Chapter I</span>
          <i />
        </div>
      </div>
    </div>
  );
}

function PublishPreview() {
  return (
    <div className={s.editions}>
      {[0, 1, 2].map((i) => (
        <div className={s.volume} key={i}>
          <LuSprout size={30} />
          <em>Our Family</em>
          <small>A MEMOIR</small>
        </div>
      ))}
      <b>✦</b>
      <b>✧</b>
      <b>✦</b>
    </div>
  );
}

const cards = [
  {
    title: "Tree",
    href: "/tree",
    art: <TreePreview />,
    description: "Explore your family connections.",
  },
  {
    title: "Script",
    href: "/candidate-dashboard/script",
    art: <ScriptPreview />,
    description: "Write your life stories.",
  },
  {
    title: "Publish",
    href: "/candidate-dashboard/publish",
    art: <PublishPreview />,
    description: "Turn your memoir into a book.",
  },
];

export default function DashboardFeatureCards() {
  return (
    <section
      className="grid grid-cols-3 gap-4 max-md:grid-cols-1"
      aria-label="Family work areas"
    >
      {cards.map((card) => (
        <Link key={card.title} href={card.href} className={s.card}>
          <div className={s.heading}>
            <h2>{card.title}</h2>
            <FiArrowUpRight aria-hidden="true" />
          </div>
          <div className={s.stage} aria-hidden="true">
            {card.art}
          </div>
          <div className={s.caption}>
            {card.description}
            {card.title !== "Tree" && <span>Coming soon</span>}
          </div>
        </Link>
      ))}
    </section>
  );
}
