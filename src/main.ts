// Start, routing (#admin) och rendering: karaktärsval, röstvy och adminpanel.
import './style.css';
import type { User } from 'firebase/auth';
import {
  G, P, SC, STOPS, DEFAULT_CONFIG, ok, avg, norm, unit, done, filled, isPresent, judgeList, doneCount,
  allDone, isOpen as openFor, type Config, type Rating, type Votes, type Param, type Character,
} from './model';
import { characters, charOf, displayName, avatar, newCharId } from './characters';
import { db, watchUser, isOwner as ownerOf, signInGoogle, signOut, configured } from './firebase';
import { initWrapped, renderCer, simulate, simActive } from './wrapped';
import { $, esc } from './dom';

interface Mine { nick: string; s: Record<string, Rating>; u: number }

const GROUP_ICON: Record<string, string> = { 'Schnitzel': '🍽️', 'Lokal': '🪑', 'Grädde på moset': '🍺' };

let user: User | null = null, me: string | null = null, isOwner = false;
let cfg: Config | null = null, cfgMissing = false, votes: Votes = {};
let mine: Mine = { nick: '', s: {}, u: 0 }, mineLoaded = false, sel = 0;
let saveT: number | undefined, saving = false, dirty = false, rateKey = '', renaming = false, listening = false;
/** true när man själv valt att byta karaktär (annars visas valet bara när man saknar karaktär) */
let picking = false;

const status = (t: string) => { const s = $('status'); s.textContent = t; s.classList.toggle('hide', !t); };
const admin = () => location.hash === '#admin';
const names = () => cfg?.restaurants ?? [];
const chars = () => characters(cfg);
const myChar = () => charOf(chars(), mine.nick);
const isOpen = () => openFor(cfg, votes, names().length || STOPS);
const locked = () => isOpen();
const unl = () => Math.max(0, Math.min(mine.u || 0, names().length - 1));
const errMsg = (e: unknown) => (e as Error)?.message || String(e);
/** Karaktärsvalet visas när kvällen finns, eget dokument är inläst och man saknar (giltig) karaktär. */
const showPicker = () => !!cfg && mineLoaded && (picking || !myChar());

/* ---------- vy ---------- */
function setView() {
  rateKey = '';
  render();
}
function renderAdminVisibility() {
  const a = admin() && isOwner;
  $('owner').classList.toggle('hide', !a || !cfg);
  $('setup').classList.toggle('hide', !a || !cfgMissing);
}

function renderAuth() {
  const show = admin() && !isOwner && !!user;
  const box = $('authbox');
  box.classList.toggle('hide', !show);
  // Inloggningsrutan följer med till karaktärsvalet så arrangören kan logga in först.
  const host = showPicker() ? $('onbslot') : $('authslot');
  if (box.parentElement !== host) host.appendChild(box);
  if (!show || !user) return;
  const anon = user.isAnonymous;
  $('authmsg').textContent = anon
    ? 'Logga in med arrangörens Google-konto för att få adminpanelen.'
    : `Inloggad som ${user.email ?? 'okänt konto'} – det kontot är inte arrangör.`;
  $('glogin').textContent = anon ? 'Logga in med Google' : 'Byt Google-konto';
  $('logout').classList.toggle('hide', anon);
}

/* ---------- karaktärsval ---------- */
function takenBy(id: string) {
  return Object.entries(votes).find(([uid, v]) => uid !== me && v?.nick === id);
}
function renderPicker() {
  const on = showPicker();
  $('onb').classList.toggle('hide', !on);
  $('app').classList.toggle('hide', on);
  $('onbx').classList.toggle('hide', !(picking && myChar()));
  if (!on) return;
  $('chars').innerHTML = chars().map(c => {
    const taken = !!takenBy(c.id), mineC = mine.nick === c.id;
    return `<button class="char${mineC ? ' mine' : ''}" data-id="${esc(c.id)}" role="listitem" ${taken ? 'disabled' : ''}>
      <span class="av" aria-hidden="true">${esc(c.emoji)}</span>
      <span class="who"><b>${esc(c.name)}</b><small>${esc(c.title)}</small>${c.who ? `<small class="real">${esc(c.who)}</small>` : ''}</span>
      ${mineC ? '<em>Du</em>' : taken ? '<em>Tagen</em>' : ''}</button>`;
  }).join('') || '<p class="hint center">Inga karaktärer än.</p>';
}
function renderMe() {
  const c = myChar(), b = $('mebtn');
  b.classList.toggle('hide', !c);
  if (!c) return;
  b.innerHTML = `<span aria-hidden="true">${esc(c.emoji)}</span><span>${esc(c.name.split(' ')[0])}</span>`;
  b.title = c.name;
}

/* ---------- röstning ---------- */
function renderStops() {
  const u = unl();
  $('stops').innerHTML = names().map((n, i) => {
    const lockd = i > u, skip = !!mine.s['r' + i]?.skip, dn = !skip && done(mine, i);
    const cls = ['st', i <= u ? 'reached' : '', lockd ? 'lock' : '', skip ? 'skip' : '', dn ? 'done' : '', i === sel ? 'cur' : ''].filter(Boolean).join(' ');
    const dot = lockd ? '🔒' : skip ? '–' : dn ? '✓' : String(i + 1);
    const label = lockd ? `Stopp ${i + 1}, låst` : `Stopp ${i + 1}: ${n}`;
    return `<button class="${cls}" data-i="${i}" ${lockd ? 'disabled' : ''} aria-label="${esc(label)}" ${i === sel ? 'aria-current="step"' : ''}><span class="dot" aria-hidden="true">${dot}</span><span class="lbl" aria-hidden="true">${lockd ? '???' : esc(n)}</span></button>`;
  }).join('');
}

function ctrl(p: Param) {
  const dis = locked() ? 'disabled' : '';
  if (p.t === 'r5') return `<div class="scale" role="group" aria-label="${esc(p.n)}">${[1, 2, 3, 4, 5].map(v => `<button data-k="${p.k}" data-v="${v}" aria-label="${esc(p.n)} ${v}" ${dis}>${v}</button>`).join('')}</div>`;
  if (p.t === 'pct') return `<input class="rng" type="range" min="0" max="100" step="5" value="50" data-k="${p.k}" aria-label="${esc(p.n)} i procent" ${dis}><div class="ends"><span>0 %</span><span>100 %</span></div>`;
  if (p.t === 'temp') return `<input class="rng" type="range" min="-5" max="20" step="0.5" value="6" data-k="${p.k}" aria-label="${esc(p.n)} i grader" ${dis}><div class="ends"><span>−5 °C</span><span>20 °C</span></div>`;
  return `<label class="kr"><input type="number" inputmode="numeric" min="0" max="2000" placeholder="0" data-k="${p.k}" aria-label="${esc(p.n)} i kronor" ${dis}><span>kr</span></label>`;
}

function renderRate() {
  $('rate').classList.toggle('hide', !names().length);
  if (!names().length) { $('rate').innerHTML = ''; return; }
  const sk = !!mine.s['r' + sel]?.skip;
  const key = [sel, locked(), names()[sel], sk, renaming, isOwner, admin()].join('|');
  if (key === rateKey) { paintRate(); return; }
  rateKey = key;
  const kicker = `<p class="kicker">Stopp ${sel + 1} av ${names().length}</p>`;
  const head = renaming
    ? `<div class="rhead ren"><label for="rn">Nytt namn på stopp ${sel + 1}</label><input id="rn" maxlength="40" value="${esc(names()[sel])}"><button class="nbtn" id="rns">Spara</button><button class="sbtn" id="rnc">Avbryt</button></div>`
    : `<div class="rhead"><div class="tt">${kicker}<h2>${esc(names()[sel])}</h2>${isOwner && admin() ? '<button class="linkbtn" id="ren">✎ Byt namn</button>' : ''}</div><div class="score" id="ravg"></div></div>`;
  if (sk) {
    $('rate').innerHTML = head + `<p class="skipd">Du hoppade över det här stället – det räknas inte in i dina betyg.</p><div class="skipnav">${locked() ? '' : '<button class="sbtn" id="unskip">Betygsätt ändå</button>'}${sel < unl() ? '<button class="nbtn" id="gonext">Till nästa ställe →</button>' : ''}</div>`;
    paintRate();
    return;
  }
  $('rate').innerHTML = head
    + G.map(g => `<section class="grp"><h3><span aria-hidden="true">${GROUP_ICON[g.g] ?? ''}</span>${esc(g.g)}</h3>`
      + g.ps.map(p => `<div class="param"><div class="ptop"><div><strong>${esc(p.n)}</strong>${p.d ? `<small>${esc(p.d)}</small>` : ''}</div><em id="v-${p.k}">–</em></div>${ctrl(p)}</div>`).join('')
      + '</section>').join('')
    + (locked()
      ? '<p class="closed">Röstningen är stängd – prisutdelningen pågår.</p>'
      : '<div class="next"><div class="prog"><span id="prog"></span><div class="pbar"><i id="pbar"></i></div></div><button class="nbtn" id="nbtn"></button></div><p class="skiprow"><button class="sbtn" id="skipb">Hoppa över det här stället</button><span>Var du inte med här? Hoppa över så låses nästa upp.</span></p>');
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
  if (a) a.innerHTML = r.skip ? '<b>–</b><small>hoppat</small>' : s.length ? `<b>${Math.round(avg(s) * 100)}</b><small>din poäng</small>` : '<b>–</b><small>poäng</small>';
  const pr = document.getElementById('prog'), nb = document.getElementById('nbtn') as HTMLButtonElement | null;
  if (!pr || !nb) return;
  const n = filled(r), all = n === P.length, last = sel >= names().length - 1, opened = sel < unl();
  pr.textContent = `${n} av ${P.length} betyg`;
  $('pbar').style.width = (n / P.length * 100) + '%';
  nb.disabled = !all || last || opened;
  nb.textContent = !all ? 'Betygsätt allt först'
    : last ? 'Klart! Vänta på prisutdelningen 🏆'
    : opened ? 'Nästa är redan upplåst' : 'Klar! Nästa ställe →';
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
  const n = names().length || STOPS, C = chars(), canDel = isOwner && admin();
  const list = Object.entries(all).filter(([, v]) => isPresent(v));
  $('judges').innerHTML = list.length
    ? list.map(([id, v]) => {
      const c = Array.from({ length: n }, (_, i) => i).filter(i => done(v, i)).length;
      const del = canDel && id !== me ? `<button class="del" data-uid="${esc(id)}" aria-label="Ta bort ${esc(displayName(C, v.nick))}">✕</button>` : '';
      return `<li><span class="av" aria-hidden="true">${esc(avatar(C, v.nick))}</span>${esc(displayName(C, v.nick))}${id === me ? ' (du)' : ''} · <b>${c}/${n}</b>${del}</li>`;
    }).join('')
    : '<li class="empty">Ingen har valt karaktär än</li>';
}

/* ---------- admin ---------- */
function renderOwner() {
  if (!isOwner || !admin() || !cfg) return;
  const box = $('names');
  if (!box.contains(document.activeElement))
    box.innerHTML = names().map((n, i) => `<div><label for="n${i}">Stopp ${i + 1}</label><input id="n${i}" data-i="${i}" value="${esc(n)}" maxlength="40"></div>`).join('');
  const ce = $('chared');
  if (!ce.contains(document.activeElement))
    ce.innerHTML = chars().map(c => `<div class="crow" data-id="${esc(c.id)}">
      <input data-f="emoji" value="${esc(c.emoji)}" maxlength="8" aria-label="Emoji">
      <input data-f="name" value="${esc(c.name)}" maxlength="40" placeholder="Namn" aria-label="Namn">
      <input data-f="title" value="${esc(c.title)}" maxlength="40" placeholder="Titel" aria-label="Titel">
      <input data-f="who" value="${esc(c.who ?? '')}" maxlength="40" placeholder="Vem (valfritt)" aria-label="Riktigt namn">
      <button class="del" data-del="${esc(c.id)}" aria-label="Ta bort ${esc(c.name)}">✕</button></div>`).join('');
  const n = names().length || STOPS;
  const st = cfg.stage > 0 ? 'Wrapped är öppet för alla' : cfg.stage < 0 ? 'Wrapped är stängt'
    : allDone(votes, n) ? 'Alla klara – Wrapped visas' : 'Automatiskt: Wrapped öppnas när alla är klara';
  $('ostat').textContent = `${doneCount(votes, n)} av ${judgeList(votes).length} domare klara · ${st}`;
  $('start').classList.toggle('hide', cfg.stage > 0);
  $('stopw').classList.toggle('hide', !isOpen());
  $('autow').classList.toggle('hide', !cfg.stage);
}
function readCharEditor(): Character[] {
  return [...$('chared').querySelectorAll<HTMLElement>('.crow')].map(row => {
    const f = (k: string) => row.querySelector<HTMLInputElement>(`input[data-f="${k}"]`)!.value.trim();
    const c: Character = { id: row.dataset.id!, name: f('name') || 'Namnlös', title: f('title'), emoji: f('emoji') || '🙂' };
    if (f('who')) c.who = f('who');
    return c;
  });
}

function render() {
  renderAuth();
  renderAdminVisibility();
  if (!cfg) { $('rate').classList.add('hide'); $('stops').innerHTML = ''; renderPicker(); renderJudges(); return; }
  if (sel >= names().length) sel = 0;
  if (sel > unl()) sel = unl();
  renderPicker(); renderMe(); renderStops(); renderRate(); renderJudges(); renderOwner(); renderCer();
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
      const chosen = mine.nick;
      mine = { nick: d.nick || '', s: structuredClone(d.s || {}), u: d.u || 0 };
      if (chosen && !d.nick) mine.nick = chosen;
    }
    mineLoaded = true;
    sel = unl(); rateKey = '';
    if (dirty) queueSave();
    if ($('status').textContent?.startsWith('Kunde inte läsa dina')) status('');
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
    // Arrangören har rensat alla svar: nollställ även det lokala, så inget gammalt sparas tillbaka.
    if (me && mineLoaded && s.removed.includes(me)) resetMine();
    render();
  }, e => status('Kunde inte läsa betyg: ' + errMsg(e)));
}

function resetMine() {
  clearTimeout(saveT); dirty = false;
  mine = { nick: '', s: {}, u: 0 };
  sel = 0; rateKey = ''; renaming = false; picking = false;
}

/* ---------- händelser ---------- */
function goTo(i: number) { sel = i; renaming = false; renderStops(); renderRate(); renderJudges(); scrollTo({ top: 0, behavior: 'smooth' }); }

$('chars').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.char');
  if (!b || b.disabled || !mineLoaded) return;
  if (takenBy(b.dataset.id!)) return;
  mine.nick = b.dataset.id!;
  picking = false;
  queueSave();
  scrollTo({ top: 0 });
  render();
});
$('onbx').addEventListener('click', () => { picking = false; render(); });
$('mebtn').addEventListener('click', () => { picking = true; scrollTo({ top: 0 }); render(); });
$('stops').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.st');
  if (!b || b.disabled) return;
  goTo(+b.dataset.i!);
});
$('rate').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLButtonElement>('.scale button');
  if (b) { setVal(b.dataset.k!, +b.dataset.v!); return; }
  const id = t.closest('button')?.id;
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
$('judges').addEventListener('click', async e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.del');
  if (!b || !isOwner) return;
  const v = votes[b.dataset.uid!];
  if (!confirm(`Ta bort ${displayName(chars(), v?.nick)} och alla deras betyg? Det går inte att ångra.`)) return;
  try { await db.doc('votes/' + b.dataset.uid).delete(); } catch (err) { status('Kunde inte ta bort: ' + errMsg(err)); }
});
$('names').addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (!t.dataset.i) return;
  const a = [...names()]; a[+t.dataset.i] = t.value.trim() || `Restaurang ${+t.dataset.i + 1}`;
  setCfg({ restaurants: a });
});
$('chared').addEventListener('change', () => setCfg({ characters: readCharEditor() }));
$('chared').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-del]');
  if (!b) return;
  const id = b.dataset.del!, c = charOf(chars(), id);
  const user = Object.values(votes).some(v => v.nick === id);
  if (!confirm(`Ta bort ${c?.name ?? 'karaktären'}?${user ? ' Någon har valt den – de får välja en ny.' : ''}`)) return;
  b.closest('.crow')!.remove();
  setCfg({ characters: readCharEditor() });
});
$('charadd').addEventListener('click', () => {
  const list = [...readCharEditor(), { id: newCharId(), name: 'Ny karaktär', title: '', emoji: '🙂' }];
  setCfg({ characters: list });
});
$('start').addEventListener('click', () => setCfg({ stage: 1 }));
$('stopw').addEventListener('click', () => setCfg({ stage: -1 }));
$('autow').addEventListener('click', () => setCfg({ stage: 0 }));
$('simb').addEventListener('click', () => { if (isOwner) simulate(); });
$('clearall').addEventListener('click', async () => {
  if (!isOwner) return;
  const ids = Object.keys(votes);
  if (!ids.length) { status('Det finns inga svar att rensa.'); return; }
  if (!confirm(`Ta bort alla svar (${ids.length} st), även dina? Alla får välja karaktär igen. Det går inte att ångra.`)) return;
  try {
    await Promise.all(ids.map(id => db.doc('votes/' + id).delete()));
    await setCfg({ stage: 0 });
    resetMine(); render();
    status('Alla svar är rensade.');
    setTimeout(() => { if ($('status').textContent === 'Alla svar är rensade.') status(''); }, 4000);
  } catch (e) { status('Kunde inte rensa: ' + errMsg(e)); }
});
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
  label: nick => displayName(chars(), nick),
  characters: chars,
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
