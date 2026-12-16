# Jhedver Tan Photography

A responsive TypeScript/React portfolio with category filtering, keyboard-accessible image viewing, photo/video services, custom budget inquiries, and a curator studio. A single Vercel serverless endpoint handles authorization, Neon data, and signed uploads. No persistent server is needed.

## Run

Use Node.js 22+, then `npm install` and `npm run dev`. Use `npm.cmd` on Windows when PowerShell blocks npm scripts. `npm run build` checks types and produces `dist`.

`npm run dev` starts Vite and the actual studio API together at `http://127.0.0.1:5173`. It loads `.env` and `.env.local` on the server; keep `DATABASE_URL`, `CURATOR_PASSWORD`, and Resend credentials there. Without Neon configuration, client requests use a clearly marked local demo and the curator studio stays locked. Closing the studio, signing out, or refreshing clears curator access.

## Connect Neon and deploy on Vercel

This checkout is linked to `broad-forest-38381748`, branch `production`. Postgres is configured in `neon.ts`; `neon deploy` refreshes the ignored `.env.local` with database variables. The application uses the existing Neon HTTP driver from the server endpoint, never from browser code.

Run `npm run db:setup` to create the additive schema and initialize an empty portfolio without replacing existing data. `DATABASE_URL_UNPOOLED` is used for setup; `DATABASE_URL` is used for application requests. The generated `CURATOR_PASSWORD` is stored only in `.env.local`; open that file locally to retrieve it.

Run `npm run test:live` while the app serves at `http://127.0.0.1:5174`, or set `TEST_BASE_URL` to its local URL. This verifies real database reads, curator protection, inquiry creation, approval, and decline; it deletes its temporary inquiry afterward. Set `PORT=5174` when starting the app if port 5173 is already occupied.

The production `photo-bucket` exists with `public_read` access. Signed upload, anonymous image read, and browser preflight have been verified. Vercel needs the storage variables from `.env.local` before deployed uploads can work: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION`. Set `STORAGE_BUCKET=photo-bucket`, then redeploy. Never put these credentials in browser-prefixed environment variables.

1. Create or select a Neon project with Object Storage in a supported region (Singapore: `aws-ap-southeast-1`). Create a development branch first. Run `schema.sql` in the branch SQL editor.
2. Use the existing `photo-bucket` with `public_read` access. Browser preflight must allow your Vercel origin, the PUT method, and the Content-Type header. Objects are public portfolio assets; never upload private client deliveries here.
3. Copy `.env.example` to `.env.local`, then set the pooled `DATABASE_URL`, storage credentials/endpoint, region, and a unique random `CURATOR_PASSWORD` of at least 20 characters. No secret uses a `VITE_` prefix. Never commit environment files.
4. Import this directory into Vercel with the Vite preset. Add the same variables in Vercel settings, choosing the production Neon branch for production and a development branch for previews. Add `RESEND_API_KEY` and `RESEND_TO_EMAIL` there as well. Vercel deploys `api/studio.ts` automatically.
5. Open the deployed site, enter Curator studio, and unlock with your password. Add your own portfolio and update the placeholder contact email, biography, and starting prices before sharing. Save the initial portfolio from Details to store it in Neon.
6. Verify an upload, a client request, and approve/decline in another browser. Approval records a status; use the client email link to reply manually. Resend sends an email notification to `RESEND_TO_EMAIL` when a request is saved.

Inquiry notifications use Resend's `onboarding@resend.dev` testing sender, so `RESEND_TO_EMAIL` must match the email address used to register the Resend account unless you verify a domain you own. Set `RESEND_API_KEY` from the Resend dashboard and `RESEND_TO_EMAIL` to that account email. Requests remain saved in Neon if notification delivery fails; check the Vercel function logs and the client is prompted to message the Facebook page as a fallback. Email replies to clients are not sent automatically.

## Maintenance

- Portfolio defaults and service pricing: `src/data.ts`.
- UI and styles: `src/main.tsx` and `src/style.css`.
- Database and upload authorization: `api/studio.ts`.
- Public inquiries are limited to five per hour per email or IP. For heavy public traffic, add Vercel Firewall rate limits.
- Removing a portfolio item unpublishes its reference; it does not delete the object from Neon. Delete unused objects in your bucket when needed.
- The portfolio starts empty. Add your own photos in Curator studio. Fonts load from Google Fonts.
- Keep the curator password in a password manager, rotate it in Vercel, and do not share it with clients.

Deployment requires your Neon and Vercel account access; this repository does not include credentials.
