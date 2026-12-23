# Saviour Ayush Hospital Reception App — Cloudflare edition

This is the Cloudflare Workers + D1 edition of the reception enquiry app. It keeps the existing mobile web interface and moves the backend/database to Cloudflare.

## Included
- Shared patient enquiry register with individual staff logins
- Admin setup, staff activation and password reset
- Patient search, branch filters, follow-up tracking and CSV export
- Saved WhatsApp message templates (opens WhatsApp for a person to review and send)
- Mobile-friendly installable web app

## Important use limitation
This is a small-business prototype on free-tier infrastructure, not a certified hospital information system. Do not store diagnoses, prescriptions, detailed medical histories, identity documents, or other sensitive health information. Do not rely on it as the only copy of records. Test with fictional records first and maintain a separate authorised backup. Cloudflare's `workers.dev` hostname is intended for personal/hobby use and is not recommended for business-critical production use.

## Deploy (beginner steps)
1. Create a Cloudflare account at https://dash.cloudflare.com/sign-up and open Workers & Pages.
2. On your computer install Node.js 20+ from https://nodejs.org/.
3. Extract this ZIP. Open a terminal in this folder and run `npm install`.
4. Run `npx wrangler login` and complete the browser login.
5. Create the D1 database: `npx wrangler d1 create saviour-reception-db`.
6. Copy the returned database ID into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
7. Create the tables: `npx wrangler d1 execute saviour-reception-db --remote --file=./schema.sql`.
8. Set two private secrets (do not share them in chat):
   - `npx wrangler secret put JWT_SECRET` (use a long random secret, 32+ characters)
   - `npx wrangler secret put SETUP_KEY` (use a different long random one-time setup key)
9. Deploy: `npm run deploy`.
10. Open the `*.workers.dev` URL shown by Wrangler. Complete the one-time admin setup. Keep the setup key private; do not send it to staff.
11. In the app, configure the exact branch names, addresses, map links and reception phone numbers. Create separate staff accounts for your aunt and sister.
12. Test with fictional records, sign in from all three phones, and verify that records appear on each device. Then add the app to each phone's home screen.

## Local preview
`npm run dev` starts Wrangler's local preview. To use a local D1 database, run `npx wrangler d1 execute saviour-reception-db --local --file=./schema.sql` first.

## Free plan notes
Cloudflare currently lists 100,000 Worker requests/day and a 10 ms CPU-time limit per request on Workers Free. D1 Free currently lists 5 million rows read/day, 100,000 rows written/day and 5 GB total storage. Limits can change; monitor usage in the Cloudflare dashboard. If limits are exceeded, requests/queries can fail until reset or an upgrade.

## Security notes
- Passwords are hashed with PBKDF2-SHA-256 using a unique random salt and 600,000 iterations.
- Sessions are signed JWTs in Secure, HttpOnly, SameSite=Strict cookies.
- Login attempts are throttled per source IP using D1.
- Setup is one-time and requires the private SETUP_KEY.
- Use strong, unique passwords and keep account access limited.
- No silent WhatsApp sending is implemented; a staff member reviews and taps Send.

## Project layout
- `public/` — app interface and PWA assets
- `src/index.js` — Express API adapted to Cloudflare Workers and D1
- `schema.sql` — D1 schema
- `wrangler.toml` — Cloudflare deployment configuration
