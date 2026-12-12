// Skapar config/event en gång. Rör inget som redan finns.
//   Mot emulatorn:  npm run seed -- --emulator
//   Mot riktiga projektet: logga in med "gcloud auth application-default login"
//   eller sätt GOOGLE_APPLICATION_CREDENTIALS till en service-account-fil (committa den aldrig).
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { loadEnv } from './env.mjs';
const emu = process.argv.includes('--emulator');
const env = loadEnv(emu ? '.env.emulator' : '.env');
if (emu) process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
const projectId = env.VITE_FIREBASE_PROJECT_ID;
if (!projectId) { console.error('VITE_FIREBASE_PROJECT_ID saknas.'); process.exit(1); }
initializeApp(emu ? { projectId } : { projectId, credential: applicationDefault() });
const ref = getFirestore().doc('config/event');
const snap = await ref.get();
if (snap.exists) { console.log('config/event finns redan:', snap.data()); process.exit(0); }
await ref.set({ restaurants: [1, 2, 3, 4, 5].map(i => `Restaurang ${i}`), stage: 0, judges: 0 });
console.log('config/event skapad i', projectId);
