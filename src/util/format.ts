const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

/** 'short' writes 1.23M. 'scientific' writes 1.23e6 from a million up. */
export type NumberFormat = 'short' | 'scientific';
export const NUMBER_FORMATS: NumberFormat[] = ['short', 'scientific'];

let numberFormat: NumberFormat = 'short';

/** A display preference, so it lives here rather than in the game state. */
export function setNumberFormat(format: NumberFormat): void {
  numberFormat = format;
}

/** 1234567 → "1.23M". Small whole numbers stay whole; small fractions keep a little precision. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  const abs = Math.abs(value);
  if (abs < 1000) {
    if (Number.isInteger(value)) return String(value);
    if (abs >= 100) return value.toFixed(0);
    if (abs >= 10) return value.toFixed(1);
    return value.toFixed(2);
  }
  const tier = Math.floor(Math.log10(abs) / 3);
  if (tier < SUFFIXES.length && (numberFormat === 'short' || tier < 2)) {
    const scaled = value / Math.pow(1000, tier);
    const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
    return scaled.toFixed(digits) + SUFFIXES[tier];
  }
  return value.toExponential(2).replace('+', '');
}

/** 75 → "1m 15s". */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '∞';
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** 0.256 → "+26%". */
export function formatGain(before: number, after: number): string {
  if (!(before > 0)) return '';
  const pct = (after / before - 1) * 100;
  const rounded = Math.abs(pct) >= 10 ? pct.toFixed(0) : pct.toFixed(1);
  return `${pct >= 0 ? '+' : ''}${rounded}%`;
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
