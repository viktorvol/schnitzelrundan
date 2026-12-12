// Firebase-init, inloggning och en liten db-adapter i samma form som prototypens claude.use('db').
import { initializeApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, onIdTokenChanged, signInAnonymously, signOut as fbSignOut,
  GoogleAuthProvider, linkWithPopup, signInWithPopup, signInWithRedirect, signInWithCredential, type User, type AuthError,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, collection as fsCollection, doc as fsDoc,
  onSnapshot, setDoc, updateDoc, deleteDoc, getDocFromServer, type DocumentData,
} from 'firebase/firestore';

const env = import.meta.env;
export const ADMIN_EMAIL = String(env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();
export const configured = !!(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'missing',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'missing',
  appId: env.VITE_FIREBASE_APP_ID,
});
export const auth = getAuth(app);
const fs = getFirestore(app);
if (env.VITE_USE_EMULATOR === '1') {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(fs, host, 8080);
}

/** Anropar cb vid varje inloggningsbyte. Loggar in anonymt automatiskt om ingen är inloggad. */
export function watchUser(cb: (u: User) => void, onError: (e: unknown) => void) {
  onIdTokenChanged(auth, u => {
    if (u) cb(u);
    else signInAnonymously(auth).catch(onError);
  });
}
export const isOwner = (u: User | null) => !!u && !u.isAnonymous && !!u.email && u.email.toLowerCase() === ADMIN_EMAIL;

/** Google-inloggning för arrangören. Försöker koppla ihop med den anonyma sessionen först. */
export async function signInGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cur = auth.currentUser;
  if (cur?.isAnonymous) {
    try { await linkWithPopup(cur, provider); await cur.getIdToken(true); return; }
    catch (e) {
      const err = e as AuthError;
      if (err.code === 'auth/credential-already-in-use' || err.code === 'auth/email-already-in-use') {
        const cred = GoogleAuthProvider.credentialFromError(err);
        if (cred) {
          // Google-kontot finns redan: byt till det. Det anonyma (oftast tomma) dokumentet tas bort så att
          // det inte räknas som en extra domare som aldrig blir klar.
          await deleteDoc(fsDoc(fs, 'votes/' + cur.uid)).catch(() => {});
          await signInWithCredential(auth, cred);
          return;
        }
      }
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, provider);
      if (err.code !== 'auth/provider-already-linked') throw e;
    }
  }
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    const code = (e as AuthError).code;
    // Mobilwebbläsare som blockerar popup-fönster: gå via omdirigering i stället.
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, provider);
    throw e;
  }
}
export const signOut = () => fbSignOut(auth);

// ---- db-adapter ----
export interface Snap { docs: { id: string; data: () => DocumentData }[]; fromCache: boolean; removed: string[] }
export const db = {
  collection: (path: string) => ({
    onSnapshot: (next: (s: Snap) => void, err: (e: Error) => void) =>
      onSnapshot(fsCollection(fs, path), s => next({
        docs: s.docs, fromCache: s.metadata.fromCache,
        removed: s.docChanges().filter(c => c.type === 'removed').map(c => c.doc.id),
      }), err),
  }),
  doc: (path: string) => {
    const ref = fsDoc(fs, path);
    return {
      set: (data: DocumentData) => setDoc(ref, data),
      update: (data: DocumentData) => updateDoc(ref, data),
      delete: () => deleteDoc(ref),
      /** Läser direkt från servern, aldrig från cache. */
      getFromServer: async () => { const s = await getDocFromServer(ref); return s.exists() ? s.data() : null; },
    };
  },
};
