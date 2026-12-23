"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  source: File | string;
  onCancel: () => void;
  onSave: (file: File) => Promise<void>;
  progress: number;
};

const center = { x: 0, y: 0, zoom: 1 };

export default function PhotoCropDialog({
  source,
  onCancel,
  onSave,
  progress,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [view, setView] = useState(center);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const photo = new Image();
    const url =
      typeof source === "string" ? source : URL.createObjectURL(source);
    photo.crossOrigin = "anonymous";
    photo.referrerPolicy = "no-referrer";
    photo.onload = () => setImage(photo);
    photo.onerror = () =>
      setError(
        "This photo could not be opened for cropping. Choose a local copy with Change photo.",
      );
    photo.src = url;
    return () => {
      modal.close();
      photo.onload = photo.onerror = null;
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  }, [source]);

  // Pan is expressed as a fraction of the square frame, independent of screen size.
  const side = image
    ? Math.min(image.naturalWidth, image.naturalHeight) / view.zoom
    : 1;
  const clamp = (value: number, dimension: number) => {
    const limit = Math.max(0, (dimension / side - 1) / 2);
    return Math.max(-limit, Math.min(limit, value));
  };
  const x = clamp(view.x, image?.naturalWidth ?? 1);
  const y = clamp(view.y, image?.naturalHeight ?? 1);
  useEffect(() => {
    const frame = canvas.current;
    if (!frame || !image) return;
    const size = Math.min(1024, image.naturalWidth, image.naturalHeight);
    frame.width = frame.height = size;
    frame
      .getContext("2d")
      ?.drawImage(
        image,
        image.naturalWidth / 2 - (0.5 + x) * side,
        image.naturalHeight / 2 - (0.5 + y) * side,
        side,
        side,
        0,
        0,
        size,
        size,
      );
  }, [image, side, x, y]);

  function move(dx: number, dy: number) {
    setView({
      zoom: view.zoom,
      x: clamp(x + dx, image!.naturalWidth),
      y: clamp(y + dy, image!.naturalHeight),
    });
  }

  async function save(original?: File) {
    setSaving(true);
    setError("");
    try {
      const file =
        original ??
        (await new Promise<File>((resolve, reject) => {
          canvas.current!.toBlob((blob) => {
            if (!blob) return reject(new Error("Could not create the crop."));
            resolve(new File([blob], "profile.png", { type: "image/png" }));
          }, "image/png");
        }));
      await onSave(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save photo.");
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="crop-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onCancel();
      }}
      className="futura-medium m-auto max-h-[90dvh] w-[min(420px,94vw)] overflow-y-auto rounded-3xl border border-white/15 bg-[#1b0b14] p-5 text-soft-ivory backdrop:bg-black/70"
    >
      <h2 id="crop-title" className="text-2xl">
        Crop &amp; adjust photo
      </h2>
      <p id="crop-help" className="my-3 text-sm text-white/70">
        Drag or use the arrow keys to move the photo. The circle shows the tree
        portrait.
      </p>
      <div className="relative aspect-square overflow-hidden rounded-xl bg-black/40">
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Photo position"
          aria-describedby="crop-help"
          className="block size-full touch-none cursor-grab focus-visible:outline-2 focus-visible:-outline-offset-2 active:cursor-grabbing"
          onPointerDown={(e) => {
            if (!image || saving || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerMove={(e) => {
            const start = drag.current;
            if (!start || start.id !== e.pointerId || saving) return;
            const width = e.currentTarget.clientWidth;
            move((e.clientX - start.x) / width, (e.clientY - start.y) / width);
            start.x = e.clientX;
            start.y = e.clientY;
          }}
          onKeyDown={(e) => {
            if (!image || saving || !e.key.startsWith("Arrow")) return;
            e.preventDefault();
            move(
              e.key === "ArrowRight" ? 0.02 : e.key === "ArrowLeft" ? -0.02 : 0,
              e.key === "ArrowDown" ? 0.02 : e.key === "ArrowUp" ? -0.02 : 0,
            );
          }}
        />
        {image && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full border border-white/80 shadow-[0_0_0_200px_rgba(0,0,0,0.45)]"
          />
        )}
      </div>
      <div className="my-4 flex items-center gap-3 text-sm">
        <label htmlFor="crop-zoom">Zoom</label>
        <input
          id="crop-zoom"
          className="min-w-0 flex-1 accent-[#db7799]"
          type="range"
          min="1"
          max="4"
          step="0.01"
          disabled={!image || saving}
          value={view.zoom}
          onChange={(e) => {
            const zoom = Number(e.target.value);
            setView({
              zoom,
              x: (x * zoom) / view.zoom,
              y: (y * zoom) / view.zoom,
            });
          }}
        />
        <button type="button" disabled={saving} onClick={() => setView(center)}>
          Reset
        </button>
      </div>
      {error && (
        <p role="alert" className="mb-3 text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm">
        <button type="button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        {typeof source !== "string" && (
          <button
            type="button"
            disabled={saving || !image}
            onClick={() => save(source)}
          >
            Use original
          </button>
        )}
        <button
          type="button"
          disabled={!image || saving}
          className="rounded-full bg-[#79153d] px-5 py-3 disabled:opacity-50"
          onClick={() => save()}
        >
          {saving ? "Saving… " + progress + "%" : "Save crop"}
        </button>
      </div>
    </dialog>
  );
}
