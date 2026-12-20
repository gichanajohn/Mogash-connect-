# Deployment & Hosting

## 1. Cloudflare Workers + Static Assets (Current Setup)

This project is pre-configured for **Cloudflare Workers** via:
- `wrangler.jsonc` — routes `/api/*` through `worker/index.ts` and serves `./dist` with `"not_found_handling": "single-page-application"` so refreshing any route works seamlessly.
- `public/_headers` — sets security headers (`nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy`), immutable caching for `/assets/*`, and `no-cache` for `/sw.js` and `/manifest.webmanifest`.

### Deploy Steps

```bash
npm install
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Produces ./dist
npx wrangler login
npx wrangler secret put METERED_DOMAIN
npx wrangler secret put METERED_SECRET_KEY
npx wrangler deploy
```

> **Note on Supabase Keys:** `src/lib/supabase.ts` contains the public Project URL and `sb_publishable_` key as defaults, so deployment works without configuring Cloudflare environment variables. You can still override them via `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. **Never** put `sb_secret` or `service_role` keys in client code or frontend env vars.

### Metered TURN Relay Secrets (WebRTC Live Tournament Cams)

Never use `VITE_*` variables for Metered TURN credentials. Configure these server-only secrets in **any** of your active runtimes (`server.ts`, Cloudflare Worker secrets, or Supabase Edge Function `turn-credentials`):

- `METERED_DOMAIN` — Your Metered app domain (e.g. `your-app.metered.live`)
- `METERED_SECRET_KEY` — Metered secret key (mints temporary auto-expiring TURN credentials per signed-in session; or set `METERED_API_KEY` instead if using a scoped TURN API key server-side)
- `TURN_CREDENTIAL_TTL_SEC` — Optional lifetime in seconds (default `3600`)

## 2. Post-Deploy Checklist

1. **Supabase Auth Redirect URLs:**
   Open **Supabase → Authentication → URL Configuration** and add your live domain (e.g. `https://theophilux-connect.<your-subdomain>.workers.dev`) to **Site URL** and **Redirect URLs** (`https://.../**`).
2. **Cloudflare R2 CORS Policy:**
   Allow `PUT`, `GET`, `HEAD` with `AllowedHeaders: ["Content-Type"]` and `ExposeHeaders: ["ETag"]` from your live domain origin so browser media uploads succeed.
3. **Verify PWA Install:**
   Open the live HTTPS URL on Android Chrome / iOS Safari and verify `/manifest.webmanifest` and `/sw.js` load with `Cache-Control: no-cache` and the app installs cleanly to the home screen.

## 3. Local Development

```bash
npm install
npm run dev      # Express + Vite server on http://0.0.0.0:3000
npm run start    # Production Node server serving dist/ + /api/turn-credentials
npm run preview  # Preview the production dist/ build locally
npm run clean    # Remove dist/
```

## 4. Packaging as an Android APK (Outside This Web Repo)

Because this codebase is a web SPA, generating a standalone `.apk` requires the Android SDK/Gradle toolchain:
- **Option A (Keep every feature as-is):** Add **Capacitor** (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`) to wrap `dist/`, then build the `.apk` using Android Studio or a GitHub Actions workflow.
- **Option B (True native Android):** Build a Kotlin + Jetpack Compose app connected to the same Supabase project so all existing users, posts, chats, Lounge profiles, and tournaments carry over automatically.
