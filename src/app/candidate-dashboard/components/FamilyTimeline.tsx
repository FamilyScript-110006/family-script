import Link from "next/link";
import { FiArrowUpRight } from "react-icons/fi";
import s from "./DashboardArt.module.css";

export default function FamilyTimeline() {
  return (
    <Link
      href="/timeline"
      className={s.timeline}
      aria-label="Open family timeline"
    >
      <div className={s.heading}>
        <h2>Timeline</h2>
        <FiArrowUpRight aria-hidden="true" />
      </div>
      <div className={s.track} aria-hidden="true">
        {[1900, 1925, 1950, 1975, 2000, 2025].map((year, i) => (
          <div className={s.year} key={year}>
            <div className={s.ticks}>
              {Array.from({ length: 11 }, (_, j) => (
                <i
                  key={j}
                  style={{
                    height: [7, 13, 18, 10, 16, 23, 14][(i * 3 + j) % 7],
                  }}
                />
              ))}
            </div>
            <span>{year}</span>
          </div>
        ))}
      </div>
    </Link>
  );
}
