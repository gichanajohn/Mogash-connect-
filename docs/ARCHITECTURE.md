# Architecture & Project Structure

Theophilux Connect is a **100% client-side single-page application (SPA)** built with Vite, React 19, and TypeScript. There is no custom Node.js or Express server—all data, auth, realtime updates, and privileged workflows run directly through **Supabase** (PostgreSQL RPCs + RLS + Edge Functions).

## Tech Stack

- **UI & Styling:** React 19, Tailwind CSS v4 (`@tailwindcss/vite`), `motion/react` animations, `lucide-react` icons, `canvas-confetti`, `qrcode`
- **Routing:** `react-router-dom` v7 (`BrowserRouter`) with clean absolute paths and Cloudflare SPA fallback (`not_found_handling: "single-page-application"`)
- **Build & Tooling:** Vite 8 (`base: '/'`, output `dist/`), TypeScript (`tsc --noEmit`), Wrangler (`wrangler.jsonc`)
- **Backend Client:** `@supabase/supabase-js` v2 initialized in `src/lib/supabase.ts`

## Directory Map

```text
├── docs/                        # Whole-project documentation
├── public/
│   ├── _headers                 # Cloudflare security & caching headers
│   ├── manifest.webmanifest     # PWA manifest (standalone installable app)
│   ├── sw.js                    # Service worker (offline shell, caching, Web Push)
│   ├── apple-touch-icon.png
│   ├── icons/                   # App & notification icons (72, 192, 512, maskable)
│   └── assets/aistudio/         # Bundled static SQL scripts & game CSV datasets
├── src/
│   ├── App.tsx                  # Route tree, auth guards, lazy-loaded pages, global hosts
│   ├── main.tsx                 # App mount, legacy /#/path upgrade, SW registration
│   ├── index.css                # Tailwind v4 entrypoint & theme tokens
│   ├── components/              # Reusable UI, sheets, modals & feature widgets
│   │   ├── admin/               # StorageCard (R2 setup), SocialReelImporter
│   │   ├── caption-this/        # Caption This submit/vote/share/admin/leaderboards
│   │   ├── chat/                # Reactions, reply previews, shared posts, typing, voice
│   │   ├── dating/              # Lounge deck, cards, dossier & affinity ring
│   │   ├── games/               # Shared LogoMaskOverlay (opaque crest/brand masking)
│   │   ├── music/               # Music picker, clip trimmer, chips & sound sheet
│   │   ├── signup/              # 5-step onboarding wizard components
│   │   ├── stories/             # Story creator, close friends, highlights, polls, viewers
│   │   └── super/               # KnockoutBracketView & SuperVaultTab
│   ├── hooks/                   # Feature hooks (auth, feed, dating, chat, XP, wallet, push)
│   ├── lib/                     # Supabase client, game engines, datasets, media upload, config
│   └── pages/                   # Route-level pages (Home, Reels, Chats, Games, Dating, Admin)
│       ├── admin/               # AdminPanel tabs (Dashboard, Users, Content, Reports, Seed, Log)
│       ├── challenges/          # ForMe & Sent challenge tabs
│       ├── dating/              # Setup, Discover, Matches, MyDatingProfile, Safety
│       ├── games/               # All 11 playable games & Super Tournament
│       └── legal/               # Terms, Privacy, Guidelines, Dating Rules, Safety, Support, Music Terms
├── supabase/
│   ├── functions/
│   │   ├── push-notify/         # Deno Edge Function: dispatches Web Push (VAPID)
│   │   └── r2-media/            # Deno Edge Function: signs & serves Cloudflare R2 media
│   └── migrations/              # Ordered PostgreSQL schema, RLS, RPCs & triggers
├── wrangler.jsonc               # Cloudflare Workers Static Assets configuration
├── vite.config.ts               # Vite config (base '/', port 3000 dev, asset copy plugin)
└── package.json                 # dev, build, preview, clean, lint scripts + dependencies
```

## App Shell & Routing Flow

- `src/App.tsx` wraps the app in `ErrorBoundary` → `ThemeProvider` → `ToastProvider` → `AuthProvider` → `BrowserRouter`.
- Almost every page is lazy-loaded via `React.lazy()` + `Suspense` for fast mobile load times.
- Global overlays mounted inside `AppRoutes` for signed-in users: `OfflineBanner`, `InstallPrompt`, `BadgeSync`, `NotificationGateModal`, `DailyRewardHost`, `WelcomeTour`, `WhatsNewModal`, and `ApprovalCelebration`.
- `src/main.tsx` automatically upgrades any legacy `/#/path` links to clean browser paths (without interfering with Supabase auth hash callbacks) and registers `/sw.js` in production builds only.

## Supabase Client & Configuration

`src/lib/supabase.ts` initializes the browser Supabase client from `import.meta.env.VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` with fallback defaults so Cloudflare builds work cleanly without requiring environment variables. It also guards `isSupabaseConfigured` to reject empty values, `PASTE` placeholders, and any `sb_secret` / `service_role` keys.

## Performance, Caching & PWA

- **Offline & App Shell (`public/sw.js`):** Network-first for HTML navigation (with friendly offline fallback card) and stale-while-revalidate caching for static assets and Google Fonts. Supabase API requests are never intercepted or cached.
- **Data Saver (`src/lib/config.ts`, `src/hooks/useDataSaver.ts`):** Persists `tc_data_saver_v1` in `localStorage` to reduce media usage on mobile bundles.
- **Web Push:** Supports background OS notifications (`push`, `notificationclick`, `pushsubscriptionchange`) and app-icon unread badges (`navigator.setAppBadge`).
- **Share Links & QR Codes (`src/lib/cache.ts`):** `buildAppShareUrl(path)` always builds clean absolute links using `window.location.origin`.
- **Vite Asset Copy Plugin (`vite.config.ts`):** Copies `src/assets/` into `dist/src/assets/` during `vite build` so root-relative asset paths remain valid in production.

## Local Storage Keys

Defined across `src/lib/config.ts` and game modules:
- `tc_data_saver_v1` — Data Saver toggle
- `tc_visit_count_v1` / `tc_visit_counted_session_v1` — PWA install prompt gating
- `tc_install_prompt_dismissed_v1` — install prompt dismissal
- `tc_pending_referral_v1` — referral username captured from `?ref=`
- `tc_welcome_tour_pending_v1` / `tc_welcome_tour_done_v1` — onboarding tour state
- `tc_last_seen_version_v1` — What's New modal versioning
- Persistent FIFO anti-repeat question history in `localStorage` for Guess Arena / Super Tournament (up to 1,000 IDs).
