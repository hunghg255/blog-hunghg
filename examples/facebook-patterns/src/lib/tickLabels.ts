/**
 * Vạch trục số cho biểu đồ khi nhãn được rút gọn (1,2K, 3,4m): bước "đẹp", nới miền theo độ lớn,
 * và bớt số vạch khi hai nhãn liền nhau in ra giống hệt.
 *
 * - Bước: luỹ thừa 10 ngay dưới `span / count`, rồi nhân 10, 5 hoặc 2 theo tỉ lệ `count * step / span`
 *   so với 0,15, 0,35 và 0,75.
 * - Vạch: bội của bước nằm trong [start, stop]. Nếu định dạng rút gọn làm hai vạch liền nhau trùng nhãn
 *   (1200 và 1240 đều thành "1,2K") thì gọi lại với `count - 1`, tới khi hết trùng.
 * - Còn tối đa 2 vạch thì trả [start, giữa, stop] (khi count > 2 và stop > 1) hoặc [start, stop].
 * - Nới miền: làm tròn hai đầu theo **độ lớn của chính hai đầu** (10^(round(log10|x|) - 1)), không theo
 *   khoảng cách. Hai đầu bằng nhau thì mở một bước về phía 0.
 * - Bản gốc làm tròn đầu `stop` âm về phía 0 (`-floor(|stop| / step)`), nên miền toàn số âm có thể có
 *   vạch cuối lớn hơn `stop`. Ở đây dùng `floor(stop / step)` cho mọi dấu; `legacyNegative: true` giữ
 *   cách gốc để so.
 *
 * Ý tưởng từ SpectrumBaseNumberScale và SpectrumNumberUtilities của Facebook. Đây là bản viết lại.
 */

const fmt1 = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return r.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
};

/** Rút gọn số nguyên: một chữ số thập phân, hậu tố K, m, b. */
export function shortFormat(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return fmt1(n / 1e9) + 'b';
  if (a >= 1e6) return fmt1(n / 1e6) + 'm';
  if (a >= 1e3) return fmt1(n / 1e3) + 'K';
  return Math.round(n).toLocaleString('vi-VN');
}

export interface TickOptions {
  /** Số chữ số thập phân của giá trị (bản gốc gọi là shift = 10^decimals). */
  decimals?: number;
  format?: (n: number) => string;
  legacyNegative?: boolean;
}

const ceilTo = (x: number, shift: number) => Math.ceil(x * shift) / shift;
const floorTo = (x: number, shift: number) => Math.floor(x * shift) / shift;

export function tickStep(lo: number, hi: number, count: number, decimals = 0): number {
  if (hi < lo) [lo, hi] = [hi, lo];
  const span = hi - lo;
  const shift = 10 ** decimals;
  let step = ceilTo(10 ** floorTo(Math.log10(span / count), shift), shift);
  const r = (count * step) / span;
  if (r <= 0.15) step *= 10;
  else if (r <= 0.35) step *= 5;
  else if (r <= 0.75) step *= 2;
  return step;
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  if (!(step > 0) || !Number.isFinite(step)) return out;
  const n = Math.ceil((to - from) / step);
  for (let i = 0; i < n; i++) out.push(+(from + i * step).toPrecision(12));
  return out;
}

export interface TickResult {
  ticks: number[];
  /** Các số vạch đã thử, theo thứ tự. */
  tries: number[];
}

export function ticks(lo: number, hi: number, count: number, o: TickOptions = {}): TickResult {
  const format = o.format ?? shortFormat;
  const tries: number[] = [];
  const run = (c: number): number[] => {
    tries.push(c);
    let start = lo,
      stop = hi;
    if (stop < start) [start, stop] = [stop, start];
    const span = stop - start;
    const step = tickStep(start, stop, c, o.decimals ?? 0);
    let first: number, last: number;
    if (o.legacyNegative) {
      const si = start > 0 ? 1 : -1,
        sj = stop > 0 ? 1 : -1;
      first = si * Math.ceil(Math.abs(start / step)) * step;
      last = sj * Math.floor(Math.abs(stop / step)) * step;
    } else {
      first = Math.ceil(start / step) * step;
      last = Math.floor(stop / step) * step;
    }
    const t = range(first, last + step * 0.5, step);
    if (t[0] < start) t.shift();
    const labels = t.map(format);
    if (labels.some((l, i) => i > 0 && l === labels[i - 1])) return run(c - 1);
    if (t.length <= 2) return c > 2 && stop > 1 ? [start, start + span / 2, stop] : [start, stop];
    return t;
  };
  return { ticks: run(count), tries };
}

/** Độ lớn để làm tròn một đầu miền: 10^(round(log10|x|) - 1). */
export const magnitude = (x: number) => (x === 0 ? 0 : 10 ** (Math.round(Math.log10(Math.abs(x))) - 1));

export function niceDomain(lo: number, hi: number, decimals = 0): [number, number] {
  const d = Math.max(magnitude(lo), magnitude(hi), 1 / 10 ** decimals);
  if (lo === hi) {
    let b = Math.ceil(hi / d) * d,
      a = b - d;
    if (b >= 0) {
      a = Math.max(a, 0);
      b = Math.max(b, d);
    }
    return [a, b];
  }
  if (lo < hi) return [Math.floor(lo / d) * d, Math.ceil(hi / d) * d];
  return [Math.ceil(lo / d) * d, Math.floor(hi / d) * d];
}
