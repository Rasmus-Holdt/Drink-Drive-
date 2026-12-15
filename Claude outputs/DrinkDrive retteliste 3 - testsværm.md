# Drink & Drive? – retteliste 3 (testsværm)

Lavet 15. december 2026 ud fra `main` (6828ac4). Seks AI-testere med hver sin personlighed har testet web-udgaven i dev mode (Playwright, mobilstørrelse) og læst koden. Testerne blev stoppet tidligt for at spare usage, så listen er ikke udtømmende.

- **[Målt]** = genskabt i browseren · **[Læst]** = fundet i koden · **[Antaget]** = kan kun vises på rigtig telefon/Supabase/butik
- Testerne: Mikkel (stresset vært), Sofie (fuld gæst, lille telefon), Ahmed (ikke-drikker, farveblind, skærmlæser), Lene (QA-ingeniør), Jonas (regelrytter), Karin (tidl. App Store-reviewer)
- Scripts og skærmbilleder: `/private/tmp/claude-501/s/010873439560/scratchpad/swarm/<navn>/` (midlertidigt)

---

## A. Stopper udgivelse i App Store / Google Play

1. **Privatlivspolitik og vilkår er udkast med pladsholdere** [Målt] – Kritisk (Karin)
   "Draft"-banner, `[Your name or company…]` og `[privacy@your-domain.example]`. Google Play kræver også en webside til at bede om kontosletning. → `src/lib/legal.ts:11-13`, `src/components/Legal.tsx:12`
2. **Vilkårene siger "It is in beta, so expect bugs"** [Målt] – Høj (Karin). Apple 2.2. → `src/lib/legal.ts:143`
3. **Produktionsbuild uden Supabase-variabler kører tavst i dev mode med "Simulate purchase"** [Læst] – Høj (Karin)
   `devMode = !url || !anonKey`, intet stopper det → gratis Premium og promokoden DEVPREMIUM. Bør fejle ved build/start. → `src/lib/config.ts:11`, `src/app/premium.tsx:127, 201`, `eas.json`
4. **Fejringen belønner at bunde drinken** [Målt/Læst] – Høj (Karin + Ahmed, uafhængigt)
   Færre slurke = større slurke. 1 slurk = "Ace", 2 på par 5 = "ALBATROSS! You just broke the course", eagle = "Screenshot it". Strider mod appens egen tekst "nothing celebrates drinking fast" og Apple 1.4.3. → `src/components/Celebration.tsx:17-28`, `src/components/ScorePad.tsx:93-95, 158`
5. **Navnet "Drink & Drive?" kan læses som spritkørsel** [Antaget] – Høj risiko (Karin). Forklaringen står kun inde i appen; forvent spørgsmål fra review. → `app.config.ts:24`
6. **Købsknap uden pris, når butikstilbuddet ikke hentes** [Læst] – Middel (Karin). Fejlen sluges (`() => {}`), knappen virker ikke → "IAP not functional". → `src/app/premium.tsx:50-53`, `src/lib/billing.native.ts:44`
7. **Prisknappen afkortes ved 320 px, så perioden forsvinder** ("Upgrade · US$4.99 / …") [Målt] – Middel (Karin). Apple 3.1.2. → `src/app/premium.tsx:127`
8. **Ingen rapportering/blokering af navne og profilbilleder** [Læst] – Middel (Karin). Apple 1.2.

## B. Spillet virker forkert

9. **Gæsten kommer først ind i spillet 12–14 sek. efter "Tee off"** [Målt] – Høj (Sofie)
   3 af 4 kørsler. Ændringen når fanen på ~50 ms, men skærmen skifter først ved næste heartbeat (15 s). Sandsynligvis tabt opdatering i `load()` eller at LobbyGate ikke reagerer. → `src/lib/hooks/useLobby.ts`, `src/components/LobbyGate.tsx:44-51`, `src/lib/nav.ts:16`
10. **En gæst bliver hængende på /game, efter at spillet er slut** [Målt] – Høj (Lene). Sandsynligvis samme årsag som 9. → `src/components/LobbyGate.tsx:46-51`
11. **Værten kan ikke ændre indstillinger, når ruten er lavet** [Målt] – Middel (Mikkel)
   "Settings" og "Edit" forsvinder ved `status === 'routing'`, så flowet "Rebuild the route?" i settings kan ikke nås. → `src/app/lobby/[id]/index.tsx:124-132, 242`
12. **Tilbage-pilen i indstillinger smider ændringer væk uden at spørge** [Målt] – Middel (Mikkel). → `src/app/lobby/[id]/settings.tsx:48, 83-87`
13. **"Finish game"-dialogen siger "They can still add it later"** [Målt] – Middel (Jonas). Det kan de ikke; serveren afviser scores efter spillet. → `src/app/game/[id].tsx:177-181`
14. **To værtsfaner viser forskellige huller** efter samtidig Back/Next [Målt] – Middel (Lene). Først en genindlæsning retter det.
15. **Uafgjort brydes stille på antal spillede huller** [Målt] – Lav/Middel (Jonas). En spiller med et uscoret hul straffes to gange og "taber" en delt 1. plads. Ikke beskrevet i reglerne. → `src/lib/game/scoring.ts:119-128` + SQL
16. **Historikken kan vise en anden vinder end resultatskærmen ved uafgjort** (SQL-sortering vs. `localeCompare`), og der vises ingen "T" [Læst] – Lav (Jonas). → `src/app/profile.tsx:191-196`, migration `20261214120000`
17. **"sips" på leaderboardet er net-score, ikke slurke** (inkl. udfyldte huller, hazards, mulligan) [Målt] – Lav (Jonas). → `src/components/Scoreboard.tsx:49`
18. **Uscoret hul får "double bogey"-rammen** [Læst] – Lav (Jonas). → `src/components/Scoreboard.tsx:117`
19. **README siger, at birdie-fejringen vises for alle; kun scoreren får fuld skærm** [Målt] – Lav (Jonas)

## C. Invitationer, links og input

20. **Kode fra invite-link bliver ikke renset** [Målt] – Middel (Sofie + Lene)
   `?code=%20gq8%20mt7%20` eller `RX5-C38` → mellemrum/bindestreg bliver i feltet, koden klippes ved 6 tegn, og man får "Lobby codes are 6 characters". → `src/app/join.tsx:18` (går uden om `onChange`-filtret, linje 28-34)
21. **Join crasher ved `?code=A&code=B`** ("toUpperCase is not a function") [Målt] – Lav (Lene). Parameteren kan være `string[]`. → `src/app/join.tsx:18`, også `welcome.tsx`
22. **Deep link til lobby/spil uden profil ender i "Not signed in"** i stedet for welcome → tilbage [Målt] – Lav (Lene)
23. **Emoji/RTL-navne** [Målt] – Lav (Lene): `slice(0,24)` klipper midt i emoji, avatarbogstav bliver et halvt tegn, U+202E vender tekst i kick-dialogen, navn af kun usynlige tegn accepteres. Klient tæller UTF-16, Postgres codepoints. → `src/app/welcome.tsx:24-25`, `src/components/ui.tsx:270-274`
24. **Ingen egen 404-side** – Expos "Unmatched Route / Sitemap" vises [Målt] – Lav (Karin). Mangler `src/app/+not-found.tsx`.

## D. Tilgængelighed og små skærme

25. **Skærmlæseren hører ikke, hvad der er valgt/slået til** (radioer, kontakter, farvevalg, Play/Map/Board) [Målt på web] – Høj (Ahmed). → `src/components/controls.tsx:37, 89, 169`, `welcome.tsx:79`, `profile.tsx:219`, `game/[id].tsx:280-281`
26. **Confetti ignorerer "reducer bevægelse"** [Målt] – Middel (Ahmed). → `src/components/Celebration.tsx:58-69`
27. **For lav kontrast på `textFaint`** (#626973, 3,1–3,6:1, under 4,5:1), fx Birdie/Par-etiketter på 10 px [Målt] – Middel (Ahmed). → `src/lib/theme.ts`, `ScorePad.tsx:336`
28. **Uscorede huller og bogey/double vises kun med farve** [Målt] – Middel (Ahmed). → `Scoreboard.tsx:118, 146-148`
29. **Scorekortet er ikke en tabel for skærmlæseren**; klikbare elementer (spillervalg, lobbykode, Edit, Change, Re-roll, kortmarkører) mangler knap-rolle [Målt] – Middel (Ahmed)
30. **Tekst skæres af ved stor skrift / smal skærm** [Målt] – Middel (Ahmed + Sofie): "Plan rou…", "Sett…" ved 320 px, langt navn + "· you" løber ud over kanten, `numberOfLines={1}` mange steder. → `lobby/[id]/index.tsx:129-130`, `game/[id].tsx:317, 432, 448`
31. **Trykflader under 44 pt** (faner 38, Copy/Share 38, Directions 36, Home 40) [Målt] – Lav (Ahmed + Sofie)
32. **Dobbelttryk på "tap to jump back in"** lægger spillet to gange i historikken [Målt] – Lav (Sofie)

## E. Server og dev mode

33. **Dev-backend taber scores ved samtidige skrivninger på tværs af faner** [Målt] – Middel (Lene). localStorage read-modify-write uden lås; gør multiplayer-e2e-tests upålidelige og kan forklare noget af 10. Rigtig Postgres er ikke ramt. → `src/lib/backend/dev.ts:210-219`
34. **Huller i servervalideringen** [Læst] – Lav (Lene):
   - Den gamle RLS-policy "leave or host removes" på `lobby_players` er aldrig droppet → vært kan slette spiller direkte uden ban.
   - `submit_score` låser ikke lobbyen (`FOR UPDATE`) → score kan lande efter spillet er slut.
   - `set_route` gemmer ubegrænset, uvalideret JSONB.
   - `start.lat/lng` tjekkes ikke for NaN/Infinity/interval.

## Småting (tekster)

- Premium-siden lover "never gates playing with friends", men gratis er max 4 spillere.
- "PRO" vs. "Premium", "deep stats" vs. "Advanced stats", "Google Places + Routes" som fordel.
- Slettedialogen nævner butiksabonnement for promo-Premium.
- Toast "Email confirmed" bliver stående efter log ud.
- Farvevalg læses som hex-koder ("Colour #C6FF3D").

## Bekræftet i orden

Kontosletning hele vejen, Restore purchases, promo-koder kun på web, tilladelsestekster, "Sign in with Apple" ikke påkrævet, kick → ban, 4-spillerloft, dobbelttryk på Join/Tee off/Next/Rematch/score giver ingen dubletter, genindlæsning midt i hul beholder score, par/total/to-par/trofæer/del-tekst regnet efter og korrekte, klient og server rangerer ens.

## Ikke testet (testerne blev stoppet)

Byt venue, re-roll pars, Premium-runde med challenges/hazards/mulligan, profilhistorik i browseren, `npm test`/tsc/lint, rigtig telefon, Supabase og Google-kort.
