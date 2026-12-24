This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Shared family-tree links

From a family tree, use **Already on FamilyScript > Link someone's profile** to invite a registered user as a connected person. The inviter chooses the local relationship and whether the invitee gets Viewer or Editor access to that tree. The invited person reviews the request and separately controls whether to share their own tree, its access level, and recipients. Their current profile name is copied onto the linked node when they approve. The relationship appears only in the inviter's tree; neither person's saved tree is rewritten.

After approval, both people can switch between trees they own or can access from the tree selector. Each owner can revoke access to their own tree independently. Pending invitations appear in the invitee's dashboard under the bell icon, even when email delivery fails. Email is only a notification; the invitee can review and respond from their dashboard.

Access to the invitee's tree can be full viewer, generation-limited viewer (0–10 generations above and below, including same-generation siblings and partners), or full editor. Recipient lists are captured at approval; future tree members do not gain access automatically. Shared relatives with an exact normalized name and matching birthdate are shown once; uncertain same-name matches can be reviewed and merged for display by a tree owner or editor. These merge choices do not rewrite either person's saved records.

The feature adds Prisma migrations under `prisma/migrations/`. Apply pending migrations in each environment before deploying the feature (`npx prisma migrate dev` locally and `npx prisma migrate deploy` in deployed environments).

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
