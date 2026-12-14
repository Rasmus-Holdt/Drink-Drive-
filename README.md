# Drink & Drive?

**The answer is always walk.** Drink & Drive? is a multiplayer pub-golf game. A host opens a lobby, friends join with a 6-character code, the app builds a walking route through real venues, and everyone scores each hole on a live, shared leaderboard. Lowest score relative to par wins.

The game is built for walking between venues and never asks anyone to drive. Alcohol is never required: water, soda and mocktails score exactly the same, and the "Alcohol-free" venue mix sticks to cafés.

---

## Brand

The logo is a pint with a golf ball teed up on the foam and a driver crossed behind the glass, in a sticker style (lime outline, ink lines, hard drop shadow). It is generated from `assets/brand/build_logo.py`, and the same source produces the app icon, Android adaptive icon layers, splash and favicon. See `assets/brand/README.md`.

In the game, a birdie or better (net, so challenges and mulligans count) sets off a full-screen celebration for everyone in the lobby. The results screen hands out trophies (Sniper, On Fire, Clutch, Comeback, Challenge Boss, Hazard Magnet, Wooden Spoon) that are also part of the share text. They are all about how you played the course, never about how much anyone drank.

## Stack

| Layer | Choice |
| --- | --- |
| App | Expo SDK 58 · React Native 0.88 · Expo Router · TypeScript (strict) · React Compiler |
| Backend | Supabase: Auth (anonymous → email), Postgres + RLS, Realtime, Edge Functions |
| Maps | Google Places API (New) + Routes API (walking), proxied through Edge Functions · `react-native-maps` on device |

## Architecture

```
src/
  app/                      Expo Router screens
    index.tsx               Home (branding, create/join, premium, resume game)
    welcome.tsx             Name + colour (creates a guest account)
    join.tsx                Code entry with validation
    lobby/[id]/index.tsx    Lobby room: code, live players, kick, setup summary
    lobby/[id]/settings.tsx Host-only settings (holes, difficulty, route prefs, rules)
    lobby/[id]/route.tsx    Start point → Places search → route → review/swap → tee off
    game/[id].tsx           Live game: Play / Map / Board tabs, one-tap scoring
    results/[id].tsx        Winner, podium, leaderboard, scorecard, stats, share, rematch
    premium.tsx, profile.tsx   (profile: picture, name, colour, history)
  components/               UI kit, ScorePad, Scoreboard, GameMap (.tsx native / .web.tsx)
  lib/
    game/                   Pure game logic: par generation, scoring, challenges, route planning
    backend/                Backend interface + SupabaseBackend + DevBackend
    hooks/                  Session context, useLobby (realtime + coalesced refetch)
    billing.native.ts       RevenueCat purchases (billing.ts = web: unavailable)
    avatarPicker.ts         Pick → square-crop → 320 px JPEG for profile pictures
supabase/
  migrations/               Schema, RLS, SECURITY DEFINER RPCs, realtime publication
  functions/                places, walking-route, redeem-premium, sync-premium, revenuecat-webhook (Deno)
tests/                      Logic tests + full SQL/RLS test in PGlite
```

**Key decisions**

- **Every state change goes through a server RPC** (`create_lobby`, `join_lobby`, `kick_player`, `update_settings`, `set_route`, `start_game`, `submit_score`, `advance_hole`, `rematch`, …). Each one checks who is calling and whether the game is in the right phase. Tables are readable only by lobby members (RLS), and clients have no direct insert or update policies.
- **Realtime is used as a signal.** Clients subscribe to `postgres_changes` for their lobby and refetch one consistent snapshot (`get_lobby_state`). A coalescing loader keeps at most one request in flight, and a 15-second heartbeat covers dropped mobile connections.
- **Premium follows the host.** A lobby is Premium while its host is Premium, and every player gets the features. `profiles.is_premium` cannot be written by clients (column-level grants). The server strips Premium-only settings from non-Premium hosts, using the same rules as `sanitizeSettings()` on the client.
- **Profile pictures** are cropped to a 320 px square JPEG on the phone and uploaded to the public `avatars` Storage bucket, in a folder named after the user id. Storage policies only let users write to their own folder, and `profiles.avatar_path` must point inside it, so nobody can set someone else's picture or an outside URL.
- **Store billing via RevenueCat.** The app buys through `react-native-purchases` with the Supabase user id as the RevenueCat App User ID. It never sets Premium itself: after a purchase or restore it calls `sync-premium`, which reads the entitlement from RevenueCat with the secret key and updates `profiles.is_premium`. The `revenuecat-webhook` function does the same for renewals, cancellations, refunds and transfers. Promo-code Premium is never removed by the store sync.
- **Rate limiting.** `places`, `walking-route`, `redeem-premium` and `sync-premium` count calls per user in Postgres (`consume_rate_limit`) and return `429 RATE_LIMITED` above the limit.
- **The Google key never reaches the client.** Places and Routes calls run in Edge Functions using the `GOOGLE_MAPS_SERVER_KEY` secret. The only keys in the app are the Supabase anon key (public by design) and optional native Maps SDK keys. Those SDK keys are client keys by Google's design and must be restricted to the bundle id / package name.
- **Route planning:** `searchNearby` runs twice (popularity + distance) to build the candidate pool. The app then tries greedy nearest-neighbour from the closest few first stops, prefers legs within the walk-radius preference, and improves each order with 2-opt. The shortest path wins. Walking legs and polylines come from the Routes API (`travelMode: WALK`). Venues the route doesn't use become swap candidates.

## Game rules

**Par is the number of sips you get to finish the drink.** More sips is easier, so Easy has the highest pars and Hard the lowest. The lowest par is 2: no difficulty ever expects anyone to down a drink in one. Water and soft drinks count the same as anything else.

| Difficulty | Pars (sips per drink) | Score cap (optional) | Challenge stakes (Premium) |
| --- | --- | --- | --- |
| Easy | 4–6 | par + 2 | done −1 · skipped 0 |
| Medium | 3–5 | par + 3 | done −1 · skipped +1 |
| Hard | 2–3 | par + 4 | done 0 · failed +2 |

- Pars are drawn from a weighted distribution for the difficulty, then nudged so the course total stays within ±1 of the expected total. Generation is seeded, and the host can re-roll.
- Net hole score = sips + hazards (Premium) ± challenge (Premium) − mulligan (Premium, one per game), never below 1, capped if the cap is on.
- In final results, a hole a player never scored counts as that hole's maximum (the cap, or double par with the cap off), or as the worst score anyone actually took there if that is higher. Skipping holes can't win.
- The profile's game history ranks games with exactly the same rules as the results screen.
- A player the host removes is banned from that lobby and can't rejoin with the code.
- Players score themselves. The host can score for anyone and controls when the group moves to the next hole.

## Running it

```bash
npm install
npm run web          # or: npm run ios / npm run android
```

### Dev mode (no credentials)

If `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` are missing, the app runs in **DEV MODE**, and an amber badge is shown on every screen:

- Data is stored on the device. On web, **each browser tab is a separate player**, and tabs sync instantly via `BroadcastChannel`, so you can test multiplayer with two tabs.
- Venues are **generated samples**, labelled `SAMPLE`. Walking times are straight-line **estimates**, labelled `≈`. Neither is ever presented as Google data.
- Hosts get an "Add test player" button. Premium can be simulated, and the promo code `DEVPREMIUM` works.
- Profile pictures are stored on the device as data URIs.
- Email sign-in is simulated: no email is sent and the one-time code is always `123456`.

### Production setup

1. Create a Supabase project. Enable **Anonymous sign-ins** and the **Email** provider (Auth → Providers), with email confirmations on.
   Email sign-in uses one-time **codes**, not links, so the two email templates below must show `{{ .Token }}` (see [Email sign-in](#email-sign-in)).
2. Apply the schema: `supabase link --project-ref <ref> && supabase db push`.
3. In Google Cloud, enable **Places API (New)** and **Routes API**, and create a server key restricted to those APIs.
   The migrations also create the public `avatars` Storage bucket and its policies.
4. Billing (optional): in RevenueCat, create an entitlement `premium`, attach your App Store / Play products, put them in the current offering, and add a webhook pointing at `https://<ref>.supabase.co/functions/v1/revenuecat-webhook` with an Authorization header value of your choice.
5. Set the secrets and deploy the functions:
   ```bash
   supabase secrets set GOOGLE_MAPS_SERVER_KEY=... PREMIUM_PROMO_CODES=LAUNCH2027 \
     REVENUECAT_SECRET_KEY=sk_... REVENUECAT_WEBHOOK_AUTH=<the header value> REVENUECAT_ENTITLEMENT_ID=premium
   supabase functions deploy places walking-route redeem-premium sync-premium revenuecat-webhook delete-account
   ```
6. Copy `.env.example` to `.env.local` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. For Google map tiles, add a restricted `GOOGLE_MAPS_IOS_KEY` / `GOOGLE_MAPS_ANDROID_KEY`. Each platform checks its own key: without it, that platform shows the route schematic. Google places are never drawn on Apple Maps (Google Maps Platform terms), and wherever they appear without a Google map the app shows the "Google Maps" attribution. For billing, add the RevenueCat public SDK keys `EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`.
7. Google map tiles and store billing need a development build: `npx eas-cli@latest build --profile development` (profiles are in `eas.json`), or `npx expo run:ios` locally. Web shows a route schematic instead of map tiles, and says Premium is bought in the phone app.

### Email sign-in

Players start as anonymous guests. There are no passwords — email always works with a one-time code:

| Flow | App call | Supabase sends template |
|---|---|---|
| Guest adds an email (account upgrade, same user id and history) | `updateUser({ email })` → `verifyOtp({ type: 'email_change' })` | **Change Email Address** |
| Sign in on a new device | `signInWithOtp({ shouldCreateUser: false })` → `verifyOtp({ type: 'email' })` | **Magic Link** |

In **Auth → Email Templates**, replace the link in both templates with the code, e.g.:

```html
<h2>Your Drink & Drive? code</h2>
<p>Enter this code in the app:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:4px">{{ .Token }}</p>
<p>It expires in 1 hour. If you didn't ask for it, ignore this email.</p>
```

Also check:

- **Auth → Providers → Email**: *Email OTP Expiration* (default 3600 s) and *Email OTP Length* (the app accepts 6–10 digits).
- **Auth → SMTP**: set a custom SMTP server. The built-in sender only allows a few emails per hour, and only to team members.
- *Secure email change* only matters for accounts that already have an email; guests have none, so they get a single code.
- New accounts are never created by email sign-in (`shouldCreateUser: false`). An unknown email gets "No account uses that email".

### Google Maps content rules

The Google Cloud project bills to an EEA address, so the EEA Google Maps Platform terms apply (migration `20261215020000_google_maps_content.sql`, `src/lib/venues.ts`):

- **Stored:** only the Google place ID (forever) and coordinates (start point, venues, walking paths) for at most 30 days. `set_route` strips everything else server-side; `purge_expired_geo()` runs daily via `pg_cron` and deletes coordinates after 29 days. Check in the dashboard (Integrations → Cron) that the job `purge-expired-google-coordinates` exists.
- **Not stored:** names, addresses, types, Maps links, Routes distance/duration. Walking distance and time are measured along the stored path by the app.
- **Live names:** only the host's phone fetches venue names (`places` action `details`, Place Details Pro), kept in memory. Other players see "Venue 3" and use Directions.
- **Never names with a map:** the map shows numbered pins only. The route screen switches between "Holes" (names) and "Map"; the game shows names on the Play tab and the map on the Map tab.
- **No ratings:** Nearby Search requests no rating fields, so it bills as Nearby Search Pro; the minimum-rating setting is gone.

### Privacy policy and terms

Drafts live in `src/lib/legal.ts` and render at `/privacy` and `/terms` (in the app and on web). Fill in the placeholders at the top of that file (owner, contact email, Supabase region); until then the pages show a "Draft" banner. Have the texts reviewed before release. The web build is a single-page app, so the host must serve `index.html` for `/privacy` and `/terms`; those URLs go into App Store Connect and Google Play Console.

## Tests

```bash
npm run typecheck
npm run lint
npm test             # logic tests + database tests
```

`tests/db.test.mjs` runs the real migration in PGlite (Postgres compiled to WASM) with a stubbed `auth` schema. It plays a full game as three users and checks:

- RLS isolation and kicking
- column-level protection of `is_premium`
- Premium sanitising
- par validation
- phase guards
- host-only scoring for others
- one-mulligan-per-game
- history ranking (challenges, mulligans, missing holes), rematch and host hand-off
- bans after a kick, the new par ranges per difficulty
- profile-picture paths and Storage folder policies
- per-user rate limits
- profiles expose only public columns (no `premium_source` / promo codes)
- account deletion: hosted lobbies pass to another player, other players' history and scores survive, `entered_by` is cleared, bans stay

`tests/realtime.test.mjs` checks that several screens can watch the same lobby at once (the "Plan route" crash).

### Account deletion

Profile → **Delete account** calls the `delete-account` Edge Function. It removes the user's files in the `avatars` bucket, deletes the RevenueCat customer (if `REVENUECAT_SECRET_KEY` is set) and then the auth user. The database cascade removes the profile and the player's own lobby rows and scores. A `before delete` trigger on `profiles` hands every lobby the user hosts to the longest-standing other player (or deletes it if nobody else is in it), so deleting from the Supabase dashboard is safe too. A store subscription is not cancelled: the app tells Premium users to cancel it in the App Store / Google Play.

## Known gaps / next steps

- **Billing is untested against real stores.** The RevenueCat flow is built but needs a RevenueCat project, store products and a development build to try out.
- **Profile pictures in a live lobby** update on the next refresh (within 15 seconds), not instantly; profile changes aren't part of the realtime feed.
- **Unbanning.** A kicked player stays banned from that lobby. A rematch is a new lobby, so they can be invited back there.
