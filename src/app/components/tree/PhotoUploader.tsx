"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { AVATAR_ACCEPT } from "@/lib/storage/image-validation";
import { uploadAvatar, validatePhotoFile } from "@/lib/tree/avatar-upload";

type Props = {
  treeId: string;
  /** URL of the uploaded photo, "" for none. */
  value: string;
  onChange: (url: string) => void;
  /** True while a file is uploading, so the parent can hold back its Submit. */
  onBusyChange?: (busy: boolean) => void;
};

type Status = "idle" | "uploading" | "error" | "done";

const btn =
  "futura-medium rounded-full border border-white/20 px-4 py-2 text-[13px] text-soft-ivory transition-colors hover:bg-white/10 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]";

export default function PhotoUploader({ treeId, value, onChange, onBusyChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastFileRef = useRef<File | null>(null);
  // Always call the newest onChange, so a slow upload can't overwrite what was typed meanwhile.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [status, setStatus] = useState<Status>("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [remoteFailed, setRemoteFailed] = useState(false);

  useEffect(() => onBusyChange?.(status === "uploading"), [status, onBusyChange]);

  // free the local preview and stop any upload still running when this goes away
  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  // the form was reset from outside (modal reopened)
  useEffect(() => {
    if (!value && status === "done") {
      setStatus("idle");
      setPreview(null);
    }
  }, [value, status]);

  const start = async (file: File) => {
    lastFileRef.current = file;
    setError(null);

    const problem = await validatePhotoFile(file);
    if (problem) {
      setStatus("error");
      setError(problem);
      return;
    }

    setPreview(URL.createObjectURL(file));
    setRemoteFailed(false);
    setPercent(0);
    setStatus("uploading");

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const url = await uploadAvatar(treeId, file, { onProgress: setPercent, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      onChangeRef.current(url);
      setStatus("done");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setStatus("error");
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    }
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // picking the same file again must still fire
    if (file) void start(file);
  };

  const cancel = () => {
    abortRef.current?.abort();
    setStatus("idle");
    setPreview(null);
    setError(null);
  };

  const remove = () => {
    onChangeRef.current("");
    setStatus("idle");
    setPreview(null);
    setError(null);
  };

  const uploading = status === "uploading";
  const src = value && !remoteFailed ? value : preview;

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        aria-label={src ? "Change photo" : "Add a photo"}
        className="group relative grid h-[210px] w-[210px] place-items-center overflow-hidden rounded-full border border-dashed border-white/25 bg-white/[0.03] text-center text-[13px] text-soft-ivory/65 transition-colors hover:border-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]"
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt="Selected photo preview"
            onError={() => value && setRemoteFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover ${uploading ? "opacity-50" : ""}`}
          />
        ) : (
          <span>
            <span className="block text-[26px] leading-none">+</span>
            Add a photo
            <span className="mt-1 block text-[11px] text-soft-ivory/45">JPG, PNG or WebP · up to 5 MB</span>
          </span>
        )}
        {uploading && (
          <span className="absolute inset-x-6 bottom-8 h-1.5 overflow-hidden rounded-full bg-black/40" aria-hidden>
            <span className="block h-full bg-[#d98aa8] transition-[width]" style={{ width: `${percent}%` }} />
          </span>
        )}
      </button>

      <input ref={inputRef} type="file" accept={AVATAR_ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden />

      <div className="flex min-h-[34px] flex-wrap justify-center gap-2" aria-live="polite">
        {uploading && (
          <>
            <span className="futura-medium self-center text-[13px] text-soft-ivory/75">Uploading… {percent}%</span>
            <button type="button" onClick={cancel} className={btn}>Cancel</button>
          </>
        )}
        {status === "error" && (
          <>
            <p role="alert" className="w-full text-center text-[13px] text-[#e58aa3]">{error}</p>
            {lastFileRef.current && !error?.includes("isn\u2019t a JPG") && (
              <button type="button" onClick={() => lastFileRef.current && void start(lastFileRef.current)} className={btn}>Retry</button>
            )}
            <button type="button" onClick={() => inputRef.current?.click()} className={btn}>Choose another</button>
          </>
        )}
        {!uploading && status !== "error" && value && (
          <>
            <button type="button" onClick={() => inputRef.current?.click()} className={btn}>Change</button>
            <button type="button" onClick={remove} className={btn}>Remove</button>
          </>
        )}
      </div>
    </div>
  );
}
