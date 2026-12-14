# Drink & Drive? - fixliste til Claude Code

## Regler for opgaven
- Appen er i beta. Behold navn, logo og spilregler.
- Læs AGENTS.md først.
- Tag ét punkt ad gangen. Lav databaseændringer i nye migrationer, ikke i de gamle.
- Kør `npm run typecheck`, `npm run lint` og `npm test` efter hvert punkt, og commit når de går igennem.

## Først
0. Repoet har ingen commits. Tjek at ingen nøgler eller .env-filer kommer med, og lav det første commit.

0b. **Crash ved "Plan route" (tag den først efter commit).** `cannot add postgres_changes callbacks for realtime:lobby:<id> after subscribe()`. Sandsynlig årsag: flere skærme (lobby og route) kalder `useLobby(id)` samtidig, og `subscribeLobby` i `src/lib/backend/supabase.ts` bruger samme kanalnavn `lobby:<id>`, så Supabase genbruger en kanal, der allerede er subscribed. Giv hvert abonnement sit eget kanalnavn, eller del én kanal med referencetælling. Test at gå frem og tilbage mellem lobby, route og settings, og at live-opdateringer stadig virker bagefter.

## Fejl og sikkerhed
1. **Promokoder kan læses af alle.** `profiles.premium_source` indeholder `promo:KODE`, og select-policyen på `profiles` tillader alle indloggede (også gæster) at læse alt. Begræns select-rettigheden til `id, display_name, avatar_color, avatar_path, is_premium`. Tilføj en test i `tests/db.test.mjs`.
2. **Login mangler.** `linkEmail` findes, men man kan ikke logge ind igen. Lav login med email og engangskode (`signInWithOtp` / `verifyOtp`), og brug også kode til at bekræfte emailen, når en gæstekonto opgraderes. Fortæl mig, hvad jeg skal ændre i Supabase' email-skabeloner.
3. **Slet konto mangler.** Lav en knap på profilsiden og en Edge Function, der sletter bruger og profilbilleder. Pas på: `scores.entered_by` har ingen `on delete`, så sletning kan fejle, og `lobbies.host_id` cascader, så andre spilleres historik kan forsvinde. Test begge dele.

## Krav fra App Store og Google
4. Skjul promokode-feltet på iOS og Android. Behold det på web.
5. Betalingssiden skal vise pris og periode hentet fra RevenueCat samt links til vilkår og privatlivspolitik.
6. Lav udkast til privatlivspolitik og vilkår (dækker email, profilbillede, lokation, Google Maps, Supabase, RevenueCat), og link til dem i appen.
7. **Google Maps-reglerne.** Stednavne, ratings og koordinater gemmes i `holes.venue` og `lobbies.candidates`. Kun `place_id` må gemmes frit, koordinater højst 30 dage. Lav først en plan med forventet API-pris, og vent på mit OK.
8. Google-steder må ikke vises på Apple Maps. Uden iOS-nøgle skal `GameMap` vise fallback i stedet. Tilføj "Google Maps"-kreditering, hvor stederne vises uden kort.

## Kan vente
9. Invitationen skal indeholde et link, der åbner `join` med koden udfyldt.
10. Dansk sprog i appen.
