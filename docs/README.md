# Theophilux Connect — Project Documentation

Complete technical and product documentation for **Theophilux Connect v2.0.0** — a mobile-first social, gaming, tournament, and community platform built for Gen Z in Kenya.

## Documentation Index

| Guide | What It Covers |
| --- | --- |
| [Architecture & Project Structure](./ARCHITECTURE.md) | Tech stack, folder layout, routing (`BrowserRouter`), hooks, state, PWA & service worker, caching & Data Saver |
| [Features & Routes](./FEATURES.md) | Every page, route, auth guard, social feed, reels, stories, messaging, classes, challenges, XP/Gems economy, Theophilux Lounge (Dating), all 11 games, Super Tournament, and Founder Admin Panel |
| [Database & Backend (Supabase)](./DATABASE_AND_BACKEND.md) | Migration order, tables, RPC functions, security/RLS & Founder Admin controls, Web Push & Cloudflare R2 Edge Functions |
| [Deployment & Hosting](./DEPLOYMENT.md) | Cloudflare Workers Static Assets (`wrangler.jsonc`, `public/_headers`), Supabase configuration, R2 CORS, PWA install, and Android APK packaging options |

## Quick Facts

- **App Name:** Theophilux Connect
- **Version:** `2.0.0`
- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router v7 (`BrowserRouter`), Framer Motion (`motion`), Lucide Icons
- **Backend / Database / Auth:** Supabase (PostgreSQL + Auth + Realtime + Storage + Edge Functions)
- **Media Storage:** Cloudflare R2 (via `r2-media` Supabase Edge Function)
- **Push Notifications:** Standard Web Push / VAPID (via `push-notify` Supabase Edge Function + `public/sw.js`)
- **Hosting:** Cloudflare Workers Static Assets (`dist/` via `wrangler.jsonc`)
- **Installable App:** Progressive Web App (`public/manifest.webmanifest` + `public/sw.js` + icons)
