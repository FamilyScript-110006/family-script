
import { google } from "googleapis";
import { randomUUID } from "node:crypto";

import { ownTreePath } from "@/lib/auth/return-path";
import { env } from "@/config/env";

type PasswordResetEmailInput = {
  email: string;
  resetUrl: string;
};

type TreeInvitationEmailInput = {
  email: string;
  inviterName: string;
  inviterEmail: string;
  treeName: string;
  role: string;
  kind?: "TREE_MEMBER" | "NODE_LINK";
  invitationUrl: string;
  expiresAt: Date;
};

type AlternativeEmailInput = {
  email: string;
  subject: string;
  text: string;
  html: string;
  configurationErrorMessage?: string;
};

export class EmailConfigurationError extends Error {
  constructor(
    message = "Email delivery is unavailable: configure the Gmail email environment variables.",
  ) {
    super(message);
    this.name = "EmailConfigurationError";
  }
}

function getGmailConfig(
  errorMessage = "Email delivery is unavailable: configure the Gmail email environment variables.",
) {
  const {
    GMAIL_CLIENT_ID: clientId,
    GMAIL_CLIENT_SECRET: clientSecret,
    GMAIL_REFRESH_TOKEN: refreshToken,
    GMAIL_SENDER: sender,
  } = env;

  if (!clientId || !clientSecret || !refreshToken || !sender) {
    throw new EmailConfigurationError(errorMessage);
  }

  return { clientId, clientSecret, refreshToken, sender };
}

export function assertEmailDeliveryConfigured(errorMessage?: string) {
  getGmailConfig(errorMessage);
}

function encodeHeader(value: string) {
  return `=?UTF-8?B?${Buffer.from(value).toString("base64")}?=`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildRawEmail(input: AlternativeEmailInput) {
  const { sender } = getGmailConfig(input.configurationErrorMessage);
  const boundary = `family-script-${randomUUID()}`;
  const message = [
    `From: ${sender}`,
    `To: ${input.email}`,
    `Subject: ${encodeHeader(input.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    input.text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "",
    input.html,
    `--${boundary}--`,
  ].join("\r\n");

  return Buffer.from(message)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function buildRawMessage(input: PasswordResetEmailInput) {
  const text = [
    "Reset your FamilyScript password",
    "",
    "We received a request to reset your FamilyScript password.",
    "Use the link below to choose a new password.",
    "This link expires in 1 hour and can only be used once.",
    "",
    input.resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  // Generate absolute logo URL for email clients
  const logoUrl = new URL("/favicon/favicon.svg", input.resetUrl).toString();

  const safeResetUrl = escapeHtml(input.resetUrl);
  const safeLogoUrl = escapeHtml(logoUrl);

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FamilyScript | Password Reset</title>
</head>

<body style="margin:0; padding:0; background-color:#F7F4ED;">

  <div style="
    width:100%;
    background-color:#F7F4ED;
    padding:55px 20px;
    box-sizing:border-box;
    font-family:Arial, Helvetica, sans-serif;
    color:#30271F;
  ">

    <div style="
      max-width:560px;
      margin:0 auto;
      text-align:center;
    ">

      <!-- FAMILYSCRIPT LOGO -->
      <div style="margin-bottom:32px; text-align:center;">
        <img
          src="${safeLogoUrl}"
          alt="FamilyScript"
          width="110"
          height="110"
          style="
            display:block;
            width:110px;
            height:110px;
            object-fit:contain;
            margin:0 auto;
            border:0;
          "
        />
      </div>

      <!-- EMAIL CARD -->
      <div style="
        background:#FFFEFA;
        border:1px solid #DED3BC;
        padding:48px 42px;
        border-radius:4px;
        text-align:center;
      ">

        <!-- GOLD ACCENT -->
        <div style="
          width:42px;
          height:2px;
          background:#AE9562;
          margin:0 auto 30px;
        "></div>

        <p style="
          margin:0 0 14px;
          color:#AE9562;
          font-size:11px;
          letter-spacing:3px;
          text-transform:uppercase;
        ">
          ACCOUNT SECURITY
        </p>

        <h1 style="
          margin:0 0 22px;
          font-family:Georgia, 'Times New Roman', serif;
          font-size:32px;
          font-weight:400;
          line-height:1.3;
          color:#30271F;
        ">
          A fresh start,<br />
          just one step away.
        </h1>

        <p style="
          margin:0 auto 32px;
          max-width:390px;
          font-size:15px;
          line-height:1.9;
          color:#746B60;
        ">
          We received a request to reset your FamilyScript password.
          Click below to choose a new password and continue preserving
          the stories that matter.
        </p>

        <!-- RESET BUTTON -->
        <a
          href="${safeResetUrl}"
          style="
            display:inline-block;
            padding:15px 38px;
            background:#8F7547;
            color:#FFFFFF;
            font-size:13px;
            letter-spacing:1.5px;
            text-transform:uppercase;
            text-decoration:none;
            font-weight:600;
          "
        >
          Reset Password
        </a>

        <p style="
          margin:30px 0 0;
          font-size:13px;
          line-height:1.8;
          color:#8B8174;
        ">
          This link expires in
          <strong style="color:#66543A;">1 hour</strong>
          and can only be used once.
        </p>

        <!-- DIVIDER -->
        <div style="
          width:100%;
          height:1px;
          background:#EAE2D3;
          margin:34px 0 24px;
        "></div>

        <p style="
          margin:0;
          font-size:13px;
          line-height:1.8;
          color:#8B8174;
        ">
          Didn't request a password reset?<br />
          You can safely ignore this email.
          Your password will remain unchanged.
        </p>

      </div>

      <!-- FOOTER -->
      <div style="padding:28px 10px 0;">

        <p style="
          margin:0 0 8px;
          font-family:Georgia, 'Times New Roman', serif;
          font-size:17px;
          color:#8F7547;
        ">
          Every story deserves to be remembered.
        </p>

        <p style="
          margin:0;
          font-size:11px;
          letter-spacing:1px;
          color:#A69B8B;
        ">
          &copy; FamilyScript. All rights reserved.
        </p>

      </div>

    </div>
  </div>

</body>
</html>
  `;

  return buildRawEmail({
    email: input.email,
    subject: "Reset your FamilyScript password",
    text,
    html,
    configurationErrorMessage:
      "Password reset email is unavailable: configure the Gmail email environment variables.",
  });
}

async function sendRawEmail(raw: string, configurationErrorMessage?: string) {
  const { clientId, clientSecret, refreshToken } = getGmailConfig(configurationErrorMessage);
  const oauth2 = new google.auth.OAuth2(
    clientId,
    clientSecret,
  );

  oauth2.setCredentials({
    refresh_token: refreshToken,
  });

  await google.gmail({
    version: "v1",
    auth: oauth2,
  }).users.messages.send({
    userId: "me",
    requestBody: {
      raw,
    },
  });
}

export async function sendPasswordResetEmail(input: PasswordResetEmailInput) {
  const configurationErrorMessage =
    "Password reset email is unavailable: configure the Gmail email environment variables.";
  await sendRawEmail(buildRawMessage(input), configurationErrorMessage);
}

function buildTreeInvitationMessage(input: TreeInvitationEmailInput) {
  const isNodeLink = input.kind === "NODE_LINK";
  const role = input.role === "EDITOR" ? "Memory Keeper" : input.role[0] + input.role.slice(1).toLowerCase();
  const expiry = input.expiresAt.toLocaleDateString("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  });
  const sender = isNodeLink ? input.inviterName : `${input.inviterName} - ${input.inviterEmail}`;
  const safeInviterName = escapeHtml(sender);
  const ownUrl = new URL(ownTreePath, input.invitationUrl).href;
  const safeTreeName = escapeHtml(input.treeName);
  const safeRole = escapeHtml(role);
  const safeInvitationUrl = escapeHtml(input.invitationUrl);
  const instructions = "Sign in or register with your email address, then accept the invitation to view the tree. You can also find it under the notification bell in your dashboard.";
  const ownTreeMessage = "You are encouraged to create your own tree with us.";

  const text = [
    isNodeLink
      ? `${input.inviterName} invited you to link your profile to a FamilyScript tree`
      : `You have an invitation from ${sender} to view their family tree.`,
    "",
    isNodeLink
      ? `${input.inviterName} invited you to appear as a person in "${input.treeName}". Review the request and choose whether to share your tree, what access to grant, and who can see it.`
      : `Tree: ${input.treeName} | Access: ${role}`,
    ...(isNodeLink ? ["Sign in to FamilyScript to review the request and choose whether to approve it."] : []),
    "",
    isNodeLink ? 'Review invitation' : 'View tree',
    input.invitationUrl,
    ...(isNodeLink ? [] : ["", instructions, "", "Create my own tree", ownUrl, ownTreeMessage]),
    "",
    `This invitation expires on ${expiry}.`,
    "If you do not recognize this invitation, you can ignore this email.",
  ].join("\n");

  const html = `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>FamilyScript Invitation</title></head>
<body style="margin:0;padding:32px 16px;background:#F7F4ED;font-family:Arial,Helvetica,sans-serif;color:#30271F;">
  <main style="max-width:560px;margin:0 auto;padding:36px 32px;background:#FFFEFA;border:1px solid #DED3BC;border-top:6px solid #540625;border-radius:16px;">
    <p style="margin:0 0 12px;color:#8F2548;font-size:12px;letter-spacing:2px;text-transform:uppercase;">FamilyScript invitation</p>
    <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;">${isNodeLink ? "Review a profile link request" : "Your family tree invitation"}</h1>
    <p style="font-size:16px;line-height:1.6;"><strong>${safeInviterName}</strong> ${isNodeLink ? `invited you to appear in <strong>${safeTreeName}</strong>.` : `invited you to view <strong>${safeTreeName}</strong>.<br/>Your access: <strong>${safeRole}</strong>.`}</p>
    ${isNodeLink ? '<p style="font-size:14px;line-height:1.6;">Review the request and choose whether to share your tree, what access to grant, and who may see it. Nothing is shared until you approve.</p>' : ""}
    <p style="margin:28px 0;">
      <a href="${safeInvitationUrl}" style="display:inline-block;padding:13px 22px;background:#6F1738;color:#fff;border-radius:28px;text-decoration:none;">${isNodeLink ? "Review invitation" : "View tree"}</a>
    </p>
    ${isNodeLink ? "" : `<p style="font-size:14px;line-height:1.6;">${instructions}</p>
    <div style="border-top:1px solid #e4d9ca;padding:20px 0;">
      <a href="${escapeHtml(ownUrl)}" style="color:#6F1738;font-size:16px;font-weight:bold;">Create my own tree</a>
      <p style="font-size:14px;color:#624d51;">${ownTreeMessage}</p>
    </div>`}
    <p style="font-size:12px;line-height:1.6;color:#73695E;">This invitation expires on ${escapeHtml(expiry)}. If you don’t recognize it, you can ignore this email.</p>
  </main>
</body>
</html>`;

  return { text, html };
}

export async function sendTreeInvitationEmail(input: TreeInvitationEmailInput) {
  const { text, html } = buildTreeInvitationMessage(input);

  await sendRawEmail(
    buildRawEmail({
      email: input.email,
      subject: input.kind === "NODE_LINK"
        ? `${input.inviterName} requested a FamilyScript profile link`
        : `${input.inviterName} invited you to a FamilyScript tree`,
      text,
      html,
    }),
  );
}
