# Exchange Platform — foundation

A responsive React + Vite frontend foundation for a configurable digital-asset platform.

> **Important:** this repository currently contains a UI foundation and sample market data only. It does not execute trades or process real deposits, withdrawals, custody, balances, or settlements. Do not accept customer funds or represent demo values as live market data.

## Stack

- React + Vite frontend
- Supabase Auth + Postgres (RLS-enabled starter migration)
- Cloudinary image delivery and unsigned image uploads
- Cloudflare Pages hosting from GitHub

## Run locally

1. Install Node.js (current LTS).
2. Copy `.env.example` to `.env.local`.
3. Fill in the public Supabase and Cloudinary values described below.
4. Run:

```bash
npm install
npm run dev
```

Build check:

```bash
npm run build
```

## Environment variables

| Variable | Where to get it | Used for |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase project Connect dialog | Project API URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Settings → API Keys | Browser-safe Supabase key |
| `VITE_CLOUDINARY_CLOUD_NAME` | Cloudinary Console | Image upload endpoint |
| `VITE_CLOUDINARY_UPLOAD_PRESET` | Cloudinary Settings → Upload → Upload presets | Restricted unsigned image upload |
| `VITE_BRAND_NAME` | Choose your brand | Header/footer brand |
| `VITE_BRAND_TAGLINE` | Choose your tagline | Brand subtitle |

Only browser-safe values belong in variables prefixed with `VITE_`. **Never** put a Supabase secret/service-role key, database password, Cloudinary API secret, or private signing secret in this repository or a browser variable. Use server-side secrets in a trusted backend/Edge Function.

## Supabase setup

1. Create or select a Supabase project.
2. Open SQL Editor and run `supabase/migrations/202612090001_initial_schema.sql`.
3. Copy the Project URL and publishable key into `.env.local`.
4. In Authentication → URL Configuration, add your local URL and deployed Pages URL to the allowed redirect URLs when auth screens are implemented.
5. Keep Row Level Security enabled. Review every policy before adding private financial or trading tables.

The migration creates profiles, public site settings, banners, enabled trading pairs, announcements, and private user activity. It deliberately does not create wallet ledgers, deposit/withdrawal processing, or trade execution.

## Cloudinary setup

1. Open Cloudinary Console → Settings → Upload.
2. Create a dedicated unsigned upload preset for this app.
3. Restrict it to images, allowed formats, maximum file size, and a dedicated folder (for example `exchange-assets`).
4. Set the preset name and cloud name in the environment variables.
5. Use `uploadImage(file)` from `src/lib/cloudinary.js`.

Unsigned presets are public upload endpoints. Restrict them carefully; never expose the Cloudinary API secret in frontend code. For sensitive/private user documents, use a signed upload flow through a trusted backend instead.

## Cloudflare Pages setup

Create a Pages project and connect this GitHub repository:

- Framework preset: **Vite**
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: `/`
- Production branch: `main`

Add the same `VITE_*` variables under Pages → Settings → Variables and Secrets, then trigger a new deployment after changing them.

## Suggested next implementation stages

1. Finalize brand name, logo, colors, and navigation.
2. Implement Supabase sign-up/sign-in, password reset, and account profile.
3. Build admin-only content management for banners, announcements, and market-pair visibility.
4. Integrate a legitimate market-data provider and clearly label delayed/live data.
5. Design a ledger-first wallet model and audited transaction workflows only after legal, custody, security, and payment-provider review.
6. Add real order execution only through an appropriately licensed/authorized exchange or broker integration, with independent security review.

Never treat a browser-calculated balance as authoritative. Financial balances and state transitions must be calculated and recorded server-side with immutable ledger entries, idempotency, authorization, and audit trails.
