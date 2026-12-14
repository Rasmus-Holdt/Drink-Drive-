# Plan for item 7: Google Maps data

**Approved 14 December 2026:** EEA confirmed, built as steps 1–6 + options B and C.

## What is stored today

| Where | What | Comes from | Permitted? |
|---|---|---|---|
| `holes.venue` (jsonb) | placeId, name, address, lat/lng, rating, ratingCount, primaryType, mapsUri | Places Nearby Search | Only `placeId` indefinitely, lat/lng ≤ 30 days. The rest may not be stored. |
| `holes.leg` (jsonb) | polyline, distance, walking time | Routes API | Routes only allows lat/lng ≤ 30 days. Polyline = coordinates (my interpretation), distance/time may not be stored. |
| `lobbies.candidates` (jsonb) | Up to ~40 alternative venues, same fields as above | Nearby Search | As for `holes.venue`. |
| `lobbies.settings.start` | lat/lng + `label` = Google name and address | Text Search (or "My location") | lat/lng ≤ 30 days. The label may not be stored when it comes from Google. |

Nothing is ever deleted. Finished games keep everything indefinitely.

## Important: the EEA terms probably apply to you

Since 8 July 2025, Google has had separate terms for projects with an **EEA billing address** (e.g. Denmark) that were created or materially changed after that date. Source: https://cloud.google.com/terms/maps-platform/eea/maps-service-terms (§15.1), https://developers.google.com/maps/comms/eea/faq

- §15.1: "Other than latitude, longitude, and place_id, Customer must not use Google Maps Content from the Places API **With any Map**". This also covers **Google's own map**. "With any Map" means "on, next to, or in a manner that is visually associated with any map".
- Consequence: venue names, ratings and addresses must not appear on the same screen as a map, *including* the Google map. Today the route screen (map + hole list), the map tab in the game (map + list) and the marker titles on the Google map break this rule.
- Exception: Google's **Places UI Kit** (prebuilt components) may be shown with any map. It has no React Native version, so it would need native modules.
- Storage is the same as in the global terms: `place_id` indefinitely, lat/lng ≤ 30 days, nothing else.

**I need to know:** does your Google Cloud billing account have a Danish/EEA address, and was the Maps project created after 8 July 2025? If so, step 6 below is mandatory.

## Proposed solution

1. **Store only what is permitted** (new migration, the old ones are not touched):
   - `holes.venue` and `lobbies.candidates` are reduced to `{ placeId, lat, lng, source }`. `set_route` throws away everything else server-side, so the app cannot store too much by mistake.
   - New column `lobbies.geo_cached_at`. After 30 days a daily job (`pg_cron`) deletes `lat/lng` from holes, candidates and start, together with `holes.leg`.
   - `settings.start.label` becomes the player's own search text (e.g. "Nyhavn") or "My location", never Google's text.
   - One-time cleanup of existing rows: remove name/address/rating/etc. now, and coordinates older than 30 days.
   - Sample venues in dev mode are our own data and keep their names.
2. **Fetch names live:** new action `details` in the `places` function. It takes up to 20 `placeId`s and makes one Place Details call per place. Field mask `id,displayName,googleMapsUri,primaryType`, which is the **Pro** SKU. Rating is shown only while the route is being planned, where Nearby Search already returns it. Nothing is stored server-side; the app keeps names in memory only while it is open.
3. **Route planning:** the host has the search results in memory. Candidates in the database are only `placeId + lat/lng`. If the app is restarted, "swap venue" refreshes the names via `details`.
4. **History/results** show no venue names today, so nothing changes there. After 30 days "Directions" uses `place_id` only.
5. **Tests:** a DB test that `set_route` strips forbidden fields and that the 30-day purge removes coordinates and legs. Plus an update to the privacy policy.
6. **(If EEA)** Split map and names: the map shows only numbered pins without names (marker titles removed). Venue names appear only on screens/tabs without a map. The route screen gets a "Map | Holes" switch instead of both at once. The schematic map (no tiles) is also a "map" under the EEA definition, so the same rule applies there.

## Expected API price

Prices from https://developers.google.com/maps/billing-and-pricing/pricing (USD per 1,000 calls, first tier; the free quota is per month per SKU):

| SKU | Price | Free/month | Used for |
|---|---|---|---|
| Nearby Search Enterprise (because of `rating`) | $35 | 1,000 | 2 per route generation |
| Text Search Pro | $32 | 5,000 | 1 per start search |
| Compute Routes Essentials | $5 | 10,000 | 1 per route + 1 per venue swap |
| Place Details Pro (new) | $17 | 5,000 | 1 per player per venue per app session |

Note: routes with more than 10 intermediate stops (11+ holes) are probably billed as **Compute Routes Pro**. I haven't confirmed the price; that's not included below.

Assumptions per game: 4 players, 6 holes, 1 start search, 1 route generation, 1 venue swap, each player opens the app ~1.5 times → 36 Place Details calls.

| Games per month | Today | With plan (live names) |
|---|---|---|
| 100 | $0 (within free quota) | $0 (3,600 Details < 5,000 free) |
| 1,000 | ~$35 | ~$560 (+ ~$527 Details) |
| 10,000 | ~$875 | ~$6,900 (upper bound; price tiers above 100k calls make it somewhat cheaper) |

Per game above the free quota: today ~$0.11, with the plan ~$0.72. Place Details is what drives the cost.

### Ways to make it cheaper (choose)

- **A. Names only during the game:** fetch names only on the "Now at" and "Up next" cards (2 venues at a time instead of all 6): ~4 players × 2 × 6 holes ≈ the same number of calls. So that doesn't help on its own.
- **B. Drop `rating` from Nearby Search** → Nearby Search Pro ($32, 5,000 free) instead of Enterprise. This saves ~$35 per 1,000 games but removes the "minimum rating" setting.
- **C. Only the host fetches names, and the other phones show "Hole 3 · Par 4" + the "Directions" button** (opens Google Maps with place_id). Details then cost ~1/4: ~$0.25 per game, ~$170 at 1,000 games.
- **D. Places UI Kit** (native components, may be shown with any map, but has no React Native version). It requires native modules for iOS and Android and is a bigger task. I haven't looked up the price.

My recommendation: steps 1–5 as described, with option C to keep costs down. If the EEA terms apply, step 6 is mandatory.

## What I need from you

1. OK on the plan (and whether you want option B and/or C).
2. Does the Google Cloud billing account have an EEA/Danish address, and was the Maps project created after 8 July 2025?
