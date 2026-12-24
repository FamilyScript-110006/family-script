"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { usernamePattern } from "@/lib/username";

type Props = { children: ReactNode; light?: boolean; titleId?: string };

async function profile(url: string, options: RequestInit) {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.message || "Could not check your username.");
  return result.data;
}

export default function InvitationUsername({
  children,
  light,
  titleId,
}: Props) {
  const id = useId();
  const [status, setStatus] = useState<
    "loading" | "missing" | "ready" | "failed"
  >("loading");
  const [attempt, retry] = useState(0);
  const [value, setValue] = useState("");
  const [check, setCheck] = useState<{
    name: string;
    available: boolean | null;
  }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const username = value.trim().toLowerCase();
  const valid = usernamePattern.test(username);

  useEffect(() => {
    const controller = new AbortController();
    profile("/api/users/me", { signal: controller.signal })
      .then((user) => {
        if (!controller.signal.aborted)
          setStatus(
            user.username && usernamePattern.test(user.username)
              ? "ready"
              : "missing",
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!valid || status !== "missing") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      profile("/api/users/me?username=" + encodeURIComponent(username), {
        signal: controller.signal,
      })
        .then((result) => {
          if (!controller.signal.aborted)
            setCheck({ name: username, available: result.available });
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setCheck({ name: username, available: null });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [username, valid, status]);

  if (status === "ready") return children;
  if (status === "loading")
    return (
      <p id={titleId} role="status" className="py-5 text-sm">
        Checking your username…
      </p>
    );
  if (status === "failed")
    return (
      <p id={titleId} role="alert" className="py-5 text-sm">
        Couldn’t load your username.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            setStatus("loading");
            retry((n) => n + 1);
          }}
        >
          Try again
        </button>
      </p>
    );

  const available = check?.name === username ? check.available : undefined;
  const blocked =
    !valid || available === false || available === undefined || saving;
  const hint = !valid
    ? "Use 3–30 letters, numbers, dots, underscores or hyphens."
    : available === false
      ? "That username is taken. Try another."
      : available === true
        ? "@" + username + " is available."
        : available === null
          ? "Availability will be checked when you save."
          : "Checking availability…";

  return (
    <form
      className="space-y-4 py-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (blocked) return;
        setSaving(true);
        setError("");
        try {
          const user = await profile("/api/users/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username }),
          });
          if (user.username !== username)
            throw new Error("Could not save your username.");
          setStatus("ready");
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Could not save your username.",
          );
        } finally {
          setSaving(false);
        }
      }}
    >
      <div>
        <h2 id={titleId} className="text-2xl">
          Choose your username
        </h2>
        <p className="mt-1 text-sm opacity-80">
          Your name and @username will appear on invitations so people can
          recognize you.
        </p>
      </div>
      <div>
        <label htmlFor={id} className="text-sm font-semibold">
          Your username (required)
        </label>
        <div
          className={`mt-1.5 flex items-center gap-1 rounded-xl border px-4 focus-within:border-[#b4506f] ${light ? "border-[#4a0626]/30 bg-white" : "border-white/20 bg-black/15"}`}
        >
          <span aria-hidden className="opacity-60">
            @
          </span>
          <input
            id={id}
            required
            maxLength={30}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            disabled={saving}
            aria-describedby={id + "-hint"}
            aria-invalid={
              !!error || available === false || (!!username && !valid)
            }
            className="h-12 min-w-0 flex-1 bg-transparent outline-none"
            placeholder="your.username"
            value={value}
            onChange={(e) => {
              setValue(e.target.value.replace(/^@/, ""));
              setError("");
            }}
          />
        </div>
        <p
          id={id + "-hint"}
          role="status"
          className={`mt-2 text-sm ${error || available === false ? (light ? "text-red-800" : "text-rose-300") : "opacity-80"}`}
        >
          {error || hint}
        </p>
      </div>
      <button
        type="submit"
        disabled={blocked}
        className={`rounded-full bg-[#75153c] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 ${light ? "max-sm:w-full" : ""}`}
      >
        {saving ? "Saving…" : "Save username and continue"}
      </button>
    </form>
  );
}
