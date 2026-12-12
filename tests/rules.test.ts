// Säkerhetsreglerna mot Firestore-emulatorn. Körs med: npm run test:rules
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

const ADMIN = 'admin@example.com';
let env: RulesTestEnvironment;
const vote = { nick: 'Kalle', s: { r0: { smak: 4 } }, u: 0 };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-schnitzel',
    firestore: { rules: readFileSync('firestore.rules', 'utf8').replaceAll('__ADMIN_EMAIL__', ADMIN), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), 'config/event'), { restaurants: ['A', 'B', 'C', 'D', 'E'], stage: 0, judges: 0 });
    await setDoc(doc(c.firestore(), 'votes/bob'), vote);
  });
});

const anon = (uid: string) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const admin = () => env.authenticatedContext('adm', { email: ADMIN, email_verified: true }).firestore();

describe('kompis (anonym)', () => {
  it('kan läsa config och andras röster', async () => {
    await assertSucceeds(getDoc(doc(anon('alice'), 'config/event')));
    await assertSucceeds(getDoc(doc(anon('alice'), 'votes/bob')));
  });
  it('kan skriva sitt eget dokument', () => assertSucceeds(setDoc(doc(anon('alice'), 'votes/alice'), vote)));
  it('kan inte skriva någon annans', async () => {
    await assertFails(setDoc(doc(anon('alice'), 'votes/bob'), vote));
    await assertFails(deleteDoc(doc(anon('alice'), 'votes/bob')));
  });
  it('kan inte skriva config', () => assertFails(updateDoc(doc(anon('alice'), 'config/event'), { stage: 1 })));
  it('kan inte skriva ogiltig data', async () => {
    await assertFails(setDoc(doc(anon('alice'), 'votes/alice'), { ...vote, nick: 'x'.repeat(25) }));
    await assertFails(setDoc(doc(anon('alice'), 'votes/alice'), { ...vote, hack: true }));
    await assertFails(setDoc(doc(anon('alice'), 'votes/alice'), { ...vote, u: 9 }));
  });
});

describe('utloggad', () => {
  it('kan inte läsa', () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/event'))));
});

describe('arrangör', () => {
  it('kan skriva config', () => assertSucceeds(updateDoc(doc(admin(), 'config/event'), { stage: 1 })));
  it('kan ta bort röster', () => assertSucceeds(deleteDoc(doc(admin(), 'votes/bob'))));
  it('fel e-post är inte admin', () =>
    assertFails(updateDoc(doc(env.authenticatedContext('x', { email: 'annan@example.com', email_verified: true }).firestore(), 'config/event'), { stage: 1 })));
  it('overifierad e-post är inte admin', () =>
    assertFails(updateDoc(doc(env.authenticatedContext('y', { email: ADMIN, email_verified: false }).firestore(), 'config/event'), { stage: 1 })));
});
