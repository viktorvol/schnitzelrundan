// Start, routing (#admin) och rendering av röstvyn + adminpanelen.
import './style.css';
import type { User } from 'firebase/auth';
import {
  G, P, SC, STOPS, DEFAULT_CONFIG, ok, avg, fp, norm, unit, done, filled, isJudge, judgeList, doneCount,
  allDone, isOpen as openFor, type Config, type Rating, type Votes, type Param,
} from './model';
import { db, watchUser, isOwner as ownerOf, signInGoogle, signOut, configured } from './firebase';
import { initWrapped, renderCer, simulate, simActive } from './wrapped';
import { $, esc } from './dom';

interface Mine { nick: string; s: Record<string, Rating>; u: number }

let user: User | null = null, me: string | null = null, isOwner = false;
let cfg: Config | null = null, cfgMissing = false, votes: Votes = {};
let mine: Mine = { nick: '', s: {}, u: 0 }, mineLoaded = false, sel = 0;
let saveT: number | undefined, saving = false, dirty = false, rateKey = '', renaming = false, listening = false;

const status = (t: string) => { const s = $('status'); s.textContent = t; s.classList.toggle('hide', !t); };
const admin = () => location.hash === '#admin';
const names = () => cfg?.restaurants ?? [];
const isOpen = () => openFor(cfg, votes, names().length || STOPS);
const locked = () => isOpen();
const unl = () => Math.max(0, Math.min(mine.u || 0, names().length - 1));
const errMsg = (e: unknown) => (e as Error)?.message || String(e);

/* ---------- vy ---------- */
function setView() {
  const a = admin() && isOwner;
  for (const e of document.querySelectorAll('.v-admin')) e.classList.toggle('hide', !a);
  $('owner').classList.toggle('hide', !a || !cfg);
  $('setup').classList.toggle('hide', !a || !cfgMissing);
  $('lead').textContent = a
    ? 'Du är domare som alla andra – och arrangör. Din panel ligger längst ner.'
    : 'Fem ställen, ett i taget. Betygsätt allt för att låsa upp nästa – vinnaren avslöjas på prisutdelningen.';
  renderAuth();
  rateKey = '';
  render();
}

function renderAuth() {
  const show = admin() && !isOwner && !!user;
  $('authbox').classList.toggle('hide', !show);
  if (!show || !user) return;
  const anon = user.isAnonymous;
  $('authmsg').textContent = anon
    ? 'Logga in med arrangörens Google-konto för att få adminpanelen. Gör det innan du börjar rösta.'
    : `Inloggad som ${user.email ?? 'okänt konto'} – det kontot är inte arrangör.`;
  $('glogin').textContent = anon ? 'Logga in med Google' : 'Byt Google-konto';
  $('logout').classList.toggle('hide', anon);
}

/* ---------- röstning ---------- */
function renderStops() {
  const u = unl();
  $('stops').innerHTML = names().map((n, i) => i <= u
    ? `<button class="stop" data-i="${i}" aria-current="${i === sel}"><b>Stopp ${i + 1}</b><span>${esc(n)}</span>${mine.s['r' + i]?.skip ? '<i aria-label="överhoppad">–</i>' : done(mine, i) ? '<i aria-label="klar">✓</i>' : ''}</button>`
    : `<button class="stop lockd" disabled aria-label="Stopp ${i + 1}, låst"><b>Stopp ${i + 1}</b><span>???</span><i aria-hidden="true">🔒</i></button>`).join('');
}

function ctrl(p: Param) {
  const dis = locked() ? 'disabled' : '';
  if (p.t === 'r5') return `<div class="scale" role="group" aria-label="${esc(p.n)}">${[1, 2, 3, 4, 5].map(v => `<button data-k="${p.k}" data-v="${v}" aria-label="${esc(p.n)} ${v}" ${dis}>${v}</button>`).join('')}</div>`;
  if (p.t === 'pct') return `<input class="rng" type="range" min="0" max="100" step="5" value="50" data-k="${p.k}" aria-label="${esc(p.n)} i procent" ${dis}><div class="ends"><span>0 %</span><span>100 %</span></div>`;
  if (p.t === 'temp') return `<input class="rng" type="range" min="-5" max="20" step="0.5" value="6" data-k="${p.k}" aria-label="${esc(p.n)} i grader" ${dis}><div class="ends"><span>−5 °C</span><span>20 °C</span></div>`;
  return `<label class="kr"><input type="number" inputmode="numeric" min="0" max="2000" placeholder="0" data-k="${p.k}" aria-label="${esc(p.n)} i kronor" ${dis}><span>kr</span></label>`;
}

function renderRate() {
  if (!names().length) { $('rate').innerHTML = ''; return; }
  const sk = !!mine.s['r' + sel]?.skip;
  const key = [sel, locked(), names()[sel], sk, renaming, isOwner].join('|');
  if (key === rateKey) { paintRate(); return; }
  rateKey = key;
  const head = renaming
    ? `<div class="rhead ren"><label for="rn" class="hint" style="margin:0">Nytt namn på stopp ${sel + 1}</label><input id="rn" maxlength="40" value="${esc(names()[sel])}"><button class="nbtn" id="rns">Spara</button><button class="sbtn" id="rnc">Avbryt</button></div>`
    : `<div class="rhead"><h2>${esc(names()[sel])}</h2>${isOwner && admin() ? '<button class="sbtn" id="ren">✎ Byt namn</button>' : ''}<span class="avg" id="ravg"></span></div>`;
  if (sk) {
    $('rate').innerHTML = head + `<p class="skipd">Du hoppade över det här stället – det räknas inte in i dina betyg.</p><div class="next">${locked() ? '' : '<button class="sbtn" id="unskip">Betygsätt ändå</button>'}${sel < unl() ? '<button class="nbtn" id="gonext">Till nästa ställe →</button>' : ''}</div>`;
    return;
  }
  $('rate').innerHTML = head
    + G.map(g => `<h3 class="grp">${esc(g.g)}</h3>` + g.ps.map(p => `<div class="param"><div class="ptop"><div><strong>${esc(p.n)}</strong>${p.d ? ` <small>${esc(p.d)}</small>` : ''}</div><em id="v-${p.k}">–</em></div>${ctrl(p)}</div>`).join('')).join('')
    + (locked()
      ? '<p class="lock">Röstningen är stängd – prisutdelningen pågår.</p>'
      : '<div class="next"><span id="prog"></span><button class="nbtn" id="nbtn"></button></div><p class="skiprow"><button class="sbtn" id="skipb">Hoppa över det här stället</button><span>Var du inte med här? Hoppa över så låses nästa upp.</span></p>');
  paintRate();
}

function paintRate() {
  const r = mine.s['r' + sel] || {};
  for (const b of $('rate').querySelectorAll<HTMLButtonElement>('.scale button')) {
    const v = (r[b.dataset.k!] as number) || 0, n = +b.dataset.v!;
    b.classList.toggle('on', n < v); b.classList.toggle('hit', n === v); b.setAttribute('aria-pressed', String(n === v));
  }
  for (const i of $('rate').querySelectorAll<HTMLInputElement>('input[data-k]')) {
    const v = r[i.dataset.k!];
    i.classList.toggle('unset', !ok(v));
    if (document.activeElement !== i) i.value = ok(v) ? String(v) : (i.type === 'number' ? '' : i.defaultValue);
  }
  for (const p of P) { const e = document.getElementById('v-' + p.k); if (e) e.textContent = ok(r[p.k]) ? unit(p, r[p.k] as number).replace(' / 5', '') : '–'; }
  const s = SC.filter(p => ok(r[p.k])).map(p => norm(p, r[p.k] as number));
  const a = document.getElementById('ravg');
  if (a) a.textContent = s.length ? `Din poäng: ${fp(avg(s) * 100)}` : 'Inte betygsatt än';
  const pr = document.getElementById('prog'), nb = document.getElementById('nbtn') as HTMLButtonElement | null;
  if (!pr || !nb) return;
  const n = filled(r), all = n === P.length, last = sel >= names().length - 1, opened = sel < unl();
  pr.textContent = `${n} av ${P.length} betyg`;
  nb.disabled = !all || last || opened;
  nb.textContent = !all ? 'Betygsätt allt för att låsa upp nästa ställe'
    : last ? 'Alla ställen klara – vänta på prisutdelningen 🏆'
    : opened ? 'Nästa ställe är redan upplåst' : 'Klar! Visa nästa ställe →';
}

function setVal(k: string, v: number | null) {
  if (locked()) return;
  if (!mineLoaded) { status('Laddar dina betyg, prova igen om en sekund.'); return; }
  const r: Rating = mine.s['r' + sel] = { ...(mine.s['r' + sel] || {}) };
  delete r.skip;
  if (ok(v)) r[k] = v; else delete r[k];
  paintRate(); renderStops(); renderJudges(); queueSave();
}

function renderJudges() {
  const all: Votes = { ...votes };
  if (me && mineLoaded) all[me] = { nick: mine.nick, s: mine.s, u: mine.u };
  const n = names().length || STOPS;
  const list = Object.entries(all).filter(([, v]) => isJudge(v));
  $('judges').innerHTML = list.length
    ? list.map(([id, v]) => { const c = Array.from({ length: n }, (_, i) => i).filter(i => done(v, i)).length; return `<li>${esc(v.nick || 'Namnlös')}${id === me ? ' (du)' : ''} · <b>${c}/${n}</b></li>`; }).join('')
    : '<li>Ingen har röstat än</li>';
}

/* ---------- admin ---------- */
function renderOwner() {
  if (!isOwner || !admin() || !cfg) return;
  const box = $('names');
  if (!box.contains(document.activeElement))
    box.innerHTML = names().map((n, i) => `<div><label for="n${i}">Stopp ${i + 1}</label><input id="n${i}" data-i="${i}" value="${esc(n)}" maxlength="40"></div>`).join('');
  const jn = $<HTMLInputElement>('jn');
  if (document.activeElement !== jn) jn.value = cfg.judges ? String(cfg.judges) : '';
  const n = names().length || STOPS;
  const st = cfg.stage > 0 ? 'Wrapped är öppet för alla' : cfg.stage < 0 ? 'Wrapped är stängt'
    : allDone(cfg, votes, n) ? 'Alla klara – Wrapped visas' : 'Automatiskt: Wrapped öppnas när alla är klara';
  $('ostat').textContent = `${doneCount(votes, n)} av ${Math.max(judgeList(votes).length, cfg.judges || 0)} domare klara · ${st}`;
  $('start').classList.toggle('hide', cfg.stage > 0);
  $('stopw').classList.toggle('hide', !isOpen());
  $('autow').classList.toggle('hide', !cfg.stage);
}

function render() {
  if (!cfg) { renderJudges(); return; }
  if (sel >= names().length) sel = 0;
  if (sel > unl()) sel = unl();
  renderStops(); renderRate(); renderJudges(); renderOwner(); renderCer();
}

/* ---------- sparande ---------- */
function queueSave() { dirty = true; clearTimeout(saveT); saveT = window.setTimeout(save, 500); }
async function save() {
  if (!me || !mineLoaded || saving) return;
  saving = true; dirty = false;
  try {
    await db.doc('votes/' + me).set({ nick: mine.nick.slice(0, 24), s: mine.s, u: Math.min(Math.max(0, mine.u || 0), STOPS - 1) });
    if ($('status').textContent?.startsWith('Kunde inte spara')) status('');
  } catch (e) { status('Kunde inte spara: ' + errMsg(e)); }
  saving = false;
  if (dirty) queueSave();
}
async function setCfg(patch: Partial<Config>) {
  try { await db.doc('config/event').update(patch); } catch (e) { status('Kunde inte spara: ' + errMsg(e)); }
}

/** Läser in eget dokument från servern (inte cache) innan första skrivningen. */
async function loadMine(uid: string) {
  try {
    const d = await db.doc('votes/' + uid).getFromServer();
    if (uid !== me) return;
    if (d) {
      const typed = mine.nick;
      mine = { nick: d.nick || '', s: structuredClone(d.s || {}), u: d.u || 0 };
      if (typed && !d.nick) mine.nick = typed;
    }
    mineLoaded = true;
    sel = unl(); rateKey = '';
    const nick = $<HTMLInputElement>('nick');
    if (document.activeElement !== nick) nick.value = mine.nick;
    if (dirty) queueSave();
    render();
  } catch (e) {
    if (uid !== me) return;
    status('Kunde inte läsa dina betyg: ' + errMsg(e) + ' – försöker igen…');
    setTimeout(() => loadMine(uid), 3000);
  }
}

function listen() {
  if (listening) return;
  listening = true;
  const t = setTimeout(() => { if (!cfg && !cfgMissing) status('Får inget svar från servern. Kolla uppkopplingen.'); }, 10000);
  db.collection('config').onSnapshot(s => {
    const d = s.docs.find(x => x.id === 'event');
    if (!d) {
      if (!s.fromCache) { clearTimeout(t); cfg = null; cfgMissing = true; status('Arrangören har inte satt upp kvällen än.'); setView(); }
      return;
    }
    clearTimeout(t);
    const raw = d.data();
    cfg = { ...DEFAULT_CONFIG, ...raw, restaurants: Array.isArray(raw.restaurants) && raw.restaurants.length ? raw.restaurants : DEFAULT_CONFIG.restaurants };
    const wasMissing = cfgMissing; cfgMissing = false;
    if (!$('status').textContent?.startsWith('Kunde inte')) status('');
    if (wasMissing) setView(); else render();
  }, e => status('Kunde inte läsa: ' + errMsg(e)));
  db.collection('votes').onSnapshot(s => {
    votes = {};
    for (const d of s.docs) votes[d.id] = d.data();
    render();
  }, e => status('Kunde inte läsa betyg: ' + errMsg(e)));
}

/* ---------- händelser ---------- */
function goTo(i: number) { sel = i; renderStops(); renderRate(); renderJudges(); scrollTo({ top: 0, behavior: 'smooth' }); }

$('stops').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.stop');
  if (!b || b.disabled) return;
  sel = +b.dataset.i!; renaming = false; renderStops(); renderRate();
});
$('rate').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLButtonElement>('.scale button');
  if (b) { setVal(b.dataset.k!, +b.dataset.v!); return; }
  const id = t.id;
  if (id === 'ren') { renaming = true; renderRate(); $<HTMLInputElement>('rn')?.focus(); return; }
  if (id === 'rnc') { renaming = false; renderRate(); return; }
  if (id === 'rns') {
    const v = $<HTMLInputElement>('rn').value.trim();
    if (v) { const a = [...names()]; a[sel] = v; setCfg({ restaurants: a }); }
    renaming = false; renderRate(); return;
  }
  if (id === 'gonext') { goTo(sel + 1); return; }
  if ((id === 'skipb' || id === 'unskip') && !locked() && mineLoaded) {
    if (id === 'unskip') { mine.s['r' + sel] = {}; queueSave(); renderStops(); renderRate(); renderJudges(); return; }
    mine.s['r' + sel] = { skip: true };
    if (sel < names().length - 1) mine.u = Math.max(mine.u || 0, sel + 1);
    queueSave();
    goTo(sel < names().length - 1 ? mine.u : sel);
    return;
  }
  if (id !== 'nbtn' || locked() || !mineLoaded) return;
  if (!done(mine, sel) || sel >= names().length - 1) return;
  mine.u = Math.max(mine.u || 0, sel + 1);
  queueSave();
  goTo(mine.u);
});
$('rate').addEventListener('keydown', e => {
  const t = e.target as HTMLElement;
  if (t.id === 'rn' && e.key === 'Enter') $('rns').click();
  if (t.id === 'rn' && e.key === 'Escape') $('rnc').click();
});
$('rate').addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (!t.dataset.k) return;
  setVal(t.dataset.k, t.value === '' ? null : +t.value);
});
$('nick').addEventListener('input', e => {
  mine.nick = (e.target as HTMLInputElement).value.trim().slice(0, 24);
  renderJudges();
  if (mineLoaded) queueSave(); else dirty = true;
});
$('names').addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (!t.dataset.i) return;
  const a = [...names()]; a[+t.dataset.i] = t.value.trim() || `Restaurang ${+t.dataset.i + 1}`;
  setCfg({ restaurants: a });
});
$('jn').addEventListener('change', e => { const n = Math.round(+(e.target as HTMLInputElement).value); setCfg({ judges: n > 0 ? Math.min(n, 50) : 0 }); });
$('start').addEventListener('click', () => setCfg({ stage: 1 }));
$('stopw').addEventListener('click', () => setCfg({ stage: -1 }));
$('autow').addEventListener('click', () => setCfg({ stage: 0 }));
$('simb').addEventListener('click', () => { if (isOwner) simulate(); });
$('mkcfg').addEventListener('click', async () => {
  try { await db.doc('config/event').set({ ...DEFAULT_CONFIG }); } catch (e) { status('Kunde inte skapa: ' + errMsg(e)); }
});
$('glogin').addEventListener('click', async () => {
  try { await signInGoogle(); }
  catch (e) {
    const code = (e as { code?: string }).code;
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') status('Inloggningen misslyckades: ' + errMsg(e));
  }
});
$('logout').addEventListener('click', () => signOut());
addEventListener('hashchange', setView);

initWrapped({
  names,
  votes: () => votes,
  me: () => me,
  isOpen,
  onSimClose: () => { rateKey = ''; render(); },
});

/* ---------- start ---------- */
if (!configured) {
  status('Firebase är inte konfigurerat. Fyll i .env (se .env.example) och bygg om.');
} else {
  watchUser(u => {
    user = u;
    isOwner = ownerOf(u);
    if (u.uid !== me) {
      clearTimeout(saveT);
      me = u.uid; mineLoaded = false; saving = false;
      mine = { nick: mine.nick, s: {}, u: 0 }; sel = 0; rateKey = ''; renaming = false;
      listen();
      loadMine(u.uid);
    }
    if (!isOwner && simActive()) $('cx')?.click();
    setView();
  }, e => status('Kunde inte logga in: ' + errMsg(e)));
}
