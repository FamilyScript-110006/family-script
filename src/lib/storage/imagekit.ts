import "server-only";

import { AVATAR_MAX_BYTES } from "./image-validation";

const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
const urlEndpoint = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT;

function uploadFolder(key: string) {
  const configured = process.env.IMAGEKIT_FOLDER_PREFIX?.trim().replace(/^\/+|\/+$/g, "");
  // Preview uploads must stay out of production folders even before configuration.
  const prefix = configured || (process.env.VERCEL_ENV === "preview" ? "staging" : "");
  const segments = [prefix, key].join("/").split("/").filter(Boolean);
  segments.pop(); // The filename is sent separately.
  if (segments.some(segment => !/^[a-zA-Z0-9_-]+$/.test(segment))) {
    throw new Error("Invalid ImageKit upload folder.");
  }
  return "/" + segments.join("/");
}

export function avatarKey(treeId: string, extension: string) {
  return `family-trees/${treeId}/avatars/${crypto.randomUUID()}.${extension}`;
}
export function userAvatarKey(userId: string, extension: string) {
  return `users/${userId}/avatars/${crypto.randomUUID()}.${extension}`;
}
export function timelineEventKey(treeId: string, eventId: string, extension: string) {
  return `family-trees/${treeId}/timeline/${eventId}/${crypto.randomUUID()}.${extension}`;
}

export function getStorage() {
  if (!privateKey || !urlEndpoint) return null;
  const upload = async (key: string, bytes: Uint8Array, mime: string) => {
    if (bytes.byteLength > AVATAR_MAX_BYTES) throw new Error("Photo exceeds the 5 MB limit.");
    const form = new FormData();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    form.append("file", new Blob([copy], { type: mime }), key.split("/").pop() ?? "image");
    form.append("fileName", key.split("/").pop() ?? "image");
    form.append("folder", uploadFolder(key));
    form.append("useUniqueFileName", "false");
    const auth = Buffer.from(`${privateKey}:`).toString("base64");
    const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", { method: "POST", headers: { Authorization: `Basic ${auth}` }, body: form, cache: "no-store" });
    const result = await response.json().catch(() => null) as { url?: string; fileId?: string; message?: string; help?: string } | null;
    if (!response.ok || !result?.url) throw new Error(result?.message || result?.help || `ImageKit upload failed (${response.status}).`);
    return { url: result.url, fileId: result.fileId ?? null };
  };
  return {
    async put(key: string, bytes: Uint8Array, mime: string): Promise<string> {
      return (await upload(key, bytes, mime)).url;
    },
    putDetailed: upload,
  };
}
