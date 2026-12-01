# Changelog

Versions follow `MAJOR.MINOR.PATCH`, with `-alpha.N` while the game is in private
and public alpha. Each release is a git tag (`v0.1.0-alpha.1`, …). Database
migrations only move forward; every release lists the newest migration so you
know which backups it can restore.

## Unreleased

Newest migration: `0034_medium_ranking.sql` (realm config v14).

### Added

- **Rarity counts the medium**: new realms rank each character 30% by overall
  favourites, 30% by its rank within its medium (Anime, Manga, Manhwa, Light
  Novel, …), 40% within its series, plus the main-cast bonus. The favourites of
  manhwa and light novels, which have far fewer fans on MyAnimeList and AniList
  than hit anime, can now reach epic and legendary. Characters without a medium
  rank exactly as before.
- **Rank by medium for existing realms**: Administration → Rarity → **Rank by
  medium** reviews and applies the same ranking to a realm created earlier. It
  only raises tiers (no card loses value), lists every change first, ranks
  characters added later the same way, and can be turned off again. Each change
  is journaled and checked on restore (migration 0034).
- **Undo a recycling**: in the opening results, every recycled card has an
  **Undo** button for 15 minutes. The card comes back and you pay back exactly
  the gems recycling gave you. It doesn't work if someone has pulled the
  character since or the gems are gone. Recorded like an admin restore, so it
  shows in Player collections and backups check it; no migration.
- **Whole series in the collection**: opening a series from Collection →
  Series shows your cards of it and, greyed out, the characters you're missing,
  each with "Owned by <player>" (opens their profile) or "Unclaimed". **All
  cards** goes back.
- **Live pulls go further back**: the row on the Packs page keeps its six cards
  (four on tablets, three on phones, now one row there too) and gains round
  newer/older buttons at its sides. They appear when you hover the row or
  reach them with the keyboard (always on touch screens, where you can also
  swipe); there is no scrollbar. Older pulls load 12 at a time as you go back,
  so the regular update check stays as small as before, and new pulls arriving
  while you look further back don't move the row.
- **"Owned by" names the player**: where a character belongs to someone else
  (Live pulls, the character glossary, your wishlist and the wishlist picker),
  it now says **Owned by** and their name instead of "Owned by another
  collector". In the glossary and on wishlist cards the name opens their
  profile. Players without a Discord name show as "Player" and the start of
  their trade ID, as on profiles.
- **100 levels instead of 5**: the default level curve goes up to level 100
  (25,990 XP, about 2,600 new characters at 10 XP each); the step grows by 10
  XP every two levels. Realms still on the original five levels get it on
  update (migration 0033, realm config v14), and players get the level their XP
  already earned, since XP kept counting at the old cap. The first five levels
  are unchanged, so nobody loses a level; realms with their own levels keep
  them.
- **More than one admin per realm**: Administration → Players & access →
  **Realm admins** lists a realm's admins; any admin can make another member an
  admin (search by name or trade ID) or remove one again, and can step down. The
  realm's creator always stays an admin. The server checks every change; no
  migration (roles are already part of memberships and backups).
- **Player profiles** (migration 0032): a page per player and realm with their
  name and picture, level, owned ranks, collection statistics and a showcase of
  up to six pinned cards (or their six most valuable). Players add a short
  text, pick one of six page colours and can choose to show their wishlist.
  Your profile picture at the top right opens your own page (the arrow next to
  it opens the account menu). **Players** (on your profile page and in the
  account menu) is a searchable directory and
  leaderboard. On another player's page you see which of their cards you wish
  for, can browse their collection and **Propose a trade** in one click.
  Members of the realm only; gems are never shown. Part of player archives and
  backups.
- **Recycle several cards from the collection**: **Recycle several** turns the
  Recycle buttons into Select buttons; pick cards or filter (rarity, series,
  name) and **Select all shown**, then confirm once. Sent in retry-safe batches
  of 50; a dropped connection is resumed with **Retry recycling** without paying
  twice.
- **Recycling safeguard** (Game rules → Collection → Recycling, on by default
  and for existing realms): epic and legendary cards need a second click to
  recycle and are left out of every bulk recycling. The server enforces it.
  Realm config v13, migration 0031.
- **Free gems sooner with ranks**: Sapphire and Emerald shorten the free gem
  claim wait (with gem claims every 6 hours: Sapphire 18 / 36 / 54 / 72 minutes,
  Emerald 18 / 36 / 72 / 108 minutes; half the wait at the top of both). The
  countdown, the claim and its receipt use each player's own interval.
- **Collector ranks fitted to the realm's rules**: recommended ranks count costs
  in packs and make each perk a share of what it improves (pack price, gem claim
  interval, opening cooldown, a common card's value), so a 6-hour wait is cut by
  minutes, not seconds. **Fit ranks to these rules** under Game rules → Collector ranks
  applies them to an existing realm and keeps every level a player already
  bought. In the new-realm wizard the ranks follow the rules as you change them.
  The rules summary lists each track's top-level perks.
- A browser tab icon (the spark logo) and a home-screen icon for phones.
- **Ready-made Docker image** `ghcr.io/skyysign/bakufu` for Intel/AMD and ARM
  (for example a Raspberry Pi): CI publishes it after the checks pass (`latest`
  follows `main`, version tags get their own tag). `docker compose up -d` now
  downloads it instead of building from source; `--build` still builds locally.
  `BAKUFU_IMAGE` in `.env` pins a version.
- Ready for a public repository: README banner, `SECURITY.md` (private
  vulnerability reports) and `CONTRIBUTING.md`.
- **Trades redesigned**: New trade → pick a player → choose what you give and
  what you want from their collection (cards and gems, with values) → Send
  offer. They Accept (completes at once), Counter-offer (both sides) or
  Decline. Open trades are grouped into "Waiting for you" and "Waiting for
  them". Asking for a card never locks it. Older pending trades keep their
  rules until they end.
- **Series in the collection**: a Series view shows each started series with
  owned / total, how many are still in packs, and opens that series' cards.
- **Medium packs**: every imported series is tagged Anime, Manga, Manhwa,
  Manhua, Donghua, Light Novel, Web Anime or Anime Film; new realms get a pack
  per medium. "Tag series by medium" tags realms imported earlier.
- **Recycle from the opening window**: every card in the opening results has a
  Recycle button, plus "Recycle all common/uncommon/rare" for openings with two
  or more of a tier (one confirmation, one all-or-nothing batch, retry-safe).
- **More kinds of series**: MyAnimeList rosters can walk manhwa, manhua, web
  anime (ONA, where MyAnimeList lists most donghua), anime films and light novels
  next to TV anime and manga; AniList adds donghua, manhwa, manhua and light
  novels by country of origin and format. These works get a Manhwa, Manhua,
  Donghua, Web Anime, Anime Film or Light Novel category for packs.
- **Up to 100 characters per series** in the wizard and in character lookups
  (AniList loads them 25 per request).
- **Grow the roster** (Administration → Characters, MyAnimeList realms): the
  wizard's popular-roster slider for an existing realm; adds only characters the
  realm doesn't have, including more of a long series' cast.
- **Remove characters** (Administration → Characters): one by one or every
  character without a picture at once, with a review. Owners get their card's
  recycle value back; cards on the market or in a trade are skipped. Adding a
  character again brings it back.
- **Fame floors**: MyAnimeList/AniList characters with enough favourites are at
  least rare (10,000), epic (30,000) or legendary (100,000), whatever the rest of
  the roster looks like. New realms use them; existing realms keep their tiers
  until an admin applies floors.
- **Administration → Rarity**: edit the floors, review every tier change (counts,
  changed characters, owned cards) and apply them; set one character's tier by
  hand or return it to automatic; see recent rarity changes. Realm admins only,
  retry-safe, journaled and included in backups with a restore check.
- Free hosting guide for **Vercel + Neon** (`docs/deployment/vercel-neon.md`):
  Discord sign-in stays the main login, `/bakufu` slash commands are off.
- Large uploads (rosters, sounds) are gzip-compressed by the browser; the server
  unpacks them under the same size cap. Fits Vercel's 4.5 MB request limit.
- `DATABASE_POOL_MAX` sets the database connections per server process (use 3
  with Neon's pooled connection); idle connections close after 10 seconds.
- API requests may run up to 60 seconds on hosts that limit request time.
- `pnpm discord:commands remove` removes `/bakufu` (and the old `/atlas`) from a
  server.

### Changed

- The other player's cards in a trade are listed newest first, like your own.
- **Lighter on the server**: the server keeps each realm's character list in
  memory and asked PostgreSQL on every request whether it was still current
  by hashing every character. It now compares row versions instead, about
  1.5 ms instead of 20 ms for 3,000 characters. On such a realm a page load
  takes about 19 ms instead of 35, Live pulls 11 instead of 27, a profile 8
  instead of 24, opening 10 packs 17 instead of 33 and recycling 10 instead
  of 27 (measured locally).
- **Lighter pages for players**: only the Administration page includes the
  admin code (settings, characters, packs, …), so every other page downloads
  about 215 KB of compressed JavaScript instead of 254 KB after an update.
  The game screen is split into one file per screen (packs, collection,
  ranks, account, sign-in) instead of one 1,560-line component; nothing looks
  or behaves differently (all screens compared before and after).
- **Less memory for the website container**: the image starts Next.js
  directly instead of through `pnpm start`, whose two wrapper processes used
  about 170 MB (measured locally: about 112 MB instead of about 320 MB in
  total). `docker stop` now reaches Next.js directly, which shuts down on it
  instead of depending on pnpm to pass the signal on. Migrations, backups and
  the workers still run through pnpm; nothing to change in `compose.yaml`.
- Code cleanup without visible changes: every admin-only action uses one
  shared realm-admin check, every card that changes hands goes through one
  helper that also writes its ownership history, and the old collector rank
  screen (unused for a while) plus a few unused constants are gone. The rank
  rules in Administration now describe perks with the same words as the
  Ranks page ("20 gems off every pack", "+4 recycling gems").
- The collection remembers the sort you chose (in this browser) instead of
  always starting with "Recently collected".
- The Ranks page shows cooldown cuts in minutes and hours ("1 h 12 min less
  cooldown") instead of seconds.
- The ranks' opening-cooldown cut is now labelled "less opening cooldown"; new
  realms without an opening cooldown get no opening-cooldown cut (it did
  nothing there). The other default rank values are unchanged.
- New realms get ten packs by default: nine category packs (was ten) plus All
  Characters. The automatic selection no longer picks Adventure (Grand Voyage),
  which mostly repeats Action and Fantasy; it can still be chosen by hand or
  added later. Existing realms keep their packs.
- The collection sort reads "Sort: Newest first / Rarest first / …".
- The recycling confirmation for epic and legendary cards is a compact
  "Confirm +N" with a ✕ to cancel, in the place of the Recycle button.
- Sellers on the market link to their profile.
- **Self-hosting guide rewritten around Discord sign-in**
  (`docs/deployment/quickstart.md`): Docker, Discord application, start, sign
  in as admin, invite players, everyday commands, backups and troubleshooting;
  local accounts are the fallback. The HTTPS guide creates the admin through
  Discord too. Docs no longer carry internal "Milestone" labels, and the
  specification's development log became a short roadmap. The join page shows
  the site name instead of "Card Engine".
- **Database transfer** cut drastically (Neon Free allows 5 GB a month, which
  busy realms used up within weeks). Each web server keeps a copy of a realm's
  roster and asks PostgreSQL only for a fingerprint of it, inside the same
  transaction, so results are exactly as before. Measured for a 3,000-character
  realm: a page view (also after every action) moves about 60 KB instead of
  1.4 MB, a 10-pack opening about 13 KB instead of 1 MB, and the 15-second
  Live pulls check a few hundred bytes instead of about 330 KB (it downloads the
  feed only when a new big pull appears). Game rules previews are hashed by
  PostgreSQL instead of downloading the realm. A new test keeps these budgets.
- Free-tier warnings: the realm wizard and Grow the roster note that rosters
  above about 5,000 characters use up free hosting (Vercel + Neon) faster; the
  Vercel + Neon guide explains every limit, how to check usage and what a paused
  database looks like; the "temporarily unavailable" page mentions monthly
  limits; `pnpm backup`/`restore` explain resource-limit errors (codes 53xxx).
- A single-pack opening result shows the card almost as large as during the
  reveal (with room for the Recycle button) instead of the small gallery size.
- "Remove characters" is now "Remove characters without a picture", with
  "Remove one character" below it.
- `pnpm backup` and `pnpm restore` say what went wrong (passphrase too short or
  not matching, file exists, folder not shared with Docker, empty or outdated
  database, login refused, host unreachable) instead of one generic message;
  they never print raw error text. An empty line at a hidden passphrase prompt
  is ignored.
- Realm creation and character additions apply fame floors, and the creation
  preview shows the resulting tier counts. The Game rules form can no longer
  change floors (use Rarity, which re-tiers with them). The operator economy
  preset leaves floored and manually tiered characters alone.
- Shorter README (features, quick start, hosting, docs index); the detailed
  status moved to `docs/implementation-status.md` and the product spec to
  `docs/specification.md`.
- Live pulls stop checking for new pulls after 5 minutes without input and
  resume on the next click or key press, so an open tab doesn't keep a
  sleeping database awake.

### Fixed

- Browsers cache the website's script and font files again. Every response
  was marked "never store", so each page load downloaded every file again
  (one of them about 350 KB). Now only pages and the API are never stored;
  build files, whose names change with every release, are cached for a year.
- The production Content Security Policy no longer allows `eval` (only
  development needs it).
- A rank perk that shortens the opening cooldown is no longer listed while the
  realm has no opening cooldown.
- Typing a gem amount in a trade offer no longer shows a leading 0 ("0500"):
  the field starts empty.
- Next.js 16.4.6 instead of 16.4.3, which had 7 known moderate security
  advisories (in features Bakufu does not use, as far as we can tell: `use
  cache`, the edge runtime, the image optimizer, forwarded responses). The
  production dependencies now have no known advisories.
- The backup guide still named schema 0030 and 34 backed-up tables; it is
  0033 and 40.
- The character glossary and the character removal review stay fast right
  after a big import (a new realm, Grow the roster). Until PostgreSQL refreshed
  its statistics, the first glossary page could take most of a second on a
  3,000-character realm because every character was compared with every owned
  card; each character now looks up its card through the index (about 14 ms).
- The roster size slider's labels (100, 1,000, 10,000, …) now sit where the
  handle is for those sizes, and the slider fill ends at the handle.

### Removed

- The Cloudflare quick tunnel test (`docs/deployment/public-test.md`,
  `scripts/public-test.ps1`) and the tunnel-based Discord playtest guide. Host
  with Docker and HTTPS (`docs/deployment/https.md`) or Vercel + Neon; Discord
  commands are set up as in `docs/deployment/discord-gameplay.md`.
- `docs/implementation-report.md` (a 3,500-line development log; it stays in the
  git history). What works is in `docs/implementation-status.md`.
- "Add artwork to existing characters" and its `/api/realm-characters/artwork`
  endpoints: characters keep the artwork reference they were imported with.
- The Wikidata importer and its `/api/catalog/wikidata` endpoint (no longer
  offered in the realm wizard since the MyAnimeList and AniList rosters).

### Ideas

- A guided setup (installer or admin GUI) for self-hosters instead of working
  from the source code.

## 0.1.0-alpha.1 — 2026-11-08 (private preview)

First tracked version of Bakufu. Newest migration: `0027_admin_collections`.

### Added

- **Player collections** for realm admins (Administration → Player collections):
  look up a member's cards, wallet and recent losses; restore a recycled card
  (optionally taking the recycling gems back), return a card to an earlier owner,
  and add or remove gems. Every action needs a reason and is audited, idempotent
  and included in backups.
- Card inspection replays the card's opening reveal (tier effect and arrival).
- Live pulls open the full card inspector: character value, recycling estimate,
  popularity, collector demand and who owns the card now.
- Rarity by **standing** for new five-tier rosters: overall popularity, rank
  inside the character's own series and main-cast role. Main characters and each
  series' favourite are never common. Wider bands: 0.5% legendary, 2.5% epic,
  9% rare, 28% uncommon.
- CI workflow (lint, typecheck, unit, integration, build; browser suite on demand).

### Changed

- Default draw chances 65 / 26 / 7 / 1.7 / 0.3% (were 80 / 17 / 2.7 / 0.29 /
  0.01%). Existing realms keep their odds until an admin applies **Game rules →
  Collection → Use recommended values**.

### Earlier work (before version tracking)

Realms with unique ownership, packs and 1/5/10 bundles, recycling, trading,
market, wishlists, collector ranks and rank tracks, gem claims, Discord sign-in
and the `/bakufu` command, MyAnimeList and AniList roster preparation with
waifu/husbando detection, reveal sounds per tier and character, encrypted
backups with restore checks, and player exports. See `docs/implementation-status.md`.
