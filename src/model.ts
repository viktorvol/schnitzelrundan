// Kategorier, skalor och uträkningar. Rena funktioner – inga DOM- eller Firebase-beroenden.

export type Kind = 'r5' | 'pct' | 'kr' | 'temp';
export interface Param { k: string; n: string; t: Kind; d?: string; g: string }
export interface Group { g: string; w: string; ps: Param[] }
export type Rating = { skip?: boolean } & { [k: string]: number | boolean | undefined };
export interface Vote { nick?: string; u?: number; s?: Record<string, Rating> }
export type Votes = Record<string, Vote>;
export interface Character { id: string; name: string; title: string; who?: string; emoji: string }
export interface Config { restaurants: string[]; stage: number; characters?: Character[] }

type ParamDef = { k: string; n: string; t?: Kind; d?: string };
const DEF: { g: string; w: string; ps: ParamDef[] }[] = [
  { g: 'Schnitzel', w: 'Bästa schnitzeln', ps: [
    { k: 'smak', n: 'Smak' }, { k: 'yta', n: 'Yta' }, { k: 'till', n: 'Tillbehör' },
    { k: 'stor', n: 'Storlek (AAD)', t: 'pct', d: 'Andel av dasslock' }] },
  { g: 'Lokal', w: 'Bästa lokalen', ps: [
    { k: 'amb', n: 'Ambiance' }, { k: 'gast', n: 'Andra gäster' }, { k: 'serv', n: 'Service' }, { k: 'toa', n: 'Toalett' }] },
  { g: 'Grädde på moset', w: 'Grädde på moset', ps: [
    { k: 'pris', n: 'Pris', t: 'kr', d: 'Vad kostade schnitzeln?' }, { k: 'modell', n: 'Prismodell' },
    { k: 'olant', n: 'Öl – antal' }, { k: 'oltemp', n: 'Öl – temperatur', t: 'temp' },
    { k: 'olglas', n: 'Ölglas', d: 'Matchar innehållet, design' }] },
];

export const G: Group[] = DEF.map(g => ({ g: g.g, w: g.w, ps: g.ps.map(p => ({ t: 'r5' as Kind, ...p, g: g.g })) }));
/** Alla 13 kategorier. */
export const P: Param[] = G.flatMap(g => g.ps);
/** De 12 poänggivande kategorierna (allt utom pris). */
export const SC: Param[] = P.filter(p => p.t !== 'kr');
export const STOPS = 5;
export const DEFAULT_CONFIG: Config = { restaurants: [1, 2, 3, 4, 5].map(i => `Restaurang ${i}`), stage: 0 };

export const ok = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
export const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
export const sd = (a: number[]) => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); };

/** Normaliserar ett råvärde till 0–1 (högre = bättre). Pris har ingen normalisering. */
export function norm(p: Param, v: number): number {
  if (p.t === 'pct') return v / 100;
  if (p.t === 'temp') return (20 - v) / 25;
  return (v - 1) / 4;
}
/** Rangordningsvärde: högre vinner. För pris vinner lägst kr. */
export const rankValue = (p: Param, v: number) => (p.t === 'kr' ? -v : norm(p, v));

export const fmt = (x: number | null | undefined) =>
  x == null ? '–' : x.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fp = (x: number) => Math.round(x) + ' p';
export function unit(p: Param, v: number | null | undefined): string {
  if (v == null) return '–';
  if (p.t === 'pct') return Math.round(v) + ' %';
  if (p.t === 'kr') return Math.round(v) + ' kr';
  if (p.t === 'temp') return fmt(v) + ' °C';
  return fmt(v) + ' / 5';
}

export const rating = (v: Vote | undefined, i: number): Rating => v?.s?.['r' + i] ?? {};
/** Stoppet är klart: överhoppat eller alla 13 fält ifyllda. */
export function done(v: Vote | undefined, i: number): boolean {
  const r = rating(v, i);
  return !!r.skip || P.every(p => ok(r[p.k]));
}
export const filled = (r: Rating) => P.filter(p => ok(r[p.k])).length;
export const hasVote = (v: Vote | undefined) => Object.values(v?.s ?? {}).some(r => P.some(p => ok(r?.[p.k])));
/** Domare = den som har gett minst ett betyg. Att bara ha valt karaktär räcker inte. */
export const isJudge = (v: Vote | undefined) => !!v && hasVote(v);
/** Syns i domarpanelen: har valt karaktär/namn eller gett betyg. */
export const isPresent = (v: Vote | undefined) => !!v && (!!v.nick || hasVote(v));
export const judgeList = (votes: Votes) => Object.values(votes).filter(isJudge);
export const isJudgeDone = (v: Vote, n = STOPS) => Array.from({ length: n }, (_, i) => i).every(i => done(v, i));
export const doneCount = (votes: Votes, n = STOPS) => judgeList(votes).filter(v => isJudgeDone(v, n)).length;
/** Minst så här många domare krävs innan Wrapped kan öppnas automatiskt. */
export const MIN_JUDGES = 2;
/** Alla som har gett betyg är domare – antalet är dynamiskt. */
export function allDone(votes: Votes, n = STOPS): boolean {
  const J = judgeList(votes);
  return J.length >= MIN_JUDGES && J.every(v => isJudgeDone(v, n));
}
/** open = stage > 0 || (stage == 0 && antalDomare >= 2 && alla domare klara) */
export function isOpen(cfg: Config | null, votes: Votes, n = STOPS): boolean {
  if (!cfg) return false;
  const stage = cfg.stage || 0;
  return stage > 0 || (stage === 0 && allDone(votes, n));
}

/** En domares poäng (0–100) för ett ställe, eller null. */
export function judgeScore(v: Vote | undefined, i: number): number | null {
  const r = rating(v, i);
  const a = SC.filter(p => ok(r[p.k])).map(p => norm(p, r[p.k] as number));
  return a.length ? avg(a) * 100 : null;
}

export interface Result {
  i: number; name: string;
  per: Record<string, number | null>;
  grp: Record<string, number | null>;
  tot: number | null;
  jx: number[];
}
export function results(names: string[], votes: Votes): Result[] {
  const V = Object.values(votes);
  return names.map((name, i) => {
    const per: Record<string, number | null> = {};
    for (const p of P) {
      const xs = V.map(v => rating(v, i)[p.k]).filter(ok);
      per[p.k] = xs.length ? avg(xs) : null;
    }
    const grp: Record<string, number | null> = {};
    for (const g of G) {
      const a = g.ps.filter(p => p.t !== 'kr' && per[p.k] != null).map(p => norm(p, per[p.k]!));
      grp[g.g] = a.length ? avg(a) * 100 : null;
    }
    const sc = SC.filter(p => per[p.k] != null).map(p => norm(p, per[p.k]!));
    return { i, name, per, grp, tot: sc.length ? avg(sc) * 100 : null, jx: V.map(v => judgeScore(v, i)).filter((x): x is number => x != null) };
  });
}
/** Vinnaren i en kategori (pris: lägst kr). */
export function categoryWinner(p: Param, R: Result[]): Result | undefined {
  return R.filter(r => r.per[p.k] != null).sort((a, c) => rankValue(p, c.per[p.k]!) - rankValue(p, a.per[p.k]!))[0];
}
/** Poäng per hundralapp. */
export const valuePerHundred = (tot: number, pris: number) => tot / (pris / 100);
/** Alla 1–5-betyg en domare har gett. */
export function r5Values(v: Vote): number[] {
  const xs: number[] = [];
  for (const r of Object.values(v.s ?? {})) for (const p of P) if (p.t === 'r5' && ok(r?.[p.k])) xs.push(r[p.k] as number);
  return xs;
}
/** Jämför tittarens poäng med gängets: 'in' (±3 p), 'more' eller 'less'. */
export function myDiff(mine: Vote | undefined, R: Result[]) {
  const my = R.map(r => ({ n: r.name, v: mine ? judgeScore(mine, r.i) : null, g: r.tot }))
    .filter((r): r is { n: string; v: number; g: number } => r.v != null && r.g != null);
  if (!my.length) return null;
  const fav = [...my].sort((a, c) => c.v - a.v)[0];
  const diff = avg(my.map(r => r.v - r.g));
  return { fav, diff, mood: Math.abs(diff) < 3 ? 'in' : diff > 0 ? 'more' : 'less' } as const;
}
