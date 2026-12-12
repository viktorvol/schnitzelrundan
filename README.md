# Schnitzelrundan 🍽️

Mobilwebbapp där kompisgänget betygsätter fem schnitzelställen under en kväll och avslutar med en prisutdelning i stories-format ("Schnitzel Wrapped").

- Kompisar öppnar länken och loggas in anonymt – inget konto behövs.
- Arrangören öppnar `/#admin` och loggar in med Google.
- Vite + TypeScript, Firebase Firestore (realtid) + Authentication, Firebase Hosting.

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

Hosting-domänerna `<projekt>.web.app` och `<projekt>.firebaseapp.com` ligger redan under *Authentication → Settings → Authorized domains*. Lägg till en egen domän där om du använder en.

## Deploy via GitHub Actions

Workflowen `.github/workflows/deploy.yml` kör tester, bygger och deployar hosting + Firestore-regler vid push till `main`.

**Repo → Settings → Secrets and variables → Actions:**

| Typ | Namn | Värde |
|---|---|---|
| Variable | `VITE_FIREBASE_API_KEY` | från webbappens config |
| Variable | `VITE_FIREBASE_AUTH_DOMAIN` | `<projekt>.firebaseapp.com` |
| Variable | `VITE_FIREBASE_PROJECT_ID` | projekt-ID |
| Variable | `VITE_FIREBASE_APP_ID` | från webbappens config |
| Variable | `VITE_ADMIN_EMAIL` | arrangörens Google-e-post |
| Secret | `FIREBASE_SERVICE_ACCOUNT` | hela JSON-nyckeln för ett service account (se nedan) |

Service account: Google Cloud Console → IAM → Service Accounts → skapa ett konto med rollerna **Firebase Hosting Admin**, **Firebase Rules Admin**, **Service Usage Consumer** och **Service Account User** → Keys → Add key → JSON. Klistra in innehållet som secret. **Committa aldrig nyckelfilen.**

Manuell deploy från datorn: `npx firebase login`, `npx firebase use --add`, sedan `npm run deploy`.

## Under kvällen

- Admin sätter "Antal domare i kväll". Wrapped öppnas automatiskt hos alla när så många domare har gjort klart (minst 2).
- "Starta Wrapped för alla nu" tvingar fram prisutdelningen; "Stäng Wrapped" och "Tillbaka till automatiskt" finns också.
- "✎ Byt namn" på betygskortet byter namn på ett stopp mitt i kvällen. Betygen ligger kvar.
- "Förhandsvisa med simulerade betyg" visar Wrapped med påhittad data – bara hos admin, inget skrivs till databasen.
- Logga in som arrangör **innan** du börjar rösta, annars hamnar dina första betyg på en anonym användare.
- Ny kväll: töm `votes` i Firestore-konsolen och sätt `stage` till 0.
