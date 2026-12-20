# Database & Backend (Supabase)

Theophilux Connect uses **Supabase** (PostgreSQL, Auth, Realtime, Storage, and Deno Edge Functions) with Row Level Security (RLS) and `SECURITY DEFINER` RPCs for privileged operations.

## Migrations & Recommended Run Order

All migration scripts live in `supabase/migrations/` and are written to be safe/idempotent where noted:

1. `20261215_caption_this.sql` — Caption This contests, voting, achievements, ledger, moderation & leaderboards
2. `20261218_fix_comments_upload_rls.sql` — Comment & upload RLS policy fixes
3. `20261218_founder_super_admin.sql` — Founder / Admin RBAC helpers, `admin_logs`, and all `admin_*` RPCs
4. `20261218_guess_arena.sql` — `guess_scores` table & category/overall leaderboards
5. `20261218_push_notifications.sql` — `push_subscriptions`, `push_dispatch_config`, and triggers for notifications, messages, tournaments & dating matches
6. `20261218_super_tournament.sql` — Core tournament tables, lobby, scoring, perks & leaderboard
7. `20261218_super_tournament_v2.sql` — Gem prize payouts (`_award_super_gems`) & updated round advancement
8. `20261219_dating_open_lounge.sql` — Open Lounge directory, waves & favorites (drops old `open_lounge_directory(integer)` signature before recreating)
9. `20261219_super_tournament_v3.sql` — 2–48 player limits, forfeit RPC, built-in `gen_random_uuid()` round seeds (no `pgcrypto` schema dependency)
10. `20261219_super_tournament_moderation.sql` — `moderator_id` Co-Host slot, `_is_super_tournament_admin`, add/remove players, delete tournament & updated `start_super_tournament`

> **Tip:** Run `20261219_super_tournament_v3.sql` and `20261219_super_tournament_moderation.sql` after `v1`/`v2` so `start_super_tournament` and `advance_super_tournament_state` both use built-in `gen_random_uuid()` instead of `gen_random_bytes()`.

## Key Tables by Module

- **Core Social:** `profiles`, posts/comments/likes/stories/highlights, conversations/messages, follows, classes, challenges, reports, notifications, wallets/gem transactions (managed by existing project base schema)
- **Admin:** `admin_logs`
- **Caption This:** `caption_admins`, `caption_pictures`, `caption_challenges`, `caption_submissions`, `caption_votes`, `caption_results`, `caption_point_ledger`, `caption_achievements`, `caption_user_achievements`, `caption_reports`, `caption_audit_logs`
- **Guess Arena:** `guess_scores`
- **Super Tournament:** `super_tournaments`, `super_tournament_players`, `super_tournament_rounds`, `user_super_progress`
- **Theophilux Lounge:** `lounge_waves`, `lounge_favorites`
- **Push Notifications:** `push_subscriptions`, `push_dispatch_config`

## Major RPC Functions

- **Theophilux Lounge:** `open_lounge_directory`, `open_lounge_chat`, `send_lounge_wave`, `my_lounge_waves`, `respond_lounge_wave`, `toggle_lounge_favorite`, `my_lounge_favorites`
- **Super Tournament:** `join_super_tournament`, `leave_super_tournament`, `start_super_tournament`, `advance_super_tournament_state`, `submit_super_round_score`, `forfeit_super_tournament_player`, `set_super_tournament_moderator`, `add_player_to_super_tournament`, `remove_player_from_super_tournament`, `delete_super_tournament`, `equip_super_perk`, `super_tournament_leaderboard`
- **Guess Arena:** `guess_leaderboard`, `guess_overall_leaderboard`
- **Caption This:** `caption_my_permissions`, `caption_get_challenges`, `caption_get_challenge_detail`, `caption_submit_caption`, `caption_cast_vote`, `caption_finalize_challenge`, `caption_get_leaderboards`, `caption_get_admin_dashboard`, `caption_upsert_challenge`, `caption_set_challenge_status`, `caption_delete_challenge`, `caption_report_submission`, `caption_moderate_submission`, `caption_resolve_report`, `caption_adjust_points`, `caption_manage_admin`
- **Push:** `save_push_subscription`, `remove_push_subscription`
- **Founder Admin:** `is_founder_email`, `is_admin`, `admin_stats`, `admin_find_user`, `admin_set_verified`, `admin_ban_user`, `admin_adjust_xp`, `admin_remove_xp`, `admin_adjust_gems`, `admin_set_profile_style`, `admin_clear_profile`, `admin_remove_dating`, `admin_delete_user`, `admin_list_posts`, `admin_pin_post`, `admin_toggle_post_comments`, `admin_edit_post_caption`, `admin_delete_post`, `admin_list_stories`, `admin_delete_story`, `admin_list_classes`, `admin_update_class`, `admin_delete_class`, `admin_list_challenges`, `admin_create_challenge`, `admin_delete_challenge`, `admin_broadcast_notification`, `admin_reports`, `admin_resolve_report`, `admin_log_list`

## Supabase Edge Functions

### 1. `supabase/functions/push-notify/index.ts`
Dispatches real background Web Push notifications using VAPID keys.
Required **Supabase Edge Function Secrets**:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (e.g. `mailto:you@domain.com`)
- `PUSH_WEBHOOK_SECRET`

### 2. `supabase/functions/r2-media/index.ts`
Issues signed uploads / manages media inside Cloudflare R2.
Required **Supabase Edge Function Secrets**:
- R2 account ID, access key, secret key, bucket name
- `R2_PUBLIC_BASE_URL` or `R2_PUBLIC_URL` (must be your public `https://pub-xxxx.r2.dev` or custom domain — **never** the private `r2.cloudflarestorage.com` S3 endpoint)

### 3. `supabase/functions/turn-credentials/index.ts`
Generates temporary Metered TURN credentials for authenticated tournament live camera streams (fallback when `/api/turn-credentials` is not running on Express or Cloudflare Workers).
Required **Supabase Edge Function Secrets**:
- `METERED_DOMAIN` (e.g. `your-app.metered.live`)
- `METERED_SECRET_KEY` (or `METERED_API_KEY`)
- `TURN_CREDENTIAL_TTL_SEC` (optional, default `3600`)

## Static Datasets (`public/assets/aistudio/`)

Used directly by games and optional admin seeding:
- `top_5_leagues_1000_players_0bec8da4.csv` — Guess Footballer / Guess Arena / Super Tournament
- `sheng_words_and_meanings_1000_a3993763.csv` — Sheng Quiz
- `emoji_guess_game_170_puzzles_9983bfde.csv` & `emoji_guess_game_200.csv` — Emoji Guess
- `seed_200_kenyan_users_complete.sql` — Optional Kenyan seed accounts
