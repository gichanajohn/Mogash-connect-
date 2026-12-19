# Theophilux Connect

A mobile-first social, gaming, tournament, and community platform (v2.0.0) built as a pure client-side React + Vite + TypeScript single-page app powered by Supabase and hosted on Cloudflare Workers Static Assets.

## Full Project Documentation

Read the complete docs directly inside the repository (no zip needed):

- **[Documentation Home](./docs/README.md)**
- **[Architecture & Project Structure](./docs/ARCHITECTURE.md)**
- **[Features & Routes](./docs/FEATURES.md)**
- **[Database & Backend (Supabase)](./docs/DATABASE_AND_BACKEND.md)**
- **[Deployment & Hosting](./docs/DEPLOYMENT.md)**

## Quick Start

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # TypeScript check
npm run build    # Production build -> dist/
```

## Deploy to Cloudflare (Workers Static Assets)

```bash
npx wrangler login
npx wrangler deploy
```

See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for Supabase Auth redirects, Cloudflare R2 CORS, and PWA verification.
