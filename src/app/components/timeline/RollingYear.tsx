import { yearOf } from "@/lib/tree/profile-utils";
import s from "./Editorial.module.css";

export default function RollingYear({ date }: { date?: string }) {
  const year = yearOf(date);
  return (
    <div className={s.pin} aria-hidden="true">
      <div className={s.year}>
        {year
          ?.padStart(4, "0")
          .split("")
          .map((digit, i) => (
            <span className={s.window} key={i}>
              <span
                className={s.reel}
                style={{ transform: `translateY(-${digit}em)` }}
              >
                {Array.from({ length: 10 }, (_, n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          ))}
      </div>
    </div>
  );
}
