# IRSAAL PRO — by M DOT SOFT

Smart Messaging. Simplified Business.

This is the first Cloudflare starter package for the IRSAAL PRO SaaS platform.

## Included
- Responsive business dashboard UI
- Selected IRSAAL PRO logo asset
- Campaign draft dialog
- CSV file row-count preview (local only; does not upload contacts)
- Cloudflare Worker API health/config starter endpoints
- D1 schema for businesses, consent-aware contacts, campaigns and message events
- Wrangler configuration template

## Deploy outline
1. Create a Cloudflare D1 database named `irsaal-pro-db`.
2. Replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.toml` with its ID.
3. Apply `db/schema.sql` to the D1 database using Wrangler.
4. Deploy the Worker with Wrangler, or connect this repository to Cloudflare Pages/Workers.

## Important
This starter does **not** send WhatsApp messages yet. The Connect WhatsApp button is a placeholder. Before enabling sending, implement Meta WhatsApp Business Platform Cloud API onboarding, webhook verification, secure token storage, approved templates, opt-in checks, opt-out handling, rate/quality controls, authentication, tenant isolation and audit logging. Do not use unofficial WhatsApp Web automation. Never send promotional messages to people who have not opted in.

## API starter endpoints
- `GET /api/health`
- `GET /api/config`
