"use client";

import InvitationUsername from "../tree/InvitationUsername";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

/* ------------------------------------------------------------------ */
/* API helper                                                          */
/* ------------------------------------------------------------------ */

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(json?.message ?? "Something went wrong. Please try again.", res.status);
  return (json?.data ?? json) as T;
}

/* ------------------------------------------------------------------ */
/* Options                                                             */
/* ------------------------------------------------------------------ */

// How the new person relates to the user. PARENT edges are stored
// source = parent, target = child.
const RELATIONS = [
  { value: "MOTHER", label: "Mother", gender: "FEMALE" },
  { value: "FATHER", label: "Father", gender: "MALE" },
  { value: "SPOUSE", label: "Spouse", gender: undefined },
  { value: "PARTNER", label: "Partner", gender: undefined },
  { value: "SIBLING", label: "Sibling", gender: undefined },
  { value: "DAUGHTER", label: "Daughter", gender: "FEMALE" },
  { value: "SON", label: "Son", gender: "MALE" },
  { value: "CHILD", label: "Child", gender: undefined },
] as const;

const ROLES = [
  { value: "EDITOR", label: "Memory Keeper" },
  { value: "CONTRIBUTOR", label: "Contributor" },
  { value: "VIEWER", label: "Viewer" },
] as const;

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const INK = "text-[#4a0626]";
const label = "futura-medium mb-1.5 sm:mb-2 block text-[15px] tracking-wide text-[#8a6577]";
const input =
  "futura-medium w-full min-w-0 rounded-xl border border-[#e6dcdc] bg-white px-4 py-3 text-base sm:px-5 sm:py-[22px] sm:text-[17px] tracking-wide text-[#4a0626] outline-none transition focus:border-[#4a0626]/60 focus:ring-2 focus:ring-[#4a0626]/10";
const primary =
  "futura-medium inline-flex max-sm:w-full justify-center items-center gap-3 rounded-full bg-[#4a0626] px-5 py-3 sm:px-7 sm:py-4 text-[16px] text-white transition hover:bg-[#5d0b31] disabled:opacity-60";
const secondary =
  "futura-medium rounded-full border border-[#e6dcdc] bg-white px-5 py-3 sm:px-7 sm:py-4 text-[16px] text-[#4a0626] transition hover:border-[#4a0626]/40";

const Arrow = () => (
  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <path d="M5 12h14m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

type Props = {
  defaultName: string;
  existingTreeId: string | null;
  existingMeNodeId: string | null;
};

export default function OnboardingFlow({ defaultName, existingTreeId, existingMeNodeId }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // step 1
  const [name, setName] = useState(defaultName);
  const [year, setYear] = useState("");
  const [city, setCity] = useState("");
  // step 2
  const [relName, setRelName] = useState("");
  const [relation, setRelation] = useState<(typeof RELATIONS)[number]["value"]>("MOTHER");
  // step 3
  const [contact, setContact] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]["value"]>("EDITOR");

  const [treeId, setTreeId] = useState<string | null>(existingTreeId);
  const [meNodeId, setMeNodeId] = useState<string | null>(existingMeNodeId);

  /* ---- step 1 ---- */
  function submitStep1(e: FormEvent) {
    e.preventDefault();
    const { first, last } = splitName(name);
    const y = Number(year);
    if (!first || !last) return setError("Please enter your first and last name.");
    if (!/^\d{4}$/.test(year) || y < 1850 || y > new Date().getFullYear())
      return setError("Enter your birth year as four digits, e.g. 1992.");
    setError("");
    setStep(2);
  }

  /* ---- step 2: creates the tree, you, and the first relative ---- */
  async function submitStep2(e: FormEvent) {
    e.preventDefault();
    const me = splitName(name);
    const rel = splitName(relName);
    if (!rel.first) return setError("Enter their name.");
    setError("");
    setBusy(true);

    try {
      // 1. tree (names must be unique because the slug comes from the name)
      let tid = treeId;
      if (!tid) {
        const base = `${me.first}'s Family`;
        for (let i = 0; i < 3 && !tid; i++) {
          const treeName = i === 0 ? base : `${base} ${Math.random().toString(36).slice(2, 6)}`;
          try {
            tid = (await api<{ id: string }>("/api/trees", "POST", { name: treeName })).id;
          } catch (err) {
            const retry = err instanceof ApiError && (err.status === 409 || /exist/i.test(err.message));
            if (!retry || i === 2) throw err;
          }
        }
        setTreeId(tid!);
      }

      // 2. you
      let myId = meNodeId;
      if (!myId) {
        const payload = {
          firstName: me.first,
          lastName: me.last,
          displayName: name.trim(),
          birthDate: `${year}-01-01`,
          isLiving: true,
        };
        // isSelf: the server links this person to the signed-in account
        myId = (await api<{ id: string }>(`/api/trees/${tid}/nodes`, "POST", { ...payload, isSelf: true })).id;
        setMeNodeId(myId);
        if (city.trim()) {
          api(`/api/trees/${tid}/nodes/${myId}/family-profile`, "PATCH", { currentLocation: city.trim() }).catch(() => {});
        }
      }

      // 3. the relative
      const opt = RELATIONS.find((r) => r.value === relation)!;
      const relNode = await api<{ id: string }>(`/api/trees/${tid}/nodes`, "POST", {
        firstName: rel.first,
        lastName: rel.last || me.last, // single name -> inherit the family name
        displayName: relName.trim(),
        ...(opt.gender ? { gender: opt.gender } : {}),
      });

      // 4. the edge
      const edge =
        relation === "MOTHER" || relation === "FATHER"
          ? { sourceNodeId: relNode.id, targetNodeId: myId, type: "PARENT" }
          : relation === "SON" || relation === "DAUGHTER" || relation === "CHILD"
            ? { sourceNodeId: myId, targetNodeId: relNode.id, type: "PARENT" }
            : { sourceNodeId: myId, targetNodeId: relNode.id, type: relation };
      await api(`/api/trees/${tid}/relationships`, "POST", edge);

      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  /* ---- step 3 ---- */
  async function finish(e: FormEvent) {
    e.preventDefault();
    const value = contact.trim();
    if (value) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
        return setError("Enter a valid email address (phone invites aren\u2019t available yet).");
      setBusy(true);
      setError("");
      try {
        await api(`/api/trees/${treeId}/invitations`, "POST", { email: value, role });
      } catch (err) {
        setBusy(false);
        return setError(err instanceof Error ? err.message : "Could not send the invitation.");
      }
    }
    router.replace("/tree");
    router.refresh();
  }

  /* ---- copy per step ---- */
  const copy = {
    1: { eyebrow: "Your place in the story", title: "Whose story is this?", sub: "Begin with yourself. You can change every detail later." },
    2: { eyebrow: "The first connection", title: "Plant the first branch.", sub: "Families take shape one relationship at a time." },
    3: { eyebrow: "Share the remembering", title: "Who should help?", sub: "Invite someone who always remembers the missing detail." },
  }[step];

  return (
    <div className="fixed inset-0 z-[2000] flex flex-col overflow-hidden bg-[#fefdf8] text-[#4a0626] lg:flex-row">
      {/* left panel */}
      <aside className="relative hidden overflow-y-auto gap-8 w-[38%] min-w-[340px] flex-col justify-between bg-dark-burgundy px-[72px] py-[72px] lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/favicon/logo.png" alt="Family Script" className="size-[56px] object-contain" />
        <div>
          <p className="futura-medium mb-6 text-[13px] tracking-[0.3em] text-white/50">FAMILY SCRIPT</p>
          <h2 className="futura-medium max-w-[480px] text-[44px] leading-[1.2] text-white">
            Every tree begins with someone willing to remember.
          </h2>
        </div>
        <p className="futura-light text-[16px] text-white/50">Step {step} of 3</p>
      </aside>

      <header className="flex shrink-0 items-center gap-3 border-b border-[#e6dcdc] bg-[#4a0626] px-5 py-3 pr-16 text-white lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/favicon/logo.png" alt="Family Script" className="size-10 object-contain" />
        <span className="futura-medium text-sm">Step {step} of 3</span>
        <div className="flex max-w-32 flex-1 gap-1.5" aria-hidden>
          {[1, 2, 3].map(n => (
            <span key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-[#f5d294]" : "bg-white/25"}`} />
          ))}
        </div>
      </header>

      {/* right panel */}
      <section key={step} aria-labelledby="step-title" className="flex min-h-0 min-w-0 flex-1 flex-col items-center overflow-y-auto overscroll-contain px-5 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8 sm:py-12 lg:px-6">
        <div className="w-full max-w-[580px] shrink-0 sm:my-auto lg:max-w-[815px]">
          <div className="mb-24 hidden gap-2.5 lg:flex" aria-hidden>
            {[1, 2, 3].map((n) => (
              <span key={n} className={`h-[3px] w-[47px] ${n <= step ? "bg-[#4a0626]" : "bg-[#e6dcdc]"}`} />
            ))}
          </div>

          <p className="futura-medium mb-3 text-xs uppercase tracking-[0.18em] sm:mb-6 sm:text-[14px] sm:tracking-[0.25em] text-[#8a6577]">{copy.eyebrow}</p>
          <h1 id="step-title" className={`futura-light mb-3 text-[clamp(1.875rem,8.6vw,2.75rem)] leading-[1.1] sm:mb-5 sm:text-[56px] sm:leading-none tracking-[-0.03em] ${INK}`}>{copy.title}</h1>
          <p className="futura-medium mb-6 text-base sm:mb-14 sm:text-[17px] text-[#8a6577]">{copy.sub}</p>

          {step === 1 && (
            <form onSubmit={submitStep1} noValidate className="space-y-4 sm:space-y-5">
              <div>
                <label className={label} htmlFor="name">Your name</label>
                <input id="name" className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </div>
              <div className="grid gap-4 sm:gap-5 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="year">Birth year</label>
                  <input id="year" className={input} inputMode="numeric" maxLength={4} placeholder="1992" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} />
                </div>
                <div>
                  <label className={label} htmlFor="city">Current city</label>
                  <input id="city" className={input} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                </div>
              </div>
              <Feedback error={error} />
              <button type="submit" className={`${primary} mt-3`}>Continue <Arrow /></button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={submitStep2} noValidate className="space-y-4 sm:space-y-5">
              <div>
                <label className={label} htmlFor="relName">Their name</label>
                <input id="relName" className={input} value={relName} onChange={(e) => setRelName(e.target.value)} />
              </div>
              <div>
                <label className={label} htmlFor="relation">They are my</label>
                <select id="relation" className={`${input}`} value={relation} onChange={(e) => setRelation(e.target.value as typeof relation)}>
                  {RELATIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
              <Feedback error={error} />
              <div className="mt-3 flex gap-3 max-sm:[&>button[type=submit]]:flex-1">
                <button type="button" className={secondary} onClick={() => { setError(""); setStep(1); }} disabled={busy}>Back</button>
                <button type="submit" className={primary} disabled={busy}>{busy ? "Planting…" : <>Continue <Arrow /></>}</button>
              </div>
            </form>
          )}

          {step === 3 && (
            <>
              <InvitationUsername light>
                <form onSubmit={finish} noValidate className="space-y-4 sm:space-y-5">
                  <div>
                    <label className={label} htmlFor="contact">Email</label>
                    <input id="contact" type="email" className={input} value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="off" />
                  </div>
                  <div>
                    <label className={label} htmlFor="role">Invitation role</label>
                    <select id="role" className={`${input}`} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                      {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                  <Feedback error={error} />
                  <div className="mt-3 flex gap-3">
                    <button type="submit" className={primary} disabled={busy}>{busy ? "Opening…" : <>Open my tree <Arrow /></>}</button>
                  </div>
                </form>
              </InvitationUsername>
              <div className="mt-4 flex items-center gap-4 max-sm:justify-between">
              <button type="button" className={secondary} onClick={() => { setError(""); setStep(2); }} disabled={busy}>Back</button>
              <button
                type="button"
                onClick={() => { router.replace("/tree"); router.refresh(); }}
                disabled={busy}
                className={`futura-medium min-h-11 cursor-pointer underline underline-offset-4 text-[16px] motion-safe:transition-transform motion-safe:duration-150 motion-safe:enabled:hover:scale-105 motion-safe:enabled:active:scale-95 disabled:cursor-wait disabled:opacity-50 ${INK}`}
              >
                Skip for now
              </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function Feedback({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="futura-medium wrap-anywhere text-[14px] text-[#a1213f]">{error}</p>
  ) : null;
}
