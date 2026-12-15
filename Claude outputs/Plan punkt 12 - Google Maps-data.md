# Plan for punkt 12: Google Maps-data (venter på dit OK)

Status 15. december 2026. Intet i denne plan er bygget endnu.

## Kort fortalt

- I dag gemmer appen mere Google-data, end Google tillader (navne, adresser, ratings, gåtider). Kun `place_id` må gemmes frit, og koordinater højst 30 dage.
- Hvis din Google Cloud-fakturering har en dansk/EU-adresse, gælder Googles **EEA-vilkår** (fra 8. juli 2025). De er strengere: stednavne, adresser og ratings må slet ikke vises **sammen med et kort**, heller ikke Googles eget og heller ikke vores rute-diagram. Det rammer rute-skærmen og kort-fanen i spillet, som de ser ud i dag.
- Selve spillet er tilladt i EEA: Google nævner udtrykkeligt *"integrate Places as points of interest or objectives within a game"* og adresse-autocomplete som tilladte formål.
- Det dyre ved at overholde reglerne er at hente stednavne live (Place Details Pro). Se prisen nedenfor.

## Det skal jeg vide fra dig

1. **Har din Google Cloud-faktureringskonto en dansk (EEA) adresse?** Hvis ja, er trin 6 nødvendigt. (Projektet er oprettet efter 8. juli 2025, så EEA-vilkårene gælder fuldt ud, hvis adressen er i EEA.)
2. **OK til planen**, og hvilken løsning for stednavne du vil have (A, B eller C nedenfor).

## Hvad gemmes i dag

| Hvor | Hvad | Kilde | Må gemmes? |
|---|---|---|---|
| `holes.venue` (jsonb) | placeId, navn, adresse, lat/lng, rating, antal anmeldelser, type, Maps-link | Places Nearby Search | Kun `placeId` frit og lat/lng i højst 30 dage. Resten må ikke gemmes. |
| `holes.leg` (jsonb) | polyline, afstand, gåtid | Routes API | Polyline er koordinater: højst 30 dage. Afstand og gåtid må ikke gemmes. |
| `lobbies.candidates` (jsonb) | op til ~40 alternative steder, samme felter | Nearby Search | Som `holes.venue`. |
| `lobbies.settings.start` | lat/lng + `label` = Googles navn og adresse (fra forslag eller søgning), eller "My location" | Autocomplete / Text Search | lat/lng højst 30 dage. Googles navn må ikke gemmes. |

Intet slettes i dag. Færdige spil beholder alt for altid.

## Hvor vises stednavne sammen med et kort i dag (EEA-problem)

EEA-vilkårene §15.1: *"Other than latitude, longitude, and place_id, Customer must not use Google Maps Content from the Places API With any Map."* "With any Map" betyder *"on, next to, or in a manner that is visually associated with any map, including a Google Map"*. Rute-diagrammet tæller også som et kort.

- **Rute-skærmen:** kort + startpunktets navn + listen over huller med navne og ratings + forslagslisten mens man skriver.
- **Spillet, fanen "Map":** kort + baneliste med navne.
- **Kortnålene:** nålenes titel/tooltip er "Hole 2 · Kaffesmeden" på både telefon og web.
- Ikke et problem: "Play"-fanen, lobbyen, resultater og historik viser ingen kort.

Routes-polylines (gåruten) må gerne tegnes på kortet. Det er kun Routes' tekstbeskrivelser og trin, der ikke må (dem bruger vi ikke).

## Forslag

1. **Gem kun det tilladte** (ny migration, de gamle røres ikke):
   - `holes.venue` og `lobbies.candidates` skæres ned til `{ placeId, lat, lng, source }`. `set_route` smider resten væk på serveren, så appen ikke kan komme til at gemme for meget.
   - `holes.leg` beholder kun polylinen (koordinater). Afstand og gåtid regner appen selv ud fra polylinen (vores egen beregning, mærket "≈").
   - `settings.start.label` bliver brugerens egen søgetekst (fx "Ribe Domk") eller "My location", aldrig Googles tekst. Startens `placeId` gemmes ved siden af.
   - Et dagligt job (`pg_cron`) sletter koordinater, polylines og start-koordinater fra lobbyer ældre end 30 dage. Gamle spil kan så stadig ses i historikken, men uden kort og "Directions" bruger kun `place_id`.
   - Engangsoprydning af eksisterende rækker: navne, adresser, ratings osv. fjernes med det samme, og koordinater ældre end 30 dage slettes.
   - Testdata i dev mode er vores egne og beholder navnene.
2. **Hent navne live:** ny action `details` i `places`-funktionen: op til 20 `placeId`'er, ét Place Details-kald pr. sted, felterne `displayName,googleMapsUri,primaryType` (Pro-SKU). Intet gemmes på serveren; appen holder navnene i hukommelsen, mens den er åben. Ratings vises kun under ruteplanlægningen, hvor Nearby Search allerede returnerer dem.
3. **Ruteplanlægning:** værten har søgeresultaterne i hukommelsen. Hvis appen genstartes, henter "Byt sted" navnene igen via `details`.
4. **Tests:** db-test af at `set_route` fjerner forbudte felter, og at 30-dages-oprydningen sletter koordinater og polylines. Privatlivspolitikken opdateres.
5. **Kortnåle:** navne fjernes fra nålenes titel/tooltip (kun "Hole 2 · par 4"). Det kan jeg gøre med det samme, hvis du vil, også uden resten af planen.
6. **(Hvis EEA) Kort og navne adskilles:**
   - Rute-skærmen får en "Kort | Huller"-omskifter, så kortet og listen med navne aldrig vises samtidig. Mens man skriver et startpunkt, skjules kortet.
   - Spillets "Map"-fane viser kort + numre og par uden navne; navnene står på "Play"-fanen som i dag.
   - Alternativ: Googles **Places UI Kit** må vises sammen med kort, men findes ikke til React Native (kræver egne native moduler til iOS og Android). Det er en større opgave, og jeg har ikke fundet prisen.

## Forventet API-pris

Googles listepriser (USD pr. 1.000 kald, første betalte trin; gratis-kvoten er pr. måned pr. SKU):

| SKU | Pris | Gratis/md | Bruges til |
|---|---|---|---|
| Nearby Search Enterprise (pga. rating/anmeldelser, punkt 4) | $35 | 1.000 | 2 pr. rutegenerering |
| Autocomplete Requests | $2,83 | 10.000 | ~4 pr. startpunkt (de første 12 i en session) |
| Place Details Essentials (kun `location`) | $5 | 10.000 | 1 pr. valgt forslag |
| Text Search Pro | $32 | 5.000 | kun når man trykker Search |
| Compute Routes Essentials | $5 | 10.000 | 1 pr. rute + 1 pr. byttet sted |
| Compute Routes Pro | $10 | 5.000 | ruter med 11+ huller (over 10 mellemstop, efter min læsning af Googles dokumentation) |
| Place Details Pro (ny, til navne) | $17 ($13,60 over 100.000) | 5.000 | 1 pr. spiller pr. sted pr. app-session |
| Dynamic Maps (web) | $7 | 10.000 | 1 pr. kortvisning på web. Kort i telefon-appen er gratis. |

Antagelser pr. spil: 4 spillere på telefon, 6 huller, 1 startpunkt via forslag, 1 rutegenerering, 1 byttet sted, hver spiller åbner appen ~1,5 gang → 36 Place Details Pro-kald.

| Spil pr. måned | I dag | Med planen (navne live på alle telefoner) |
|---|---|---|
| 100 | $0 (inden for gratis-kvoterne) | $0 (3.600 Details < 5.000 gratis) |
| 1.000 | ~$35 | ~$560 |
| 10.000 | ~$800 | ~$5.950 |

Pr. spil over gratis-kvoterne: i dag ~$0,10 (≈ 0,70 kr), med planen ~$0,70 (≈ 5 kr). Det er Place Details Pro (navnene), der driver prisen.

### Måder at gøre det billigere på (vælg)

- **A. Navne live på alle telefoner** (som beregnet ovenfor). Bedst for spillerne.
- **B. Kun værten henter navne**; de andre telefoner viser "Hul 3 · Par 4" og en "Directions"-knap, der åbner Google Maps med `place_id` (Google Maps viser selv navnet). Details koster så ~1/4: ~$0,25 pr. spil i alt over kvoterne, ~$100 ved 1.000 spil.
- **C. Adresse i stedet for navn:** Place Details Essentials (`formattedAddress`, $5, 10.000 gratis) i stedet for Pro. ~$0,28 pr. spil i alt over kvoterne. Billigst, men "Mellemdammen 18" siger mindre end "Terpager & Co" på en bartur.

Min anbefaling: trin 1–5, med **A** hvis I forventer under ~140 spil om måneden (så er navnene gratis), ellers **B**. Trin 6 kun hvis EEA-vilkårene gælder, men så er det nødvendigt.

## Bemærk

- En tidligere session lavede allerede en implementering af lagringsdelen (grenen `claude/drink-drive-fixliste-da5eaf`, commit "Store only place IDs and 30-day coordinates from Google Maps"), uden dit OK. Den er ikke brugt her. Den kan genbruges som udgangspunkt, når du har sagt ja.
- Kilder: [EEA Service Specific Terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms) (§15 Places, §20 Routes), [EEA FAQ](https://developers.google.com/maps/comms/eea/faq), [Places API EEA Permitted Uses](https://cloud.google.com/terms/maps-platform/eea-places-api-permitted-uses), [Prisliste](https://developers.google.com/maps/billing-and-pricing/pricing).
