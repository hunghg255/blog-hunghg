/**
 * Viết lại ý tưởng của `LocalDate.add` và `LocalDateInterval` (facebook.com, thư viện ngày giờ nội bộ):
 * - ngày là {year, month 1–12, day}, không giờ, không múi giờ;
 * - cộng tháng: nếu ngày bị tràn sang tháng sau (31/1 + 1 tháng = "31/2") thì lùi về ngày cuối tháng đích;
 * - đếm số tháng giữa hai ngày: ước lượng bằng hiệu năm*12 + hiệu tháng rồi lùi tối đa 2 bước
 *   tới khi start + n tháng không vượt end;
 * - đếm ngày: hiệu hai mốc nửa đêm UTC, làm tròn, nên giờ mùa hè không làm lệch;
 * - tách thành "x năm y tháng z ngày" theo kiểu tham lam: đo năm, cộng vào start, đo tháng trên phần còn lại...
 * Khác bản gốc: cho phép start > end (trả về số âm), có thêm tuần trong cách tách.
 */

export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

export type Unit = 'year' | 'month' | 'week' | 'day';
export type Period = Partial<Record<Unit, number>>;

export function date(year: number, month: number, day: number): LocalDate {
  return { year, month, day };
}

export function parseISODate(s: string): LocalDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`không phải YYYY-MM-DD: ${s}`);
  const d = date(+m[1]!, +m[2]!, +m[3]!);
  const back = fromUTC(toUTC(d));
  if (back.month !== d.month || back.day !== d.day) throw new Error(`ngày không tồn tại: ${s}`);
  return d;
}

export function toISO(d: LocalDate): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.year, 4)}-${p(d.month)}-${p(d.day)}`;
}

function toUTC(d: LocalDate): number {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day);
  return t.getTime();
}

function fromUTC(ms: number): LocalDate {
  const t = new Date(ms);
  return date(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function compare(a: LocalDate, b: LocalDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

export function daysInMonth(year: number, month: number): number {
  // ngày 0 của tháng sau = ngày cuối tháng này
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Cộng một chu kỳ. Năm/tháng trước, có kẹp cuối tháng; tuần và ngày sau. */
export function add(d: LocalDate, p: Period): LocalDate {
  let r = d;
  const months = (p.month ?? 0) + (p.year ?? 0) * 12;
  if (months) {
    const total = r.month - 1 + months;
    const year = r.year + Math.floor(total / 12);
    const month = (((total % 12) + 12) % 12) + 1;
    r = date(year, month, Math.min(r.day, daysInMonth(year, month)));
  }
  const days = (p.week ?? 0) * 7 + (p.day ?? 0);
  if (days) r = fromUTC(toUTC(r) + days * 86_400_000);
  return r;
}

/** Cách của bản gốc: để Date tự tràn, rồi thấy tháng lệch thì đặt ngày 0. Kết quả giống `add`. */
export function addMonthsByOverflow(d: LocalDate, months: number): LocalDate {
  const t = new Date(0);
  const target = d.month - 1 + months;
  t.setUTCFullYear(d.year, target, d.day);
  if (t.getUTCMonth() !== (((target % 12) + 12) % 12)) t.setUTCDate(0);
  return fromUTC(t.getTime());
}

/** Số đơn vị nguyên giữa start và end (end không tính). Âm nếu end < start. */
export function measure(start: LocalDate, end: LocalDate, unit: Unit): number {
  if (compare(start, end) > 0) return -measure(end, start, unit);
  switch (unit) {
    case 'day':
      return Math.round((toUTC(end) - toUTC(start)) / 86_400_000);
    case 'week':
      return Math.floor(measure(start, end, 'day') / 7);
    case 'year': {
      const n = end.year - start.year;
      return compare(add(start, { year: n }), end) <= 0 ? n : n - 1;
    }
    case 'month': {
      const guess = (end.year - start.year) * 12 + (end.month - start.month);
      // vì kẹp cuối tháng, start + guess tháng có thể vượt end: lùi tối đa 2 bước
      for (let n = guess; n > Math.max(0, guess - 2); n--) {
        if (compare(add(start, { month: n }), end) <= 0) return n;
      }
      return Math.max(0, guess - 2);
    }
  }
}

/** Tách tham lam theo thứ tự đơn vị cho trước. */
export function between(start: LocalDate, end: LocalDate, units: Unit[] = ['year', 'month', 'day']): Period {
  if (compare(start, end) > 0) {
    const p = between(end, start, units);
    return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === 0 ? 0 : -v]));
  }
  const res: Period = {};
  let cursor = start;
  for (const u of units) {
    const n = measure(cursor, end, u);
    res[u] = n;
    cursor = add(cursor, { [u]: n });
  }
  return res;
}

export function formatPeriod(p: Period): string {
  const names: Record<Unit, string> = { year: 'năm', month: 'tháng', week: 'tuần', day: 'ngày' };
  const parts = (Object.keys(names) as Unit[]).filter((u) => p[u]).map((u) => `${p[u]} ${names[u]}`);
  return parts.length ? parts.join(' ') : '0 ngày';
}
