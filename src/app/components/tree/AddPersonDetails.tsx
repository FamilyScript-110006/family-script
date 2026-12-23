"use client";

import { useState } from "react";

import { BLOOD_GROUPS, GENDER_OPTIONS, splitName, type FormErrors, type PersonForm } from "@/lib/tree/person-api";

import PhotoUploader from "./PhotoUploader";

const input =
  "futura-medium w-full rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-[15px] text-soft-ivory outline-none placeholder:text-soft-ivory/35 focus:border-[#b4506f]";
const label = "mb-1 block text-[14px] text-soft-ivory/85";
const check = "flex items-center gap-3 text-[15px] text-soft-ivory/85";

type Props = {
  treeId: string;
  form: PersonForm;
  namePrompt?: React.ReactNode;
  setForm: (f: PersonForm) => void;
  errors: FormErrors;
  submitting: boolean;
  /** Shown above the buttons; null when nothing went wrong. */
  error: string | null;
  /** True when the person already exists and only the connection/profile failed. */
  partial: boolean;
  /** Explains when no connection will be made. */
  note: string | null;
  canSkip: boolean;
  onBack: () => void;
  onSkip: () => void;
  onSubmit: () => void;
};

export default function AddPersonDetails({
  treeId,
  form,
  namePrompt,
  setForm,
  errors,
  submitting,
  error,
  partial,
  note,
  canSkip,
  onBack,
  onSkip,
  onSubmit,
}: Props) {
  const [nameTouched, setNameTouched] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [tag, setTag] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);

  const set = <K extends keyof PersonForm>(k: K, v: PersonForm[K]) => setForm({ ...form, [k]: v });

  const { single } = splitName(form);
  const showLastName = !!form.fullName.trim() && single && (nameTouched || !!errors.lastName);

  const addTag = () => {
    const t = tag.trim().replace(/,$/, "").trim();
    if (t && !form.conditions.some((c) => c.toLowerCase() === t.toLowerCase())) {
      set("conditions", [...form.conditions, t.slice(0, 100)]);
    }
    setTag("");
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid grid-cols-[210px_1fr] gap-6 max-md:grid-cols-1">
        <PhotoUploader
          treeId={treeId}
          value={form.avatarUrl}
          onChange={(url) => set("avatarUrl", url)}
          onBusyChange={setPhotoBusy}
        />

        <div className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-2 min-[900px]:grid-cols-3 [&>div]:min-w-0">
          <div>
            <label htmlFor="ap-name" className={label}>
              First name *
            </label>
            <input
              id="ap-name"
              autoFocus
              value={form.fullName}
              onChange={(e) => set("fullName", e.target.value)}
              onBlur={() => setNameTouched(true)}
              placeholder="Asha"
              aria-invalid={!!errors.fullName}
              className={input}
            />
            {errors.fullName && (
              <p role="alert" className="mt-2 text-[13px] text-[#e58aa3]">
                {errors.fullName}
              </p>
            )}
          </div>

          {showLastName && (
            <div>
              <label htmlFor="ap-last" className={label}>
                Last name (optional)
              </label>
              <input
                id="ap-last"
                value={form.lastNameExtra}
                onChange={(e) => set("lastNameExtra", e.target.value)}
                placeholder="Khanna"
                aria-invalid={!!errors.lastName}
                className={input}
              />
              {errors.lastName && (
                <p role="alert" className="mt-2 text-[13px] text-[#e58aa3]">
                  {errors.lastName}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="ap-gender" className={label}>Gender (optional)</label>
            <select id="ap-gender" value={form.gender} className={input + " [color-scheme:dark]"}
              onChange={event => set("gender", event.target.value as PersonForm["gender"])}>
              {Object.entries(GENDER_OPTIONS).map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </div>

          {namePrompt && <div className="col-span-full">{namePrompt}</div>}

          <div className="contents">
            <div>
              <label htmlFor="ap-known" className={label}>
                Known as
              </label>
              <input
                id="ap-known"
                value={form.knownAs}
                onChange={(e) => set("knownAs", e.target.value)}
                placeholder="Ashu"
                className={input}
              />
            </div>
            <div>
              <label htmlFor="ap-loc" className={label}>
                Current location
              </label>
              <input
                id="ap-loc"
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                placeholder="Delhi"
                className={input}
              />
            </div>
            <div>
              <label htmlFor="ap-birth" className={label}>
                {form.yearOnly ? "Birth year" : "Birth date"}
              </label>
              {form.yearOnly ? (
                <input
                  id="ap-birth"
                  inputMode="numeric"
                  maxLength={4}
                  value={form.birthYear}
                  onChange={(e) => set("birthYear", e.target.value.replace(/\D/g, ""))}
                  placeholder="1964"
                  aria-invalid={!!errors.birth}
                  className={input}
                />
              ) : (
                <input
                  id="ap-birth"
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={form.birthDate}
                  onChange={(e) => set("birthDate", e.target.value)}
                  aria-invalid={!!errors.birth}
                  className={`${input} [color-scheme:dark]`}
                />
              )}
              {errors.birth && (
                <p role="alert" className="mt-2 text-[13px] text-[#e58aa3]">
                  {errors.birth}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="ap-pob" className={label}>
                Place of birth
              </label>
              <input
                id="ap-pob"
                value={form.birthPlace}
                onChange={(e) => set("birthPlace", e.target.value)}
                placeholder="Delhi, India"
                className={input}
              />
            </div>
          </div>

          <label className={check}>
            <input
              type="checkbox"
              checked={form.yearOnly}
              onChange={(e) => set("yearOnly", e.target.checked)}
              className="h-4 w-4 accent-[#b4506f]"
            />
            Not sure of the exact date — use year only
          </label>

          <div>
            <label htmlFor="ap-occ" className={label}>
              Occupation
            </label>
            <input
              id="ap-occ"
              value={form.occupation}
              onChange={(e) => set("occupation", e.target.value)}
              placeholder="Architect and educator"
              className={input}
            />
          </div>

          <label className={check}>
            <input
              type="checkbox"
              checked={form.passed}
              onChange={(e) => set("passed", e.target.checked)}
              className="h-4 w-4 accent-[#b4506f]"
            />
            This person has passed
          </label>

          {form.passed && (
            <div className="max-w-[240px]">
              <label htmlFor="ap-death" className={label}>
                Year of passing
              </label>
              <input
                id="ap-death"
                inputMode="numeric"
                maxLength={4}
                value={form.deathYear}
                onChange={(e) => set("deathYear", e.target.value.replace(/\D/g, ""))}
                placeholder="2008"
                aria-invalid={!!errors.death}
                className={input}
              />
              {errors.death && (
                <p role="alert" className="mt-2 text-[13px] text-[#e58aa3]">
                  {errors.death}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* health details */}
      <div className="mt-2 border-y border-white/10">
        <button
          type="button"
          aria-expanded={healthOpen}
          onClick={() => setHealthOpen((o) => !o)}
          className="flex w-full items-center justify-between py-3 text-left text-[16px]"
        >
          Health details <span aria-hidden>{healthOpen ? "\u2212" : "+"}</span>
        </button>
        {healthOpen && (
          <div className="grid grid-cols-[200px_1fr] gap-5 pb-6 max-sm:grid-cols-1">
            <div>
              <label htmlFor="ap-blood" className={label}>
                Blood group
              </label>
              <select
                id="ap-blood"
                value={form.bloodGroup}
                onChange={(e) => set("bloodGroup", e.target.value)}
                className={`${input} [color-scheme:dark]`}
              >
                <option value="">Not known</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ap-cond" className={label}>
                Hereditary conditions
              </label>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2.5">
                {form.conditions.map((c) => (
                  <span
                    key={c}
                    className="flex items-center gap-2 rounded-full bg-[#4a1230]/70 px-3 py-1.5 text-[13px]"
                  >
                    {c}
                    <button
                      type="button"
                      aria-label={`Remove ${c}`}
                      onClick={() =>
                        set(
                          "conditions",
                          form.conditions.filter((x) => x !== c),
                        )
                      }
                    >
                      &times;
                    </button>
                  </span>
                ))}
                <input
                  id="ap-cond"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault(); // Enter must not submit the form here
                      addTag();
                    } else if (e.key === "Backspace" && !tag && form.conditions.length) {
                      set("conditions", form.conditions.slice(0, -1));
                    }
                  }}
                  onBlur={addTag}
                  placeholder="Type and press Enter"
                  className="min-w-[160px] flex-1 bg-transparent px-1 py-1 text-[15px] outline-none placeholder:text-soft-ivory/35"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {note && <p className="mt-5 text-[14px] text-soft-ivory/65">{note}</p>}

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#b4506f]/50 bg-[#4a1230]/40 px-4 py-3 text-[14px]"
        >
          {error}
        </div>
      )}

      <div className="sticky -bottom-4 mt-3 flex flex-wrap items-center justify-between gap-2 bg-[#1b0b14] py-2 sm:-bottom-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={submitting || partial}
            className="rounded-full border border-white/20 px-7 py-3.5 text-[16px] disabled:opacity-40"
          >
            Back
          </button>
          {canSkip && (
            <button
              type="button"
              onClick={onSkip}
              disabled={submitting}
              className="text-[16px] underline underline-offset-4 disabled:opacity-40"
            >
              {partial ? "Keep as unplaced" : "Skip for now"}
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={submitting || photoBusy}
          className="flex items-center gap-2 rounded-full bg-[#4a1230] px-7 py-3.5 text-[16px] text-white disabled:opacity-50"
        >
          {submitting
            ? "Adding…"
            : photoBusy
              ? "Uploading photo…"
              : partial
                ? "Retry"
                : note
                  ? "Save as unplaced"
                  : "Add to the tree"}
        </button>
      </div>
    </form>
  );
}
