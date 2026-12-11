export type ShareTreeRole = "VIEWER" | "CONTRIBUTOR" | "EDITOR";

type InvitationPayload =
  | { invitedUserId: string; role: ShareTreeRole }
  | { email: string; role: ShareTreeRole };

export class InvitationRequestError extends Error {
  constructor(
    message: string,
    readonly invitationId?: string,
  ) {
    super(message);
    this.name = "InvitationRequestError";
  }
}

async function requestInvitation(
  url: string,
  body?: InvitationPayload,
) {
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    ...(body !== undefined
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const json = await response.json().catch(() => null);

  if (!response.ok) {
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
      json?.message ?? `Request failed (${response.status}).`,
      invitationId,
    );
  }
}

export async function inviteUserToShareTree(
  treeId: string,
  invitedUserId: string,
  role: ShareTreeRole,
) {
  await requestInvitation(
    `/api/trees/${encodeURIComponent(treeId)}/invitations`,
    { invitedUserId, role },
  );
}

export async function inviteEmailToShareTree(
  treeId: string,
  email: string,
  role: ShareTreeRole,
) {
  await requestInvitation(
    `/api/trees/${encodeURIComponent(treeId)}/invitations`,
    { email: email.trim(), role },
  );
}

export async function resendTreeShareInvitation(
  treeId: string,
  invitationId: string,
) {
  await requestInvitation(
    `/api/trees/${encodeURIComponent(treeId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
  );
}
