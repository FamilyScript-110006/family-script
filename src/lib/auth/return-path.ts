export const ownTreePath = "/onboarding?own=1";

export function authReturnPath(value: unknown): string {
  if (value === ownTreePath) return value;
  return typeof value === "string" && /^\/invitations\/tree\/[0-9a-f-]{36}$/i.test(value)
    ? value
    : "/candidate-dashboard";
}

export function withReturnPath(path: string, value: unknown) {
  const target = authReturnPath(value);
  if (target === "/candidate-dashboard") return path;
  return path + (path.includes("?") ? "&" : "?") + "callbackURL=" + encodeURIComponent(target);
}
