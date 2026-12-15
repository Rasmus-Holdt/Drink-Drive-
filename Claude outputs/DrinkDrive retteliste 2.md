# Drink & Drive? - retteliste 2 til Claude Code

Lavet 15. december 2026 ud fra `main` (df8e317). Afløser ikke `DrinkDrive fixliste.md`, men bygger videre på den.

## Regler for opgaven

- Det skal være en rigtig app til iOS og Android. Web er kun til test og invitationslinks.
- Læs `AGENTS.md` først. Behold navn, logo og spilregler.
- Tag punkterne i rækkefølge, ét ad gangen. Databaseændringer laves i nye migrationer, aldrig i de gamle.
- Kør `npm run typecheck`, `npm run lint` og `npm test` efter hvert punkt, og commit når de går igennem.
- Flet ikke grenen `claude/drink-drive-fixliste-da5eaf` ind. Den indeholder Google-datadelen, som Rasmus ikke har sagt ja til.

## Sådan er der testet

Typecheck, lint og alle tests går igennem i dag, så fejlene herunder fanges ikke af de nuværende tests.

- **[Målt]** = genskabt i web-udgaven i dev mode, i en browser på mobilstørrelse, med kunstig netforsinkelse.
- **[Læst]** = fundet ved at læse koden, ikke genskabt.
- Ikke testet: rigtig telefon, rigtig Supabase og rigtigt Google-kort.

---

## A. Skærmen hopper (tag dem først)

### 1. Spilskærmen genindlæses hele tiden hos værten [Målt] - hovedårsagen

**Det sker:** Hver gang nogen taster en score, og ellers hvert 15. sekund, viser værtens skærm "Loading lobby…", hopper til toppen og går tilbage til Play-fanen. Trykker værten på Home, bliver han trukket tilbage i spillet (efter under et sekund i testen). Efter "Start another game" bliver han smidt tilbage til resultaterne, så værten kan ikke blive i rematch-lobbyen. Gæster ramte det ikke i testen.

**Årsag:** `src/components/LobbyGate.tsx`. Når værten trykker Tee off, ligger lobby-skærmen stadig nedenunder i navigationsstakken og abonnerer på lobbyen. Dens effekt afhænger af `state`, som er et nyt objekt ved hver hentning, så den kalder `router.replace('/game/…')` hver gang og udskifter skærmen øverst.

**Ret:**
- Naviger kun, når skærmen er i fokus: `const focused = useIsFocused()` (fra `expo-router`), og kræv `focused` i effekten. Det er afprøvet: genindlæsningerne forsvandt, og Home og rematch virkede.
- Ryd også stakken, når fasen skifter (lobby → spil → resultat → ny lobby), så gamle lobby-skærme ikke bliver liggende. Home skal bruge `router.dismissTo('/')` eller tilsvarende i stedet for at lægge en ekstra forside ovenpå. Tjek det mod Expo Router-dokumentationen for SDK 58.

**Færdig når:** Værten kan stå på Board-fanen i 35 sekunder, mens en gæst scorer, uden at fane eller scroll ændrer sig. Home bliver på Home. Rematch bliver i den nye lobby. Androids tilbageknap giver ikke en løkke.

### 2. "Loading lobby…" blinker ved hvert skærmskift [Målt]

**Det sker:** Settings, Plan route og Tee off viser en tom loading-skærm (ca. 250 ms i testen), selv om data allerede er hentet.

**Årsag:** `useLobby` starter med `state = null` i hver skærm og laver sit eget abonnement og sin egen 15-sekunders timer.

**Ret:** Ét fælles lager pr. lobby-id med sidst kendte state, ét realtime-abonnement og én timer, med referencetælling. Nye skærme viser straks den kendte state og opdaterer i baggrunden. Ryd lageret ved log ud, sletning af konto og `NOT_MEMBER`. Bevar rettelsen af den gamle "Plan route"-crash (`tests/realtime.test.mjs`).

**Færdig når:** Loading kun ses, første gang en lobby åbnes.

### 3. Scorefeltet nulstilles ved hvert tryk [Målt]

**Årsag:** I `game/[id].tsx` indgår `existing?.updatedAt` i `key` på `<ScorePad>`, så hele feltet genskabes ved hver gemning. Har man foldet de høje tal ud, klapper de sammen (72 px hop).

**Ret:**
- Brug kun hul + spiller i `key`. Synkronisér værdier udefra, når der ikke er en gemning i gang.
- Send gemninger i kø (seneste vinder), så hurtige tryk ikke kan overhale hinanden eller kortvarigt vise en gammel værdi.
- Rul tilbage til sidst gemte værdi, hvis gemningen fejler, og vis fejlen.
- Challenge, hazards og mulligan trykket før antal slurke bliver ikke gemt i dag, og det fremgår ikke. Deaktivér dem, indtil der er valgt et tal, eller vis "Vælg slurke for at gemme".

### 4. Fanerne deler scroll, så kortet er ude af syne [Målt]

**Det sker:** Er man scrollet ned på Play og trykker Map, åbner fanen midt på banelisten, og kortet ligger over skærmkanten. "Course map"-knappen gør det samme.

**Ret:** Giv hver fane sin egen ScrollView, der husker sin position. Map starter øverst. Behold kortet monteret, når det først er åbnet, så det ikke genindlæses ved hvert faneskift. På web koster hvert nyt kort desuden en kortvisning hos Google.

### 5. Små ryk i layoutet [Målt, hvor andet ikke er nævnt]

- `ScorePad`: rækken "Hole result" dukker op efter første score og skubber siden ca. 57 px. Reservér pladsen fra start.
- `ScorePad`: spinneren er 2 px højere end "Saved". Giv statusfeltet fast højde.
- `Button`: ved `loading` erstattes teksten af en spinner, så små knapper som Search skifter bredde [Læst]. Behold teksten usynlig i layoutet, og læg spinneren ovenpå.
- `route.tsx`: tryk på en kortnål folder hullet ud langt nede på siden, uden at man ser det. Scroll til hullet.
- "New route" knækker over to linjer på 390 px og smallere. Brug `numberOfLines={1}` og kortere tekst.
- På små skærme (360 x 640) fylder top og bund næsten halvdelen af spilskærmen. Gør toppen lavere på lave skærme.

### 6. Birdie-fejringen vises igen og igen [Målt]

**Årsag:** Fejringen udløses, når `updatedAt` ændrer sig. Trykker man på samme score igen eller retter hazard/challenge, får alle fuldskærmsanimationen en gang til.

**Ret:** Fejr kun, når hullets resultat for spilleren bliver bedre end sidst fejret. Lad andre spilleres fejring være et lille banner, der ikke blokerer tryk. Kun ens egen fylder skærmen.

---

## B. Satellitkort

### 7. Få det rigtige kort til at virke først

Uden Google Maps-nøgle viser appen kun et gitter med prikker ("ROUTE SCHEMATIC"). I den lokale `.env.local` er iOS- og Android-nøglerne tomme, og web-nøglen mangler helt. Et satellitbillede kan først vises, når nøglerne er sat (se afsnit E).

**iOS-opsætningen er også forkert [Målt med `expo prebuild`]:** `ios.config.googleMapsApiKey` i `app.config.ts` indsætter `pod 'react-native-google-maps'` i Podfile, men den pod findes ikke i react-native-maps 1.29.11. Bygningen må derfor forventes at fejle, så snart iOS-nøglen sættes.

**Ret:** Fjern `ios.config.googleMapsApiKey` og `android.config.googleMaps`, og brug pluginet:

```ts
['react-native-maps', { iosGoogleMapsApiKey: iosMapsKey, androidGoogleMapsApiKey: androidMapsKey }],
```

Det er afprøvet med `expo prebuild`: Podfile får `react-native-maps/Google`, og nøglerne havner i AppDelegate og AndroidManifest. Det virker også uden nøgler. Selve iOS-bygningen er ikke prøvet.

### 8. Tilføj satellitvisning

- Knap øverst til højre på kortet: **Satellit / Kort**. Standard er Satellit. Husk valget på telefonen (AsyncStorage), og brug det samme valg på ruteskærmen og i spillet.
- Telefon (`GameMap.tsx`): `mapType="hybrid"` (satellit med vejnavne) og `"standard"`. Brug kun `customMapStyle` på "standard".
- Web (`GameMap.web.tsx`): skift på det samme kort med `setMapTypeId('hybrid' | 'roadmap')`, og slå `DARK_MAP_STYLE` fra på hybrid. Opret ikke et nyt kort.
- Skift af korttype må ikke flytte kameraet eller ændre zoom.
- Ruten skal kunne ses på lyse satellitbilleder: tegn en mørk, bredere streg under den grønne, og giv nålene en mørk kant.
- Google-logoet skal altid være synligt. Vis ikke knappen på gitter-visningen.
- **Brug ikke Maps Static API eller Map Tiles API til satellit.** Google har fjernet satellit derfra for kunder i EU/EØS og henviser selv til Maps SDK'erne og Maps JavaScript API, som er dem, appen bruger: https://developers.google.com/maps/comms/eea/maps-static
- Planen for Google-data ("Plan punkt 12") venter stadig på Rasmus' OK. Satellitkortet løser den ikke.

**Færdig når:** Man kan skifte frem og tilbage på iOS, Android og web, valget huskes, og rute og nåle er tydelige begge steder.

---

## C. Fejl, der kan ødelægge et spil

### 9. Dobbelttryk på "Next hole" springer et hul over [Målt]

Knappen bliver aktiv igen, før den nye state er hentet. Et tryk nummer to sendte spillet fra hul 1 til hul 3, og man kan ikke gå tilbage.

**Ret:** Hold knappen låst, til den nye state er hentet. Lav en ny migration, hvor `advance_hole` også får det hul, værten tror, han står på, og ikke gør noget, hvis det ikke passer. Opdatér `dev.ts` tilsvarende, og tilføj en test. Giv også værten en "Tilbage til forrige hul".

### 10. Dårligt net ved opstart kan koste ens konto [Læst]

`session.tsx` behandler en netværksfejl i `getProfile()` som "ingen profil". Man bliver så sendt til velkomstskærmen, og `signInAnonymously` opretter en ny gæst oven i den gamle. En gæst uden email mister historik og plads i lobbyen.

**Ret:** Skeln mellem "ikke logget ind" og "kunne ikke hente". Vis "Ingen forbindelse - prøv igen" ved fejl. `signIn` må aldrig oprette en ny gæst, hvis der allerede findes en session.

### 11. Grænsen for Google-kald slipper igennem ved fejl [Læst]

`rateLimit()` lukker kald igennem, når tjekket fejler, og `places` og `walking-route` tjekker ikke selv, at der er en rigtig bruger. Er Supabases gamle anon-nøgle (JWT) stadig aktiv, kan kald med den ramme Google uden grænse og koste penge.

**Ret:** Afvis med 401, hvis `auth.getUser(token)` ikke giver en bruger. Afvis med 503 i stedet for at lukke igennem, hvis tælleren fejler. Det gælder de funktioner, der koster penge.

### 12. Forældede data, når appen åbnes igen [Læst]

Der hentes ikke straks, når telefonen låses op, så man kan se gamle scorer i op til 15 sekunder. Det samme gælder Premium: efter køb kan indstillingerne stadig være låst i op til 15 sekunder.

**Ret:** Hent lobbyen ved AppState `active`, når skærmen får fokus, og efter køb. Vis en lille "Ingen forbindelse"-stribe i spillet, når hentning fejler.

### 13. Score kan lande på det forkerte hul [Læst]

Når værten går videre, skifter scorefeltet hos alle med det samme. Er man ved at trykke, ryger scoren på det nye hul.

**Ret:** Har spilleren ikke scoret det gamle hul, så bliv på det, og vis "Værten er gået til hul 2 - indtast hul 1 først" med en knap til at skifte.

### 14. Fejl og ventetid [Læst]

- "Use my location" har ingen tidsgrænse og kan stå og snurre. Stop efter ca. 10 sekunder, og brug sidst kendte position, hvis den findes.
- Ruteskærmen skriver "Couldn't build the route" ved alle fejl, også søgning, og beskeden bliver stående. Brug passende tekst, og ryd den ved næste forsøg.
- Skifter værten startpunkt, slettes en færdig rute uden varsel. Spørg først.
- Beskeden "The game moved on — refreshing" vises, uden at der opdateres. Hent igen ved `INVALID_STATE`.
- Hvis skrifttyperne ikke kan indlæses, bliver appen stående på startbilledet. Fortsæt med systemskrift.
- Tilføj en `ErrorBoundary`, så en fejl giver "Prøv igen" og ikke en død skærm.
- Efter rematch får alle samme `joined_at`, så rækkefølgen af spillere og næste vært er tilfældig. Bevar rækkefølgen fra det gamle spil, og sortér også på `user_id`.

---

## D. Det, der mangler, før det er en app

### 15. Byg og test på rigtige telefoner

- Der er intet EAS-projekt-id i `app.config.ts`. Bed Rasmus køre `eas init`, og sæt id'et ind.
- Lav en development build til iOS og Android. Expo Go er ikke nok til at teste betaling og egne kortnøgler.
- Sæt `ITSAppUsesNonExemptEncryption: false`, hvis appen kun bruger almindelig HTTPS.
- Test især: tastatur over felter på Android, tilbageknap, kort og satellit, lokation afvist, låst skærm midt i et spil og flytilstand.

### 16. Pris på Premium-siden (punkt 5 fra den gamle liste, ikke lavet)

Siden viser ingen pris eller periode. Hent dem fra RevenueCat, og vis dem på knappen. Vælg pakken bevidst, ikke bare `availablePackages[0]`.

### 17. Invitationslinks, der åbner appen

Uden `EXPO_PUBLIC_WEB_URL` sender telefonen et `drinkdrive://`-link, som mange beskedapps ikke gør klikbart. Når der er et domæne: sæt https-links op med `associatedDomains` (iOS) og `intentFilters` (Android), så linket åbner appen, hvis den er installeret.

### 18. Resten

- `src/lib/legal.ts` har stadig pladsholdere for ejer og kontakt-email, så siderne viser "Draft".
- Dansk sprog (punkt 10 fra den gamle liste). Tag det til sidst, når teksterne er på plads.

### 19. Automatisk test mod hop

Tilføj en browsertest i dev mode med vært og gæst: spil en bane, og fejl, hvis "Loading lobby…" vises under spillet, hvis Home eller rematch bliver afbrudt, eller hvis scroll ændrer sig, når en anden scorer.

---

## E. Det skal Rasmus selv gøre

1. **Google Cloud:** Slå Maps SDK for iOS, Maps SDK for Android og Maps JavaScript API til. Det kræver en faktureringskonto. Lav én nøgle pr. platform, og begræns dem til `app.drinkdrive.game` og til jeres webadresse. Sæt et budget med advarsel.
2. Sæt nøglerne i `.env.local` og i EAS: `GOOGLE_MAPS_IOS_KEY`, `GOOGLE_MAPS_ANDROID_KEY`, `EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY`. Send dem ikke i chatten.
3. **Svar på planen for Google-data** ("Plan punkt 12"), især om faktureringsadressen er dansk. I så fald må stednavne ifølge planen ikke vises sammen med kortet, som de gør i dag.
4. **Tag stilling til risikoen i App Store.** Apple afviser apps, der opfordrer til for meget alkohol eller til, at mindreårige drikker (1.4.3), og apps må ikke opfordre til spirituskørsel (1.4.4): https://developer.apple.com/app-store/review/guidelines/ Navnet "Drink & Drive?" og det, at 1 slurk giver den største fejring, kan blive et problem. Claude Code skal ikke ændre det uden besked.
