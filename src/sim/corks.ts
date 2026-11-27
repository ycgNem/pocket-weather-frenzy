import { BALANCE } from '../data/balance';

/** What a jar's Bloom is worth in Corks. Kept apart from the rest of sealing so the rates can read it. */

/** Bloom a jar must earn in total to be worth `corks` Corks. The first has a price; each one after needs double. */
export function bloomForCorks(corks: number): number {
  if (corks <= 0) return 0;
  return BALANCE.seal.bloomPerCork * Math.pow(BALANCE.seal.growth, corks - 1);
}

export function corksFor(bloomThisJar: number): number {
  const first = BALANCE.seal.bloomPerCork;
  if (!Number.isFinite(bloomThisJar) || !(bloomThisJar >= first)) return 0;
  let corks = 1 + Math.floor(Math.log(bloomThisJar / first) / Math.log(BALANCE.seal.growth));
  // Guard the edges against floating point.
  while (bloomForCorks(corks + 1) <= bloomThisJar) corks += 1;
  while (corks > 1 && bloomForCorks(corks) > bloomThisJar) corks -= 1;
  return corks;
}
