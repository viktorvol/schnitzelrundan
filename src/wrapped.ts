// Schnitzel Wrapped: korten, avslöjandet av topplistan och simuleringen.
import {
  G, P, ok, avg, sd, fmt, fp, unit, hasVote, results, categoryWinner, valuePerHundred, r5Values, myDiff,
  type Votes, type Vote, type Result, type Character,
} from './model';
import { esc, $ } from './dom';

export const PAL: [string, string, string][] = [
  ['#ff4fa3', '#1a0b14', '#ffe14d'], ['#2d5bff', '#ffffff', '#c6f432'], ['#c6f432', '#14210a', '#7b2fff'],
  ['#ff6b1a', '#1f0c02', '#ffffff'], ['#7b2fff', '#ffffff', '#ffe14d'], ['#ffe14d', '#2b1708', '#ff4fa3'],
  ['#111111', '#ffffff', '#ff4fa3'], ['#00c2a8', '#06221d', '#ffe14d']];
const FINAL: [string, string, string] = ['#111111', '#ffffff', '#ffe14d'];

export interface WrappedCtx {
  names(): string[];
  votes(): Votes;
  me(): string | null;
  isOpen(): boolean;
  /** Visningsnamn för en domare (karaktärens namn). */
  label(nick?: string): string;
  characters(): Character[];
  /** Anropas när simuleringen stängs så att resten av sidan kan ritas om. */
  onSimClose(): void;
}
interface Slide { h?: string; me?: boolean; fin?: boolean; rk?: Result[] }

let ctx: WrappedCtx;
let SIM: { votes: Votes } | null = null;
let cur = 0, shown = -1, wOpen = false, closed = false;
let timers: number[] = [];
let rev: { rk: Result[]; n: number } | null = null;

const VV = () => (SIM ? SIM.votes : ctx.votes());
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const simActive = () => !!SIM;

const lst = (rows: { n: string; lab: string; w: number }[], num = true) =>
  `<ol class="lst">${rows.map((r, j) => `<li><span>${num ? j + 1 : ''}</span><span>${esc(r.n)}</span><span>${esc(r.lab)}</span><div class="bar"><u style="width:${Math.max(2, Math.min(100, r.w))}%"></u></div></li>`).join('')}</ol>`;

function slides(): Slide[] {
  const names = ctx.names();
  const V = Object.values(VV()).filter(hasVote);
  const R = results(names, VV());
  const out: Slide[] = [];
  let cnt = 0; const r5: number[] = [];
  for (const v of V) for (const r of Object.values(v.s ?? {})) for (const p of P) if (ok(r?.[p.k])) { cnt++; if (p.t === 'r5') r5.push(r[p.k] as number); }

  out.push({ h: `<p class="sk">Schnitzelrundan ${new Date().getFullYear()}</p><h2 class="sbig">Schnitzel<br><span class="acc">Wrapped</span></h2><p class="ssub">Kvällen är över. Nu går vi igenom den.</p>` });
  if (!cnt) { out.push({ h: `<h2 class="sbig m">Ingen har röstat</h2><p class="ssub">Ingen statistik i kväll. Bara panering och ånger.</p>` }); return out; }

  out.push({ h: `<p class="sk">Kvällen i siffror</p><div class="nums"><div><strong>${V.length}</strong><span>domare</span></div><div><strong>${names.length}</strong><span>schnitzlar</span></div><div><strong>${cnt}</strong><span>betyg</span></div></div>${r5.length ? `<p class="ssub">Snittbetyget i kväll: <span class="acc">${fmt(avg(r5))} av 5</span></p>` : ''}` });

  for (const g of G) {
    const gs = R.filter(r => r.grp[g.g] != null).sort((a, c) => c.grp[g.g]! - a.grp[g.g]!);
    if (!gs[0]) continue;
    out.push({ h: `<p class="sk">${esc(g.w)}</p><h2 class="sbig m">${esc(gs[0].name)}</h2>${lst(gs.slice(0, 3).map(r => ({ n: r.name, lab: fp(r.grp[g.g]!), w: r.grp[g.g]! })))}` });
    const cw = g.ps.map(p => {
      const b = categoryWinner(p, R);
      return b ? `<li><span></span><span>${p.t === 'kr' ? 'Billigast' : esc(p.n)}</span><span>${esc(b.name)} · ${unit(p, b.per[p.k])}</span></li>` : '';
    }).join('');
    out.push({ h: `<p class="sk">${esc(g.g)} – kategorivinnare</p><h2 class="sbig m">Bäst i klassen</h2><ol class="lst cw">${cw}</ol>` });
  }

  const tp = P.find(p => p.k === 'oltemp')!;
  const bt = R.filter(r => r.per.oltemp != null).sort((a, c) => a.per.oltemp! - c.per.oltemp!);
  if (bt.length > 1) {
    const cold = bt[0], warm = bt[bt.length - 1];
    out.push({ h: `<p class="sk">Kallaste ölen</p><h2 class="sbig m">${esc(cold.name)}</h2><p class="ssub">Iskalla <span class="acc">${unit(tp, cold.per.oltemp)}</span>. Ljummast var ${esc(warm.name)} med ${unit(tp, warm.per.oltemp)}.</p>${lst(bt.map(r => ({ n: r.name, lab: unit(tp, r.per.oltemp), w: (20 - r.per.oltemp!) * 4 })), false)}` });
  }

  const pp = P.find(p => p.k === 'pris')!;
  const pv = R.filter(r => (r.per.pris ?? 0) > 0 && r.tot != null)
    .map(r => ({ ...r, vpk: valuePerHundred(r.tot!, r.per.pris!) })).sort((a, c) => c.vpk - a.vpk);
  if (pv.length > 1) {
    const ex = [...pv].sort((a, c) => c.per.pris! - a.per.pris!);
    out.push({ h: `<p class="sk">Mest schnitzel för pengarna</p><h2 class="sbig m">${esc(pv[0].name)}</h2><p class="ssub"><span class="acc">${fp(pv[0].vpk)}</span> per hundralapp. Dyrast var ${esc(ex[0].name)} (${unit(pp, ex[0].per.pris)}), billigast ${esc(ex[ex.length - 1].name)} (${unit(pp, ex[ex.length - 1].per.pris)}).</p>` });
  }

  const sp = R.filter(r => r.jx.length > 1).map(r => ({ ...r, s: sd(r.jx) })).sort((a, c) => c.s - a.s);
  if (sp[0] && sp[0].s > 0)
    out.push({ h: `<p class="sk">Kvällens mest splittrade schnitzel</p><h2 class="sbig m">${esc(sp[0].name)}</h2><p class="ssub">Någon gav <span class="acc">${fp(Math.min(...sp[0].jx))}</span>. Någon annan gav <span class="acc">${fp(Math.max(...sp[0].jx))}</span>. Ni får prata ut om det.</p>` });

  const J = V.map(v => { const xs = r5Values(v); return { n: ctx.label(v.nick), v: xs.length ? avg(xs) : null }; })
    .filter((j): j is { n: string; v: number } => j.v != null).sort((a, c) => c.v - a.v);
  if (J.length > 1)
    out.push({ h: `<p class="sk">Domarna</p><h2 class="sbig m">${esc(J[0].n)}</h2><p class="ssub">Kvällens snällaste – <span class="acc">${fmt(J[0].v)} av 5</span> i snitt. Hårdast var ${esc(J[J.length - 1].n)} med ${fmt(J[J.length - 1].v)}.</p>${lst(J.map(j => ({ n: j.n, lab: fmt(j.v), w: j.v * 20 })), false)}` });

  out.push({ me: true });

  const rk = R.filter(r => r.tot != null).sort((a, c) => c.tot! - a.tot!);
  if (rk.length)
    out.push({ fin: true, rk, h: `<p class="sk">Slutresultatet</p><h2 class="sbig m" id="wname">Vem vann kvällen?</h2><ol class="fin">${rk.map((_, j) => `<li data-j="${j}" class="hid"><b>${j + 1}</b><span>???</span><em></em></li>`).join('')}</ol><p class="ssub" id="wsub"></p>` });
  return out;
}

function mySlide(): string {
  const me = ctx.me();
  const mv: Vote | undefined = me ? VV()[me] : undefined;
  const d = myDiff(mv, results(ctx.names(), VV()));
  if (!d) return `<p class="sk">Din kväll</p><h2 class="sbig m">Du röstade inte</h2><p class="ssub">Inte ett enda betyg. Vi säger inget mer om det.</p>`;
  const t = d.mood === 'in' ? 'Du låg helt i linje med gänget.'
    : d.mood === 'more' ? `Du gav <span class="acc">${fp(d.diff)}</span> mer än gänget i snitt. Generöst.`
    : `Du gav <span class="acc">${fp(-d.diff)}</span> mindre än gänget i snitt. Hård men rättvis?`;
  return `<p class="sk">Din kväll${mv?.nick ? ', ' + esc(ctx.label(mv.nick)) : ''}</p><p class="ssub" style="margin:0 0 6px">Din favorit var</p><h2 class="sbig m">${esc(d.fav.n)}</h2><p class="ssub">${t}</p>`;
}

function shapes(i: number, c: string[]) {
  const s = (i * 37) % 100;
  return `<b style="width:46vmin;height:46vmin;border-radius:50%;background:${c[2]};opacity:.9;right:-14vmin;top:${8 + s % 20}%"></b>
  <b style="width:30vmin;height:30vmin;border-radius:50%;border:5vmin solid ${c[1]};opacity:.14;left:-10vmin;bottom:${10 + s % 25}%;animation-duration:7s"></b>
  <b style="width:16vmin;height:16vmin;background:${c[1]};opacity:.12;left:${30 + s % 40}%;top:-4vmin;transform:rotate(20deg);animation-duration:11s"></b>`;
}

function confetti() {
  if (reduced()) return;
  const c = document.createElement('div'); c.className = 'conf';
  const col = ['#ffe14d', '#ff4fa3', '#ffffff', '#2d5bff', '#c6f432', '#ff6b1a'];
  c.innerHTML = Array.from({ length: 110 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${col[i % 6]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${Math.random() * 1.5}s"></i>`).join('');
  $('cer').appendChild(c); setTimeout(() => c.remove(), 7000);
}

function clearT() { for (const t of timers) clearTimeout(t); timers = []; }

function revNext() {
  if (!rev || rev.n >= rev.rk.length) return;
  clearT();
  const k = rev.rk.length - 1 - rev.n;
  const li = $('sl').querySelector<HTMLLIElement>(`li[data-j="${k}"]`);
  rev.n++;
  if (!li) return;
  li.querySelector('span')!.textContent = rev.rk[k].name;
  li.querySelector('em')!.textContent = fp(rev.rk[k].tot!);
  li.classList.remove('hid'); li.classList.add('rev');
  const left = rev.rk.length - rev.n;
  if (k === 0) {
    const w = $('wname');
    w.textContent = rev.rk[0].name;
    w.classList.remove('pop'); void w.offsetWidth; w.classList.add('pop');
    $('wsub').innerHTML = `Kvällens bästa schnitzel med <span class="acc">${fp(rev.rk[0].tot!)}</span>. Grattis!`;
    confetti();
    return;
  }
  if (left === 1) $('wname').textContent = 'Och vinnaren är…';
  timers.push(window.setTimeout(revNext, left === 1 ? 4000 : 2600));
}

export function renderCer() {
  const open = ctx.isOpen();
  if (open && !wOpen) { wOpen = true; closed = false; cur = 0; shown = -1; }
  if (!open) wOpen = false;
  const vis = !!SIM || (open && !closed);
  $('cer').classList.toggle('hide', !vis);
  $('wbtn').classList.toggle('hide', !(open && closed && !SIM));
  document.body.style.overflow = vis ? 'hidden' : '';
  if (!vis) { shown = -1; clearT(); rev = null; return; }

  const S = slides();
  cur = Math.max(0, Math.min(cur, S.length - 1));
  $('cctl').innerHTML = (SIM ? '<p class="simtag">Simulering med påhittade betyg – syns bara för dig</p><div class="cbar"><button class="btn" id="cnew">Slumpa om</button></div>' : '')
    + '<button class="x" id="cx" aria-label="Stäng">✕</button>'
    + (cur === 0 ? '<p class="wait">Tryck till höger för nästa →</p>' : '');
  if (cur === shown) return;
  shown = cur; clearT(); rev = null;

  const st = S[cur], c = st.fin ? FINAL : PAL[cur % PAL.length], el = $('cer');
  el.style.setProperty('--sb', c[0]); el.style.setProperty('--si', c[1]); el.style.setProperty('--sa', c[2]);
  $('bars').innerHTML = S.map((_, j) => `<i class="${j <= cur ? 'd' : ''}"></i>`).join('');
  $('shp').innerHTML = shapes(cur, c);
  $('sl').innerHTML = st.me ? mySlide() : st.h!;
  if (st.fin) { rev = { rk: st.rk!, n: 0 }; timers.push(window.setTimeout(revNext, 1800)); }
}

function go(d: number) {
  if (d > 0 && rev && rev.n < rev.rk.length) { revNext(); return; }
  const S = slides();
  const n = Math.max(0, Math.min(cur + d, S.length - 1));
  if (n !== cur) { cur = n; renderCer(); }
}

/** Påhittade betyg, bara lokalt – skrivs aldrig till databasen. */
export function simulate() {
  const n = ctx.names().length, R = Math.random;
  const cl = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
  const q = Array.from({ length: n }, () => R());
  const qg = q.map(x => Object.fromEntries(G.map(g => [g.g, cl(x + (R() - .5) * .9, 0, 1)])) as Record<string, number>);
  const aad = q.map(() => 40 + R() * 55);
  const kr = q.map(() => Math.round((149 + R() * 140) / 5) * 5);
  const tmp = q.map(() => 1 + R() * 12);
  const V: Votes = {};
  // Domarna i simuleringen är kvällens karaktärer (du själv först). De två sista "kom sent" och hoppar över stopp 1 resp. 1–2.
  const myNick = (ctx.me() && ctx.votes()[ctx.me()!]?.nick) || '';
  const others = ctx.characters().map(c => c.id).filter(id => id !== myNick);
  const sim = [myNick || 'Du', ...others, 'Lisa', 'Ahmed', 'Sara'].slice(0, Math.max(3, others.length + 1));
  sim.forEach((nick, j) => {
    const kind = (R() - .5) * 1.6;
    const s: Vote['s'] = {};
    for (let i = 0; i < n; i++) {
      const r: Record<string, number> = {};
      for (const p of P)
        r[p.k] = p.t === 'r5' ? cl(Math.round(1 + 4 * qg[i][p.g] + kind + (R() - .5) * 2), 1, 5)
          : p.t === 'pct' ? cl(Math.round((aad[i] + (R() - .5) * 20) / 5) * 5, 0, 100)
          : p.t === 'kr' ? kr[i]
          : cl(Math.round((tmp[i] + (R() - .5) * 2) * 2) / 2, -5, 20);
      const late = sim.length - 1 - j;
      s['r' + i] = (late === 1 && i < 1) || (late === 0 && i < 2) ? { skip: true } : r;
    }
    V[j === 0 ? (ctx.me() || 'sim0') : 'sim' + j] = { nick, s, u: n - 1 };
  });
  const re = !!SIM;
  SIM = { votes: V };
  if (!re) cur = 0;
  shown = -1;
  renderCer();
}

export function initWrapped(c: WrappedCtx) {
  ctx = c;
  $('wbtn').addEventListener('click', () => { closed = false; cur = 0; shown = -1; renderCer(); });
  $('cer').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) {
      if (b.id === 'cx') {
        if (SIM) { SIM = null; shown = -1; renderCer(); ctx.onSimClose(); }
        else { closed = true; renderCer(); }
      }
      if (b.id === 'cnew') simulate();
      return;
    }
    go(e.clientX < innerWidth * .3 ? -1 : 1);
  });
  addEventListener('keydown', e => {
    if ($('cer').classList.contains('hide')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'Escape') $('cx')?.click();
  });
}
