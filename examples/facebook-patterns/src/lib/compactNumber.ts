/**
 * Rút gọn số kiểu "1,2K", "3,4 triệu", viết lại từ intlSummarizeNumber của Facebook.
 *
 * Mỗi bậc (số chữ số - 1) có một mẫu: cần mấy chữ số phần nguyên và hậu tố gì.
 * Bản tiếng Việt của Facebook: bậc 3–5 "K", 6–8 " triệu", 9–11 " tỷ", 12–14 " NT".
 *   12 345   → bậc 4, mẫu cần 2 chữ số nguyên → 12,3 → "12,3K"
 *
 * Bước khó: làm tròn có thể "tràn" sang bậc sau. 999 950 ở bậc 5 làm tròn thành 1000,0
 * (4 chữ số nguyên trong khi mẫu chỉ cho 3), nên phải tính lại ở bậc 6 → "1 triệu",
 * thay vì "1000K". Bản gốc phát hiện tràn bằng cách so độ dài chuỗi sau toFixed.
 *
 * Khác bản gốc: làm tròn bằng số nguyên (1150 → 1,2K) thay vì toFixed trên số thực
 * (toFixed cho 1,15 → "1.1" vì 1,15 thực ra là 1,149999...). Chế độ 'tofixed' giữ cách cũ để so sánh.
 */

export interface CompactPattern {
  /** Số chữ số phần nguyên ở bậc này. */
  minInt: number;
  suffix: string;
  prefix?: string;
}

export type PatternTable = Record<number, CompactPattern>;

const NBSP = ' ';

function table(groups: [string, number][]): PatternTable {
  const out: PatternTable = {};
  for (const [suffix, start] of groups) for (let i = 0; i < 3; i++) out[start + i] = { minInt: i + 1, suffix };
  return out;
}

/** Mẫu ngắn tiếng Việt như cấu hình trong bundle của Facebook. */
export const VI_SHORT = table([
  ['K', 3],
  [`${NBSP}triệu`, 6],
  [`${NBSP}tỷ`, 9],
  [`${NBSP}NT`, 12],
]);

export const VI_LONG = table([
  [' nghìn', 3],
  [' triệu', 6],
  [' tỷ', 9],
  [' nghìn tỷ', 12],
]);

export const EN_SHORT = table([
  ['K', 3],
  ['M', 6],
  ['B', 9],
  ['T', 12],
]);

export interface CompactOptions {
  patterns?: PatternTable;
  /** Số chữ số lẻ cố định. Bỏ trống: 1 chữ số ở bậc ≥ 3, và bỏ ",0" nếu tròn. */
  fractionDigits?: number;
  /** 'round' làm tròn, 'truncate' cắt bớt (999 999 → 999,9K thay vì 1 triệu). */
  mode?: 'round' | 'truncate';
  /** 'integer' (mặc định) làm tròn bằng số nguyên; 'tofixed' như bản gốc. */
  arithmetic?: 'integer' | 'tofixed';
  decimal?: string;
  group?: string;
}

export const MAX_EXP = 14;
export const MIN_EXP = 3;

function groupInt(digits: string, sep: string) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** Số thường có phân cách nghìn. */
export function formatPlain(n: number, fractionDigits = 0, decimal = ',', group = '.'): string {
  const neg = n < 0;
  const [int, frac] = Math.abs(n).toFixed(fractionDigits).split('.');
  return (neg ? '-' : '') + groupInt(int, group) + (frac ? decimal + frac : '');
}

export interface Step {
  exp: number;
  scaledText: string;
  overflow: boolean;
}

/** Thu nhỏ |n| về bậc exp, trả về chuỗi số "123.4" (dấu chấm) và cờ tràn. */
export function scaleAt(abs: number, exp: number, pattern: CompactPattern | undefined, opts: CompactOptions): Step {
  const minInt = pattern?.minInt ?? exp + 1;
  const shift = exp - minInt + 1; // chia cho 10^shift
  const d = opts.fractionDigits ?? (exp > 2 ? 1 : 0);
  let text: string;
  if (opts.arithmetic === 'tofixed') {
    const x = abs / 10 ** shift;
    text = opts.mode === 'truncate' ? truncateText(x.toString(), d) : x.toFixed(d);
  } else {
    // abs / 10^(shift-d) với số nguyên là phép chia đúng tới .5, nên Math.round không lệch
    const k = shift - d;
    const units = k >= 0 ? abs / 10 ** k : abs * 10 ** -k;
    const r = opts.mode === 'truncate' ? Math.floor(units + 1e-9) : Math.round(units);
    const s = String(r).padStart(d + 1, '0');
    text = d > 0 ? `${s.slice(0, -d)}.${s.slice(-d)}` : s;
  }
  const intLen = text.split('.')[0].length;
  return { exp, scaledText: text, overflow: intLen > minInt && exp < MAX_EXP };
}

function truncateText(s: string, d: number) {
  const [i, f = ''] = s.split('.');
  return d > 0 ? `${i}.${f.padEnd(d, '0').slice(0, d)}` : i;
}

export function summarizeNumber(n: number, opts: CompactOptions = {}): string {
  const patterns = opts.patterns ?? VI_SHORT;
  const decimal = opts.decimal ?? ',';
  const group = opts.group ?? '.';
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  let exp = abs === 0 ? 0 : Math.min(MAX_EXP, Math.floor(Math.log10(abs)));
  let step = scaleAt(abs, exp, patterns[exp], opts);
  if (step.overflow) {
    exp += 1;
    step = scaleAt(abs, exp, patterns[exp], opts);
  }
  const pattern = patterns[exp];
  if (exp < MIN_EXP || !pattern) return formatPlain(n, opts.fractionDigits ?? 0, decimal, group);
  let [int, frac = ''] = step.scaledText.split('.');
  if (opts.fractionDigits === undefined && /^0*$/.test(frac)) frac = '';
  const sign = n < 0 ? '-' : '';
  return sign + (pattern.prefix ?? '') + groupInt(int, group) + (frac ? decimal + frac : '') + pattern.suffix;
}

/** Cách "ngây thơ": chọn bậc trước, làm tròn sau, không kiểm tra tràn. */
export function summarizeNaive(n: number, patterns: PatternTable = VI_SHORT): string {
  const abs = Math.abs(n);
  const exp = abs === 0 ? 0 : Math.min(MAX_EXP, Math.floor(Math.log10(abs)));
  const p = patterns[exp];
  if (!p) return formatPlain(n);
  const base = Math.floor(exp / 3) * 3;
  const x = (abs / 10 ** base).toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return (n < 0 ? '-' : '') + x + p.suffix;
}
