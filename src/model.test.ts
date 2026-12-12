import { describe, it, expect } from 'vitest';
import {
  P, SC, G, norm, results, categoryWinner, done, isOpen, valuePerHundred, unit, fmt, fp,
  judgeScore, isJudge, doneCount, myDiff, type Config, type Rating, type Vote, type Votes,
} from './model';

const param = (k: string) => P.find(p => p.k === k)!;
const full = (over: Partial<Record<string, number>> = {}): Rating => {
  const r: Rating = {};
  for (const p of P) r[p.k] = p.t === 'pct' ? 50 : p.t === 'kr' ? 200 : p.t === 'temp' ? 5 : 3;
  return { ...r, ...over };
};
const allStops = (r: Rating): Vote['s'] => Object.fromEntries([0, 1, 2, 3, 4].map(i => ['r' + i, r]));
const cfg = (c: Partial<Config> = {}): Config => ({ restaurants: ['A', 'B', 'C', 'D', 'E'], stage: 0, ...c });

describe('kategorier', () => {
  it('har 13 kategorier varav 12 poänggivande', () => {
    expect(P).toHaveLength(13);
    expect(SC).toHaveLength(12);
    expect(G.map(g => g.ps.length)).toEqual([4, 4, 5]);
  });
});

describe('normalisering', () => {
  it('r5', () => { expect(norm(param('smak'), 1)).toBe(0); expect(norm(param('smak'), 5)).toBe(1); expect(norm(param('smak'), 3)).toBe(0.5); });
  it('pct', () => expect(norm(param('stor'), 85)).toBeCloseTo(0.85));
  it('temp: kallare är bättre', () => {
    expect(norm(param('oltemp'), -5)).toBe(1);
    expect(norm(param('oltemp'), 20)).toBe(0);
    expect(norm(param('oltemp'), 2)).toBeGreaterThan(norm(param('oltemp'), 8));
  });
});

describe('format', () => {
  it('svensk decimalkomma och enheter', () => {
    expect(unit(param('smak'), 4.2)).toBe('4,2 / 5');
    expect(unit(param('stor'), 85)).toBe('85 %');
    expect(unit(param('pris'), 189)).toBe('189 kr');
    expect(unit(param('oltemp'), 3.5)).toBe('3,5 °C');
    expect(fp(77.6)).toBe('78 p');
    expect(fmt(null)).toBe('–');
  });
});

describe('totaler', () => {
  it('alla max ger 100, pris påverkar inte', () => {
    const best = full(Object.fromEntries(P.map(p => [p.k, p.t === 'pct' ? 100 : p.t === 'kr' ? 999 : p.t === 'temp' ? -5 : 5])));
    const R = results(['A'], { a: { s: { r0: best } } });
    expect(R[0].tot).toBeCloseTo(100);
    expect(R[0].grp['Schnitzel']).toBeCloseTo(100);
    expect(R[0].grp['Grädde på moset']).toBeCloseTo(100);
  });
  it('snitt av råvärden över domare, överhoppade räknas inte', () => {
    const v: Votes = {
      a: { s: { r0: { smak: 5 } } },
      b: { s: { r0: { smak: 3 } } },
      c: { s: { r0: { skip: true } } },
    };
    const R = results(['A'], v);
    expect(R[0].per.smak).toBe(4);
    expect(R[0].tot).toBeCloseTo(75);
    expect(R[0].jx).toEqual([100, 50]);
  });
  it('gruppoäng använder bara gruppens kategorier', () => {
    const R = results(['A'], { a: { s: { r0: { smak: 5, amb: 1 } } } });
    expect(R[0].grp['Schnitzel']).toBeCloseTo(100);
    expect(R[0].grp['Lokal']).toBeCloseTo(0);
    expect(R[0].grp['Grädde på moset']).toBeNull();
  });
  it('domarens poäng', () => {
    expect(judgeScore({ s: { r0: { smak: 5, yta: 1, pris: 100 } } }, 0)).toBeCloseTo(50);
    expect(judgeScore({ s: { r0: { skip: true } } }, 0)).toBeNull();
  });
});

describe('kategorivinnare', () => {
  const R = results(['A', 'B', 'C'], {
    a: { s: { r0: { smak: 3, pris: 250, oltemp: 8 }, r1: { smak: 5, pris: 180, oltemp: 2 }, r2: { smak: 4, pris: 150, oltemp: 12 } } },
  });
  it('högst vinner', () => expect(categoryWinner(param('smak'), R)?.name).toBe('B'));
  it('pris: lägst vinner', () => expect(categoryWinner(param('pris'), R)?.name).toBe('C'));
  it('öltemp: kallast vinner', () => expect(categoryWinner(param('oltemp'), R)?.name).toBe('B'));
});

describe('done()', () => {
  it('skip räknas som klar', () => expect(done({ s: { r0: { skip: true } } }, 0)).toBe(true));
  it('alla 13 krävs', () => {
    expect(done({ s: { r0: full() } }, 0)).toBe(true);
    const r = full(); delete r.oltemp;
    expect(done({ s: { r0: r } }, 0)).toBe(false);
    expect(done({}, 0)).toBe(false);
  });
});

describe('öppningslogik', () => {
  const doneV: Vote = { nick: 'x', s: allStops(full()) };
  const half: Vote = { nick: 'y', s: { r0: full() } };
  it('domare = den som gett minst ett betyg', () => {
    expect(isJudge({ nick: 'a' })).toBe(false);
    expect(isJudge({ nick: 'a', s: { r0: { skip: true } } })).toBe(false);
    expect(isJudge({ s: { r0: { smak: 2 } } })).toBe(true);
    expect(isJudge({ s: {} })).toBe(false);
  });
  it('stängt utan config', () => expect(isOpen(null, { a: doneV, b: doneV })).toBe(false));
  it('minst 2 domare', () => {
    expect(isOpen(cfg(), { a: doneV })).toBe(false);
    expect(isOpen(cfg(), { a: doneV, b: doneV })).toBe(true);
  });
  it('alla domare måste vara klara', () => expect(isOpen(cfg(), { a: doneV, b: half })).toBe(false));
  it('bara de som gett betyg räknas: 4 klara + 1 halvklar är inte öppet; stage=1 öppnar', () => {
    const v = { a: doneV, b: doneV, c: doneV, d: doneV, e: half };
    expect(doneCount(v)).toBe(4);
    expect(isOpen(cfg(), v)).toBe(false);
    expect(isOpen(cfg({ stage: 1 }), v)).toBe(true);
    // Den som bara valt karaktär blockerar inte
    expect(isOpen(cfg(), { a: doneV, b: doneV, c: doneV, d: doneV, e: { nick: 'Sen' } })).toBe(true);
  });
  it('stage=-1 håller stängt', () => expect(isOpen(cfg({ stage: -1 }), { a: doneV, b: doneV })).toBe(false));
  it('överhoppade stopp räknas som klara', () => {
    const late: Vote = { nick: 'sen', s: { ...allStops(full()), r0: { skip: true }, r1: { skip: true } } };
    expect(isOpen(cfg(), { a: doneV, b: late })).toBe(true);
  });
});

describe('värde per hundralapp', () => {
  it('poäng / (pris/100)', () => {
    expect(valuePerHundred(80, 200)).toBe(40);
    expect(valuePerHundred(60, 150)).toBe(40);
  });
});

describe('din kväll', () => {
  it('i linje inom ±3 p', () => {
    const v: Votes = { me: { s: { r0: { smak: 4 } } }, b: { s: { r0: { smak: 4 } } } };
    expect(myDiff(v.me, results(['A'], v))?.mood).toBe('in');
  });
  it('generösare än gänget', () => {
    const v: Votes = { me: { s: { r0: { smak: 5 } } }, b: { s: { r0: { smak: 1 } } } };
    const d = myDiff(v.me, results(['A'], v))!;
    expect(d.mood).toBe('more');
    expect(d.diff).toBeCloseTo(50);
  });
  it('null om man inte röstat', () => expect(myDiff(undefined, results(['A'], {}))).toBeNull());
});
