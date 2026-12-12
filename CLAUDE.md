# Schnitzelrundan – bygginstruktion för Claude Code

Du ska bygga **Schnitzelrundan**: en mobilwebbapp där ett kompisgäng betygsätter fem schnitzelrestauranger under en kväll och avslutar med en prisutdelning i stil med Spotify Wrapped. Appen finns redan som prototyp i `reference/prototype.html` (en Claude-artifact). Bygg om den som en fristående app som kan ligga i ett privat GitHub-repo och hostas gratis.

Prototypen är facit för beteende, texter och design. Läs den först. Den använder `claude.use("db")` och `claude.use("user")`, som inte finns utanför Claude: de ska ersättas med Firebase enligt nedan. Allt annat (logik, uträkningar, texter, CSS) kan i stort sett flyttas över rakt av.

All text i appen är på svenska.

---

## 1. Stack (välj detta, fråga inte)

- **Frontend:** Vite + vanilla TypeScript. Ingen React behövs. En sida, hash-routing (`#admin`).
- **Backend:** Firebase **Firestore** (realtid via `onSnapshot`) + Firebase **Authentication**.
  - Kompisar: **Anonymous auth**, loggas in automatiskt. De behöver inget konto.
  - Arrangören: **Google-inloggning** på `#admin`. Admin identifieras via e-post i säkerhetsreglerna.
- **Hosting:** Firebase Hosting (gratis, fungerar från privat repo). Alternativ: Vercel/Netlify. GitHub Pages från ett privat repo kräver ett betalt GitHub-konto, så välj inte det som standard.
- **Deploy:** GitHub Action som kör `npm run build` och `firebase deploy` vid push till `main`.

Varför Firebase: prototypens dataåtkomst är redan Firestore-formad (`collection().onSnapshot`, `doc().set/update`), så porten blir minimal.

## 2. Filstruktur

```
/
├─ CLAUDE.md                 (den här filen)
├─ reference/prototype.html  (facit, ändras inte)
├─ index.html
├─ src/
│  ├─ main.ts        start, routing, rendering
│  ├─ firebase.ts    init + auth + db-adapter
│  ├─ model.ts       kategorier, uträkningar (rena funktioner, testbara)
│  ├─ wrapped.ts     slides, reveal, simulering
│  └─ style.css
├─ src/model.test.ts (vitest)
├─ firestore.rules
├─ firebase.json
├─ .env.example      VITE_FIREBASE_* + VITE_ADMIN_EMAIL
└─ .github/workflows/deploy.yml
```

Firebase-webbconfigen (apiKey m.m.) är inte hemlig, men lägg den i `.env` ändå så repot går att återanvända. Committa aldrig service-account-nycklar. Deploy-token läggs som GitHub-secret `FIREBASE_TOKEN` (eller använd `FirebaseExtended/action-hosting-deploy` med service account i secrets).

## 3. Datamodell (Firestore)

```
config/event
  restaurants: string[5]     namn på stopp 1–5, default "Restaurang 1".."Restaurang 5"
  stage: number              0 = automatiskt, 1 = Wrapped tvingat öppet, -1 = tvingat stängt

votes/{uid}                  ett dokument per domare, uid = Firebase auth uid
  nick: string               självvalt namn, max 24 tecken
  u: number                  index på högsta upplåsta stopp (0–4)
  s: { r0: {...}, r1: {...}, ... r4: {...} }
     varje rN är antingen { skip: true }
     eller { smak: 1-5, yta: 1-5, ..., pris: kr, stor: 0-100, oltemp: -5..20 } (delvis ifyllt ok)
```

Seed `config/event` en gång (skript `npm run seed` eller manuellt i konsolen). Sidan får aldrig skapa startdata vid laddning.

## 4. Säkerhetsregler (`firestore.rules`)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function signedIn() { return request.auth != null; }
    function isAdmin() {
      return signedIn() && request.auth.token.email == 'ARRANGÖRENS@EPOST.se';
    }
    match /config/{doc} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }
    match /votes/{uid} {
      allow read: if signedIn();
      allow write: if signedIn() && request.auth.uid == uid;
      allow delete: if isAdmin();
    }
  }
}
```

Byt e-posten mot arrangörens (ta den från `.env` i deploy-steget eller skriv in den, och fråga användaren om den). Admin är också domare och röstar med sitt Google-uid.

## 5. Kategorier och skalor

| Grupp | Nyckel | Namn | Typ | Inmatning |
|---|---|---|---|---|
| Schnitzel | `smak` | Smak | r5 | 5 knappar 1–5 |
| Schnitzel | `yta` | Yta | r5 | 5 knappar |
| Schnitzel | `till` | Tillbehör | r5 | 5 knappar |
| Schnitzel | `stor` | Storlek (AAD) – "Andel av dasslock" | pct | reglage 0–100, steg 5 |
| Lokal | `amb` | Ambiance | r5 | |
| Lokal | `gast` | Andra gäster | r5 | |
| Lokal | `serv` | Service | r5 | |
| Lokal | `toa` | Toalett | r5 | |
| Grädde på moset | `pris` | Pris – "Vad kostade schnitzeln?" | kr | sifferfält, kr |
| Grädde på moset | `modell` | Prismodell | r5 | |
| Grädde på moset | `olant` | Öl – antal | r5 | |
| Grädde på moset | `oltemp` | Öl – temperatur | temp | reglage −5–20 °C, steg 0,5 |
| Grädde på moset | `olglas` | Ölglas – "Matchar innehållet, design" | r5 | |

Ett reglage räknas som **ej ifyllt** tills användaren har rört det. Visa det nedtonat och "–" som värde.

### Uträkningar (lägg i `model.ts` och testa)

- Normalisering till 0–1:
  - r5: `(v-1)/4`
  - pct: `v/100`
  - temp: `(20-v)/25` (kallare är bättre)
  - kr: räknas **inte** in i poäng
- **Restaurangens snitt per kategori:** medel av alla domares råvärden (överhoppade ställen ger inga värden).
- **Totalpoäng 0–100:** medel av normaliserade kategorisnitt över de 12 poänggivande kategorierna × 100. Alla kategorier väger lika.
- **Gruppoäng 0–100:** samma, men bara gruppens poänggivande kategorier.
- **Domarens poäng för ett ställe:** medel av den domarens normaliserade värden × 100.
- **Kategorivinnare:** högst normaliserat snitt, förutom `pris` där lägst kr vinner (etikett "Billigast").
- Visningsformat: r5 `"4,2 / 5"`, pct `"85 %"`, kr `"189 kr"`, temp `"3,5 °C"`, poäng `"78 p"`. Svensk decimalkomma (`toLocaleString('sv-SE')`).

## 6. Flöden

### Röstning (alla, även admin)
- Onboarding: man väljer vilken karaktär man är (`src/characters.ts`, redigerbara av admin i `config/event.characters`). Karaktärens id sparas i `votes/{uid}.nick`. En karaktär kan bara väljas av en person.
- Stoppraden visar 5 stopp. Stopp efter `u` visas som "Stopp N · ???" med hänglås och är inte klickbara. **Namnet på nästa restaurang får inte synas förrän nuvarande är betygsatt eller överhoppat.**
- Betygskortet visar restaurangnamnet, tre grupprubriker och kategorierna, räknaren "x av 13 betyg" och knappen **"Klar! Visa nästa ställe →"**, som bara är aktiv när alla 13 fält är ifyllda. Knappen sätter `u = sel+1` och byter till det stoppet.
- **Hoppa över:** knappen "Hoppa över det här stället" sätter `rN = {skip:true}` och låser upp nästa. Ett överhoppat stopp visar texten "Du hoppade över det här stället" och knapparna "Betygsätt ändå" (nollställer `rN = {}`) och "Till nästa ställe →". För den som kommer sent: de börjar på stopp 1 och hoppar över tills de är ikapp.
- Man kan gå tillbaka och ändra tidigare stopp ända tills Wrapped öppnas. Då låses all röstning.
- Spara med debounce (500 ms), en skrivning åt gången, hela det egna dokumentet med `set`. Läs in eget dokument från servern (inte cache) innan första skrivningen.
- "Domarpanelen" visar alla domare som chips: namn + antal klara stopp ("3/5"). Ingen ser andras betyg.

### Admin (`#admin`, Google-inloggad med admin-e-post)
- Samma röstvy + en mörk panel längst ner:
  - Namnfält för de 5 restaurangerna (sparas vid `change`).
  - Status: "X av Y domare klara · <läge>".
  - Knappar: "Starta Wrapped för alla nu" (`stage=1`), "Stäng Wrapped" (`stage=-1`), "Tillbaka till automatiskt" (`stage=0`). Visa bara de som är relevanta.
  - "Förhandsvisa med simulerade betyg" (se nedan).
- På betygskortet har admin knappen "✎ Byt namn" bredvid restaurangnamnet: inline-fält + Spara/Avbryt, Enter sparar. Används när gänget byter restaurang under kvällen. Betygen ligger kvar på stoppindexet.
- Om någon som inte är admin öppnar `#admin` visas vanliga röstvyn utan panel.

### När Wrapped öppnas
- **Domare** = dokument i `votes` med minst ett värde (bara vald karaktär räknas inte).
- **Klar domare** = alla 5 stopp är antingen fullt ifyllda eller `skip`.
- `open = stage > 0 || (stage == 0 && antalDomare >= 2 && alla domare klara)`. Antalet domare är dynamiskt: alla som angett namn eller betyg räknas (inget fält för förväntat antal).
- När `open` blir sant öppnas Wrapped i helskärm hos alla samtidigt (realtid), på kort 1. Stänger man med ✕ visas en flytande knapp "🏆 Se Schnitzel Wrapped".

## 7. Wrapped

Helskärm, ett kort i taget som i stories. Var och en bläddrar själv: tryck på högra 70 % av skärmen för nästa och vänstra 30 % för föregående. Piltangenter, mellanslag och Esc fungerar också. Progress-streck överst, ✕ uppe till höger, "Tryck till höger för nästa →" på första kortet.

Varje kort har en egen platt färg från paletten (bakgrund, text, accent) och 3 långsamt drivande geometriska former (stor accentcirkel som går utanför kanten, en ring, en roterad kvadrat). Innehållet glider upp med förskjutna fördröjningar.

```
PAL = [['#ff4fa3','#1a0b14','#ffe14d'], ['#2d5bff','#fff','#c6f432'], ['#c6f432','#14210a','#7b2fff'],
       ['#ff6b1a','#1f0c02','#fff'], ['#7b2fff','#fff','#ffe14d'], ['#ffe14d','#2b1708','#ff4fa3'],
       ['#111','#fff','#ff4fa3'], ['#00c2a8','#06221d','#ffe14d']]
```

Rubrikfont: **Archivo Black** (stora namn), brödtext **Rubik**. Använd inte Spotifys logotyp, namn eller grönfärg i UI:t.

Kortordning (korten utan data hoppas över):
1. **Intro:** "Schnitzelrundan <år>", "Schnitzel **Wrapped**", "Kvällen är över. Nu går vi igenom den."
2. **Kvällen i siffror:** antal domare (alla som röstat något), antal schnitzlar, antal betyg samt snittbetyget av alla 1–5-betyg.
3. För varje grupp, två kort:
   - Gruppvinnaren (t.ex. "Bästa schnitzeln") med topp 3 i staplar (poäng 0–100).
   - "Bäst i klassen": vinnaren i varje kategori i gruppen, med värdet i rätt enhet.
4. **Kallaste ölen** (minst 2 ställen): kallaste stället, ljummaste stället och en lista över alla ställen.
5. **Mest schnitzel för pengarna:** `totalpoäng / (pris/100)` = "p per hundralapp", plus dyraste och billigaste stället.
6. **Mest splittrade schnitzeln:** det ställe där domarnas poäng har störst standardavvikelse, med lägsta och högsta domarpoäng.
7. **Domarna:** snällast och hårdast (snitt av deras 1–5-betyg) med en lista över alla domare.
8. **Din kväll** (personlig, räknas ut per tittare): din favorit och om du gav mer eller mindre än gänget i snitt (±3 p räknas som "i linje"). Har man inte röstat visas "Du röstade inte".
9. **Slutresultatet – sista kortet.** Svart bakgrund med gul accent. Rubriken "Vem vann kvällen?" och en lista med plats 1–5 där alla namn är "???". Platserna avslöjas **en i taget från plats 5 och uppåt**: första efter 1,8 s, sedan var 2,6 s. När bara 1:an återstår byts rubriken till "Och vinnaren är…", och efter 4 s visas vinnaren som stor rubrik med pop-animation, accentfärgad rad, konfetti och texten "Kvällens bästa schnitzel med X p. Grattis!". Ett tryck framåt avslöjar nästa plats direkt. Det här är alltid det sista som visas.

Respektera `prefers-reduced-motion` (ingen konfetti, inga animationer).

### Simulering (bara admin, bara lokalt)
Knappen "Förhandsvisa med simulerade betyg" öppnar Wrapped med påhittad data som aldrig skrivs till databasen. Domarna är 6 stycken: "Du" (= admin-uid, så "Din kväll" fungerar), Lisa, Ahmed, Sara, "Johan (kom sent)" (hoppar över stopp 1) och "Emma (kom sent)" (hoppar över stopp 1–2). Varje restaurang får en slumpad kvalitet per grupp och varje domare en snällhetsfaktor. AAD 40–95 %, pris 149–289 kr i steg om 5, öltemp 1–13 °C. Visa skylten "Simulering med påhittade betyg – syns bara för dig" och knapparna "Slumpa om" och ✕.

## 8. Design (röstvyn)

- Varm och gyllene: header i fullbredd `#e9a227` med mörkbrun text `#2b1708`, accent citron `#ffe14d`, skorpbrun `#b86e12`. Titelfont **Shrikhand**, brödtext **Rubik**. Ta med den tecknade SVG-schnitzeln (tallrik, panerad bit med smulor, citronklyfta, persilja) från prototypen.
- Ljust och mörkt tema via `color-scheme: light dark` och `light-dark()`.
- Mobil först: 44 px tryckytor, 16 px inputs (ingen iOS-zoom), stoppraden scrollar i sidled under 560 px.
- Allt användarinnehåll (namn, restauranger) sätts med `textContent` eller escapas. Aldrig rå `innerHTML` med data.

## 9. Arbetsordning

1. Fråga användaren efter: arrangörens Google-e-post och Firebase-projekt-ID (eller hjälp hen skapa ett: Firestore i produktionsläge, aktivera Anonymous- och Google-inloggning, lägg till hosting-domänen under Authorized domains).
2. `npm create vite@latest . -- --template vanilla-ts`, lägg till `firebase` och `vitest`.
3. Skriv `model.ts` och tester **först**: normalisering, totaler, kategorivinnare (pris = lägst), `done()` med skip, öppningslogiken och värde per hundralapp.
4. Porta röstvyn från prototypen. Ersätt `claude.use('db')` med en liten adapter i `firebase.ts` (`collection(path).onSnapshot`, `doc(path).set/update`) och `user.id()` med `auth.currentUser.uid`. `isOwner()` blir `email === VITE_ADMIN_EMAIL` (servern avgör ändå via reglerna).
5. Porta admin och Wrapped. Testa simuleringen.
6. `firestore.rules`, `firebase.json` (hosting `dist`, SPA-rewrite), seed-skript och deploy-workflow.
7. Kör `npm test` och `npm run build`, och testa sedan med Firebase-emulatorn: två webbläsarfönster (ett anonymt, ett admin).

## 10. Acceptanstest

- [ ] En kompis öppnar länken utan konto, skriver ett namn och kan betygsätta stopp 1. Stopp 2–5 visar "???".
- [ ] "Klar!" går bara att trycka på när alla 13 fält är ifyllda. Därefter syns stopp 2:s namn.
- [ ] "Hoppa över" låser upp nästa stopp, och stoppet räknas som klart men utan poäng.
- [ ] En kompis kan inte skriva i någon annans `votes`-dokument eller i `config` (testa i emulatorn).
- [ ] Admin byter namn på stopp 3 mitt i kvällen, och det nya namnet syns direkt hos alla som har låst upp stoppet.
- [ ] När sista domaren blir klar öppnas Wrapped på alla öppna telefoner inom någon sekund.
- [ ] Med 5 domare (alla har skrivit namn) och 4 klara öppnas det inte automatiskt. "Starta Wrapped för alla nu" öppnar det ändå.
- [ ] Sista kortet avslöjar platserna i ordningen 5, 4, 3, 2 och sist 1 med konfetti.
- [ ] Simuleringen syns bara hos admin och skriver inget till Firestore.
- [ ] Fungerar på iPhone Safari och Android Chrome i 360 px bredd, i ljust och mörkt läge.
