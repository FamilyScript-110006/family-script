"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FiCamera, FiTrash2 } from "react-icons/fi";

import { authClient } from "@/lib/auth/client";
import { AVATAR_ACCEPT } from "@/lib/storage/image-validation";
import { usernamePattern } from "@/lib/username";

const usernameHints = {
  empty: "Use 3–30 letters, numbers, dots, underscores or hyphens.",
  current: "This is your current username.",
  invalid: "Use 3–30 letters, numbers, dots, underscores or hyphens.",
  checking: "Checking availability…",
  available: "Username available.",
  taken: "Username already taken. Try another.",
  failed: "Couldn’t check availability. We’ll check when you save.",
};

const FALLBACK_PROFILE_IMAGE = "https://picsum.photos/seed/family-script-profile/96/96";

type Props = {
  name: string;
  email: string;
  authImage: string | null;
  avatarUrl: string | null;
  username: string | null;
  bio: string | null;
  locale: string | null;
  timezone: string | null;
};

export default function SettingsForm({
  name: initialName,
  email,
  authImage,
  avatarUrl: initialAvatarUrl,
  username: initialUsername,
  bio: initialBio,
  locale: initialLocale,
  timezone: initialTimezone,
}: Props) {
  const router = useRouter();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const authProfileRef = useRef({ name: initialName, image: authImage });
  const [name, setName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [username, setUsername] = useState(initialUsername ?? "");
  const [savedUsername, setSavedUsername] = useState(initialUsername?.toLowerCase() ?? "");
  const [check, setCheck] = useState<{
    username: string;
    status: "available" | "taken" | "failed";
  } | null>(null);
  const candidate = username.trim().toLowerCase();
  const status = !candidate
    ? "empty"
    : candidate === savedUsername
      ? "current"
      : !usernamePattern.test(candidate)
        ? "invalid"
        : check?.username === candidate
          ? check.status
          : "checking";
  const usernameInvalid = status === "invalid" || status === "taken";
  const blockSave = usernameInvalid || status === "checking";

  useEffect(() => {
    if (status !== "checking") return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/users/me?username=${encodeURIComponent(candidate)}`, {
          signal,
          cache: "no-store",
        });
        const available = (await response.json())?.data?.available;
        if (!response.ok || typeof available !== "boolean") throw new Error();
        if (!signal.aborted) {
          setCheck({ username: candidate, status: available ? "available" : "taken" });
        }
      } catch {
        if (!signal.aborted) setCheck({ username: candidate, status: "failed" });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [candidate, status]);
  const [bio, setBio] = useState(initialBio ?? "");
  const [locale, setLocale] = useState(initialLocale ?? "");
  const [timezone, setTimezone] = useState(initialTimezone ?? "");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const field =
    "mt-1 block w-full rounded-xl border border-white/15 bg-[#28101d] px-3 py-2 text-[15px] text-soft-ivory outline-none transition-colors placeholder:text-soft-ivory/35 focus:border-[#c77998]";
  const label = "block text-[13px] text-soft-ivory/70";

  const uploadPhoto = async (file: File) => {
    setUploading(true);
    setError("");
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/users/me/avatar", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.message ?? "The photo could not be uploaded.");
      }
      if (typeof result?.data?.url !== "string") {
        throw new Error("The photo upload did not return an image URL.");
      }

      setAvatarUrl(result.data.url);
      setMessage("Photo uploaded. Save your changes to apply it.");
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : "The photo could not be uploaded.",
      );
    } finally {
      setUploading(false);
    }
  };

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (blockSave) return;
    setSaving(true);
    setError("");
    setMessage("");

    const profile = {
      name: name.trim(),
      avatarUrl,
      username: candidate || null,
      bio: bio.trim() || null,
      locale: locale.trim() || null,
      timezone: timezone.trim() || null,
    };

    try {
      const response = await fetch("/api/users/me", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409 && candidate && candidate !== savedUsername) {
          setCheck({ username: candidate, status: "taken" });
          return;
        }
        throw new Error(result?.message ?? "Your profile could not be saved.");
      }
      setSavedUsername(candidate);
      setUsername(profile.username ?? "");

      const authProfileChanged =
        authProfileRef.current.name !== profile.name ||
        authProfileRef.current.image !== profile.avatarUrl;
      if (authProfileChanged) {
        const authResult = await authClient.updateUser({
          name: profile.name,
          image: profile.avatarUrl,
        });
        if (authResult.error) {
          throw new Error(
            `Your profile details were saved, but the sign-in profile could not be synced: ${authResult.error.message}`,
          );
        }
        authProfileRef.current = {
          name: profile.name,
          image: profile.avatarUrl,
        };
      }

      setMessage("Your profile has been updated.");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={saveProfile} className="@container grid gap-4">
      <div className="grid gap-4 @[700px]:grid-cols-[minmax(250px,1fr)_2fr]">
        <section className="@[700px]:row-span-2 min-w-0 rounded-2xl border border-white/10 bg-[#1b0b14] p-4 xl:p-5">
          <h2 className="futura-medium text-[12px] uppercase tracking-[0.2em] text-soft-ivory/55">
            Profile photo
          </h2>
          <div className="mt-4 flex flex-col items-center gap-3">
            <Image
              src={avatarUrl || FALLBACK_PROFILE_IMAGE}
              width={88}
              height={88}
              unoptimized
              alt="Profile photo preview"
              className="size-[88px] rounded-full border border-white/15 object-cover"
            />
            <div className="flex flex-wrap justify-center gap-2">
              <input
                ref={imageInputRef}
                type="file"
                accept={AVATAR_ACCEPT}
                className="sr-only"
                aria-label="Choose profile photo"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void uploadPhoto(file);
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 text-[13px] transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                <FiCamera aria-hidden="true" className="size-4" />
                {uploading ? "Uploading…" : "Change photo"}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => {
                    setAvatarUrl(null);
                    setMessage("Photo will be removed when you save your changes.");
                    setError("");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-[13px] text-[#e5a0b4] transition-colors hover:bg-white/10 disabled:opacity-50"
                >
                  <FiTrash2 aria-hidden="true" className="size-4" />
                  Remove photo
                </button>
              )}
            </div>
            <p className="text-center text-xs text-soft-ivory/60">JPG, PNG or WebP, up to 5 MB.</p>
          </div>
          <label className={`${label} mt-5 border-t border-white/10 pt-4`}>
            Email
            <input
              type="email"
              value={email}
              readOnly
              className={`${field} cursor-not-allowed text-soft-ivory/50`}
            />
            <span className="mt-1 block text-[11px] text-soft-ivory/40">
              Email changes are managed by your sign-in provider.
            </span>
          </label>
        </section>

        <section className="min-w-0 rounded-2xl border border-white/10 bg-[#1b0b14] p-4 xl:p-5">
          <h2 className="futura-medium text-[12px] uppercase tracking-[0.2em] text-soft-ivory/55">
            Personal details
          </h2>
          <div className="mt-3 grid gap-x-4 gap-y-2 @[440px]:grid-cols-2">
            <label className={label}>
              Full name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={field}
                autoComplete="name"
              />
            </label>
            <label className={label}>
              Username
              <input
                maxLength={30}
                value={username}
                disabled={saving}
                aria-invalid={usernameInvalid}
                aria-describedby="username-status"
                onChange={(event) => {
                  setCheck(null);
                  setUsername(event.target.value.toLowerCase());
                }}
                className={field}
                autoComplete="username"
                placeholder="your.name"
              />
              <span
                id="username-status"
                role="status"
                className={`mt-1 block text-xs ${
                  usernameInvalid
                    ? "text-rose-300"
                    : status === "available"
                      ? "text-emerald-300"
                      : "text-soft-ivory/70"
                }`}
              >
                {usernameHints[status]}
              </span>
            </label>
            <label className={`${label} @[440px]:col-span-2`}>
              About you
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                className={`${field} resize-y`}
                placeholder="Tell people a little about yourself."
              />
              <span className="mt-1 block text-right text-[11px] text-soft-ivory/40">
                {bio.length}/500
              </span>
            </label>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-white/10 bg-[#1b0b14] p-4 xl:p-5">
          <h2 className="futura-medium text-[12px] uppercase tracking-[0.2em] text-soft-ivory/55">
            Preferences
          </h2>
          <div className="mt-3 grid gap-x-4 gap-y-2 @[440px]:grid-cols-2">
            <label className={label}>
              Language / locale
              <input
                maxLength={35}
                value={locale}
                onChange={(event) => setLocale(event.target.value)}
                className={field}
                placeholder="en or en-US"
              />
            </label>
            <label className={label}>
              Time zone
              <input
                maxLength={100}
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                className={field}
                placeholder="Asia/Kolkata"
              />
            </label>
          </div>
        </section>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-[#e58aa3]/30 bg-[#4a1230]/35 px-4 py-3 text-[13px] text-[#f0a3b8]"
        >
          {error}
        </p>
      )}
      {message && (
        <p aria-live="polite" className="text-[13px] text-[#d995ad]">
          {message}
        </p>
      )}

      <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t border-white/10 bg-[#10070d] py-3 sm:justify-between">
        <p className="hidden text-xs text-soft-ivory/60 sm:block">
          Your profile details are only saved when you choose Save changes.
        </p>
        <button
          type="submit"
          disabled={saving || uploading || blockSave}
          className="futura-medium rounded-full bg-[#5a1b3a] px-6 py-3 text-[14px] text-white transition-colors hover:bg-[#6e2448] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
