import { AVATAR_ACCEPT, AVATAR_MAX_BYTES } from "@/lib/storage/image-validation";

export async function validatePhotoFile(file: File): Promise<string | null> {
  if (!file) return "Choose a photo to upload.";
  if (file.size > AVATAR_MAX_BYTES) return "Photos must be 5 MB or smaller.";
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) return "Choose a JPG, PNG or WebP photo.";
  try {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
    if (!jpeg && !png && !webp) return "The file contents don't match a supported image format.";
  } catch { return "Couldn't read that image. Please choose another file."; }
  return null;
}

type UploadOptions = { onProgress?: (percent: number) => void; signal?: AbortSignal };

export function uploadAvatar(treeId: string, file: File, options: UploadOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/trees/${encodeURIComponent(treeId)}/uploads/avatar`);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      const body = xhr.response as { success?: boolean; data?: { url?: string }; message?: string } | null;
      if (xhr.status >= 200 && xhr.status < 300 && body?.success && body.data?.url) {
        options.onProgress?.(100); resolve(body.data.url);
      } else reject(new Error(body?.message || `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Network error while uploading the photo."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    if (options.signal) {
      if (options.signal.aborted) { xhr.abort(); return; }
      options.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    const form = new FormData(); form.append("file", file); xhr.send(form);
  });
}

export async function savePersonAvatar(treeId: string, nodeId: string, url: string): Promise<void> {
  const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}`, {
    method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ avatarUrl: url }),
  });
  const body = await response.json().catch(() => null) as { message?: string } | null;
  if (!response.ok) throw new Error(body?.message || `Couldn't save the photo (${response.status}).`);
}
