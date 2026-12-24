/**
 * Client-side calls for "Already on Family Script" and Connect mode.
 * Like person-api.ts, components talk to this file rather than to fetch().
 */
import { encodeConnectionMessage, type ConnectionRequestPlan } from "./connection-message";
import { buildRelationshipPayload } from "./relation-map";
import { validateNewEdge } from "./relationship-rules";
import type { ApiRelationship, UserSearchResult } from "./types";
import { InvitationRequestError } from "./invitation-api";

async function readJson(res: Response) {
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const wait = json?.retryAfterSeconds ? ` Try again in ${json.retryAfterSeconds}s.` : "";
    throw new Error((json?.message ?? `Request failed (${res.status}).`) + (json?.code === "RATE_LIMITED" ? wait : ""));
  }
  return json?.data ?? json;
}

export async function searchUsers(q: string, signal?: AbortSignal): Promise<UserSearchResult[]> {
  const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
    credentials: "same-origin",
    signal,
  });
  return (await readJson(res)) as UserSearchResult[];
}

/**
 * STOPGAP: a connection request is an invitation whose message carries the
 * relation (see connection-message.ts). Pass `userId` for someone found in
 * search, or `email` for the "Invite them" fallback.
 */
export async function sendConnectionRequest(
  treeId: string,
  target: { userId: string } | { email: string },
  plan: ConnectionRequestPlan,
): Promise<void> {
  const res = await fetch(`/api/trees/${treeId}/invitations`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...("userId" in target ? { invitedUserId: target.userId } : { email: target.email.trim() }),
      message: encodeConnectionMessage(plan),
    }),
  });
  await readJson(res);
}

export async function sendNodeLinkInvitation(
  treeId: string,
  target: { userId: string },
  plan: ConnectionRequestPlan,
  role: "VIEWER" | "EDITOR",
): Promise<void> {
  const res = await fetch(`/api/trees/${encodeURIComponent(treeId)}/node-links`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      invitedUserId: target.userId,
      connectedNodeId: plan.connectedId,
      relation: plan.relation,
      subOption: plan.subOption,
      role,
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const details = json?.errors;
    const invitationId =
      details &&
      typeof details === "object" &&
      !Array.isArray(details) &&
      "invitationId" in details &&
      typeof details.invitationId === "string"
        ? details.invitationId
        : undefined;
    throw new InvitationRequestError(
      json?.message ?? `Request failed (${res.status}).`,
      invitationId,
    );
  }
}

export async function resendNodeLinkInvitation(treeId: string, invitationId: string) {
  const res = await fetch(
    `/api/trees/${encodeURIComponent(treeId)}/node-links/${encodeURIComponent(invitationId)}/resend`,
    { method: "POST", credentials: "same-origin" },
  );
  await readJson(res);
}

/** Connect mode: create the edge. Server errors (duplicate, cycle, ...) come back as the message. */
export async function createRelationship(
  treeId: string,
  payload: NonNullable<ReturnType<typeof buildRelationshipPayload>>,
): Promise<void> {
  const res = await fetch(`/api/trees/${treeId}/relationships`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  await readJson(res);
}

/**
 * Connect mode: Person A "is B's <relation>". Same builder as Add Person, with
 * A as the new person and B as the connected one.
 * Returns the edge to create, or the reason it can't be created.
 */
export function planConnection(args: {
  aId: string | null;
  bId: string | null;
  plan: Omit<ConnectionRequestPlan, "connectedId"> | null;
  relationships: ApiRelationship[];
}): { error: string | null; payload: ReturnType<typeof buildRelationshipPayload> } {
  const { aId, bId, plan, relationships } = args;
  if (!aId || !bId || !plan) return { error: null, payload: null };
  if (aId === bId) return { error: "A person can't be connected to themselves.", payload: null };

  const payload = buildRelationshipPayload({ ...plan, connectedId: bId, newId: aId });
  if (!payload) {
    return {
      error: "This kind of link goes through someone in between, so it can't be saved as a single connection yet.",
      payload: null,
    };
  }
  return { error: validateNewEdge(relationships, payload), payload };
}
