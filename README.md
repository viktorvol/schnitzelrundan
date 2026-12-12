# Schnitzelrundan 🍽️

Mobilwebbapp där kompisgänget betygsätter fem schnitzelställen under en kväll och avslutar med en prisutdelning i stories-format ("Schnitzel Wrapped").

- Kompisar öppnar länken, loggas in anonymt (inget konto) och väljer vilken karaktär de är.
- Arrangören öppnar `/#admin` och loggar in med Google.
- Vite + TypeScript, Firebase Firestore (realtid) + Authentication. Sidan ligger på GitHub Pages: <https://viktorvol.github.io/schnitzelrundan/> (admin: `…/schnitzelrundan/#admin`).

Bygginstruktion och facit: [CLAUDE.md](CLAUDE.md) och [reference/prototype.html](reference/prototype.html).

## Kom igång lokalt (emulator, inga riktiga nycklar)

Kräver Node 20+ och Java 21 (för Firebase-emulatorn).

```bash
npm install
npm run emulators        # terminal 1: Firestore + Auth-emulator, UI på http://localhost:4000
npm run seed:emu         # terminal 2: skapar config/event
npm run dev:emu          # terminal 2: appen på http://localhost:5173
```

Admin i emulatorn: öppna `http://localhost:5173/#admin`, klicka "Logga in med Google" och lägg till ett konto med e-post `admin@example.com` i emulatorns popup.

```bash
npm test                 # uträkningar (vitest)
npm run test:rules       # säkerhetsreglerna mot emulatorn
```

## Sätt upp Firebase (en gång)

1. Skapa ett projekt på <https://console.firebase.google.com> (Spark/gratis räcker).
2. **Firestore Database** → Create database → *production mode*, region `eur3` eller `europe-north1`.
3. **Authentication** → Sign-in method → aktivera **Anonymous** och **Google**.
4. **Project settings → General → Your apps** → lägg till en *Web app*. Kopiera `apiKey`, `authDomain`, `projectId`, `appId`.
5. Kopiera `.env.example` till `.env` och fyll i värdena + `VITE_ADMIN_EMAIL` (arrangörens Google-e-post).
6. Seed: antingen `npm run seed` (kräver `gcloud auth application-default login`), eller öppna `/#admin` efter första deployen och klicka **Skapa kvällen**.

7. **Authentication → Settings → Authorized domains** → lägg till `viktorvol.github.io` (annars fungerar inte Google-inloggningen på GitHub Pages).
8. **Firestore Database → Rules** → klistra in innehållet i `firestore.rules` och byt `__ADMIN_EMAIL__` mot arrangörens e-post (eller låt workflowen göra det, se nedan).

## Deploy via GitHub Actions

Workflowen `.github/workflows/deploy.yml` kör tester, bygger och lägger ut sidan på **GitHub Pages** vid varje push till `main` (Settings → Pages → Source: *GitHub Actions*).

**Repo → Settings → Secrets and variables → Actions → Variables:**

| Namn | Värde |
|---|---|
| `VITE_FIREBASE_API_KEY` | från webbappens config |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<projekt>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | projekt-ID |
| `VITE_FIREBASE_APP_ID` | från webbappens config |
| `VITE_ADMIN_EMAIL` | arrangörens Google-e-post |

Värdena är inte hemliga (de syns ändå i den publicerade sidan), så de ligger som *variables*, inte *secrets*.

**Valfritt – deploya Firestore-reglerna automatiskt:** lägg till secret `FIREBASE_SERVICE_ACCOUNT` med JSON-nyckeln för ett service account (Google Cloud Console → IAM → Service Accounts, rollerna **Firebase Rules Admin** och **Service Usage Consumer** → Keys → Add key → JSON). Utan den hoppas regelsteget över och du klistrar in reglerna i konsolen själv. **Committa aldrig nyckelfilen.**

Alternativ hosting: `firebase.json` är fortfarande uppsatt för Firebase Hosting (`npx firebase login`, `npx firebase use --add`, `npm run deploy`).

## Under kvällen

- Bara de som har gett minst ett betyg räknas som domare (att bara välja karaktär räcker inte). Karaktärerna ändras, läggs till och tas bort i adminpanelen (sparas i `config/event.characters`); standardlistan finns i `src/characters.ts`. Gamla/testdomare tas bort med ✕ i domarpanelen (bara admin).
- Wrapped öppnas automatiskt hos alla när samtliga domare är klara (minst 2). Den som bara skrivit sitt namn räknas alltså också – kommer någon sent kan de hoppa över de ställen de missat.
- "Starta Wrapped för alla nu" tvingar fram prisutdelningen; "Stäng Wrapped" och "Tillbaka till automatiskt" finns också.
- "✎ Byt namn" på betygskortet byter namn på ett stopp mitt i kvällen. Betygen ligger kvar.
- "Förhandsvisa med simulerade betyg" visar Wrapped med påhittad data – bara hos admin, inget skrivs till databasen.
- Logga in som arrangör **innan** du börjar rösta, annars hamnar dina första betyg på en anonym användare.
- Ny kväll: tryck **Rensa alla svar** i adminpanelen. Alla betyg och karaktärsval tas bort (även dina) och Wrapped går tillbaka till automatiskt läge. Öppna telefoner nollställs direkt.
