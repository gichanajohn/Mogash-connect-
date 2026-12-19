# Features & Routes

Every route is protected with `RequireAuth` unless marked **Public** or **RedirectIfAuth**.

## 1. Authentication, Onboarding & Legal

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | RedirectIfAuth | Welcome landing page (captures `?ref=` referrals) |
| `/login` | RedirectIfAuth | Sign in & password recovery |
| `/signup` | Public | 5-step onboarding wizard (`SignUpStep1Account` → `SignUpStep5Contacts`) |
| `/terms`, `/privacy`, `/guidelines`, `/dating-rules`, `/safety-tips`, `/support`, `/music-terms` | Public | Legal policies, Kenyan Data Protection Act, 2019 controls & support |

## 2. Social Feed, Discovery, Stories & Reels

| Route | Purpose |
| --- | --- |
| `/home` | Main feed, Stories row, Highlights, Live Super Tournament banner, likes/comments/shares |
| `/explore`, `/search` | Discover posts, users, hashtags & trending content |
| `/hashtag/:tag` | Filtered feed by hashtag |
| `/post/:postId` | Full post view with comments, mentions & share sheet |
| `/add` | Create posts with media carousel uploads & attached music clips |
| `/reels` | Full-screen vertical video reels with sound/music & external social embeds |
| `/story-archive` | Past stories, highlights editor & story viewer analytics |
| `/people` | Member directory & follow discovery |
| `/profile`, `/profile/:userId` | User profile, avatar rings, custom titles, highlights, QR share card & follower controls |
| `/follow-requests` | Accept/decline requests for private accounts |
| `/notifications` | Activity feed & Web Push preferences |
| `/settings` | Theme, Data Saver, privacy, push settings & JSON **Download My Data** export |

## 3. Messaging & Communities

| Route | Purpose |
| --- | --- |
| `/chats` | DM & group conversation inbox |
| `/chats/:conversationId` | Live chat room with replies, emoji reactions, typing indicator, voice notes, shared posts & dating icebreakers |
| `/classes`, `/classes/:classId` | Campus/interest classes & community feeds |

## 4. Challenges, XP, Gems & Shop

| Route | Purpose |
| --- | --- |
| `/challenges` | Hub with Challenges (`ForMe` / `Sent`), Games tab & Leaderboard tab |
| `/games` | Redirects to `/challenges?tab=games` |
| `/leaderboard` | Redirects to `/challenges?tab=leaderboard` |
| `/shop` | Spend earned Gems on cosmetic profile styles, rings & titles |
| `/gem-history` | Ledger of earned and spent Gems |

## 5. Theophilux Lounge (Dating)

Route: `/dating` (sub-views in `src/pages/dating/` and `src/components/dating/`).

- Rebuilt as **Theophilux Lounge** — an open directory where any member can browse and meet all other members without rigid matching gates.
- Supports **waves** (with optional notes & accept/decline responses), **favorites**, **affinity scores** (`src/lib/loungeAffinity.ts`), member dossiers, direct Lounge chat launcher, safety center, and in-chat dating icebreakers (`DatingIcebreakerSheet`).

## 6. Games Suite (11 Games)

| Route | Game |
| --- | --- |
| `/games/super-tournament` | Live multiplayer knockout tournament (2–48 players) |
| `/games/guess-arena` | Multi-category visual/trivia guess arena with opaque logo masking |
| `/games/guess-footballer` | Footballer guessing challenge powered by 1,000+ player CSV dataset |
| `/games/caption-this` | Community caption contests with voting, achievements, leaderboards & admin moderation |
| `/games/sheng-quiz` | Kenyan Sheng quiz backed by 1,000+ Sheng words CSV dataset |
| `/games/emoji-guess` | Emoji puzzle guessing game |
| `/games/trivia-master` | General & Kenyan trivia |
| `/games/truth-or-dare` | Social Truth or Dare prompts & friend dares |
| `/games/would-you-rather` | Interactive Would You Rather choices |
| `/games/never-have-i-ever` | Group Never Have I Ever prompts |
| `/games/tap-battle` | Fast-reaction tap battle mini-game |

### Super Tournament Highlights

- **Player Limits:** `2` minimum up to `48` maximum (`[2, 4, 8, 12, 16, 24, 32, 48]`).
- **Auto-progression & Fairness:** Automatic round start inside the room, 5s polling fallback, automatic elimination + spectator mode after exiting/forfeiting, strict gender/group-matched answer choices, 1,000-item FIFO anti-repeat history, and shared opaque `LogoMaskOverlay` masking so logo/brand clues aren't accidentally leaked.
- **Moderation & Co-Host Controls:** Owner + up to **1 appointed Co-Host (mini-admin)** can start countdowns, add members from the searchable directory, remove/kick players, and delete tournaments (with confirmation modals).
- **Gem & Point Rewards:** Champion `+500 pts / +40 💎`, Finalist `+250 pts / +20 💎`, Semi-Final `+120 pts / +10 💎`, plus cosmetic perks in `SuperVaultTab`.
- **Resilient Error Handling:** `getSupabaseErrorMessage()` extracts real Supabase PostgrestError details, and the Start button displays the live ready count.

## 7. Founder Admin Panel

Route: `/admin` (access enforced server-side via `is_admin()` / `is_founder_email()` in PostgreSQL).

- **Dashboard (`Dashboard.tsx`):** App-wide stats, Founder SQL quick tools & R2 `StorageCard`.
- **Users (`Users.tsx`):** Search users, verify, ban/unban, adjust XP/Gems, set profile styles, clear profiles, remove dating profiles, delete accounts.
- **Content (`Content.tsx`):** Manage posts (pin, toggle comments, edit captions, delete), stories, classes & challenges; import social reels.
- **Reports (`Reports.tsx`):** Review and resolve open user reports.
- **Community (`Community.tsx`):** Broadcast notifications & manage community settings.
- **Seed Users (`SeedUsers.tsx`):** Manage optional Kenyan seed account SQL script.
- **Log (`Log.tsx`):** Full audit trail from `public.admin_logs`.
