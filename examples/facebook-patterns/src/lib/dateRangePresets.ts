/**
 * Viết lại ý tưởng của bộ chọn khoảng ngày `GeoDateRangePicker*` (facebook.com, công cụ báo cáo):
 * - khoảng ngày là nửa mở [start, end): "hôm nay" là [hôm nay, ngày mai), độ dài = end − start;
 * - preset lưu bằng TÊN và được tính lại từ "hôm nay" theo múi giờ mỗi lần mở,
 *   nên báo cáo lưu "7 ngày vừa qua" hôm sau vẫn đúng là 7 ngày vừa qua;
 * - "7 ngày vừa qua" là [hôm nay − 7, hôm nay): không gồm hôm nay (ngày chưa hết, số liệu chưa đủ);
 * - khoảng so sánh: "kỳ trước" là khoảng cùng độ dài ngay trước; "tháng/quý/năm trước" lùi cả hai đầu;
 * - bấm lịch: chưa có khoảng thì chọn một ngày; bấm ngày trước start thì kéo start,
 *   bấm sau thì đặt end; bấm đúng đầu hoặc cuối thì thu về một ngày; khoảng một ngày bấm lại thì bỏ chọn.
 * Khác bản gốc: lùi "tháng trước" theo ngày cuối (end − 1) rồi cộng 1, để [30/3, 31/3) không thành
 * khoảng rỗng [28/2, 28/2) như khi lùi thẳng cả start và end.
 */

import { add, compare, date, measure, toISO, type LocalDate } from './calendarPeriod';

export interface Interval {
  start: LocalDate;
  /** Không tính ngày end. */
  end: LocalDate;
}

export function interval(start: LocalDate, end: LocalDate): Interval {
  return { start, end };
}

export function lengthInDays(i: Interval): number {
  return measure(i.start, i.end, 'day');
}

export function isEmpty(i: Interval): boolean {
  return compare(i.start, i.end) >= 0;
}

export function lastDay(i: Interval): LocalDate {
  return add(i.end, { day: -1 });
}

export function formatInterval(i: Interval): string {
  if (isEmpty(i)) return `${toISO(i.start)} (rỗng)`;
  const n = lengthInDays(i);
  return n === 1 ? `${toISO(i.start)} (1 ngày)` : `${toISO(i.start)} → ${toISO(lastDay(i))} (${n} ngày)`;
}

/** "Hôm nay" theo một múi giờ IANA, không theo giờ máy. */
export function todayIn(timeZone: string, now: Date = new Date()): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ((acc[p.type] = p.value), acc), {});
  return date(+parts.year, +parts.month, +parts.day);
}

const startOfMonth = (d: LocalDate) => date(d.year, d.month, 1);
const startOfQuarter = (d: LocalDate) => date(d.year, d.month - ((d.month - 1) % 3), 1);
const tomorrow = (d: LocalDate) => add(d, { day: 1 });

export const PRESETS = {
  today: { label: 'Hôm nay', calc: (t: LocalDate) => interval(t, tomorrow(t)) },
  yesterday: { label: 'Hôm qua', calc: (t: LocalDate) => interval(add(t, { day: -1 }), t) },
  last_7_days: { label: '7 ngày vừa qua', calc: (t: LocalDate) => interval(add(t, { day: -7 }), t) },
  last_28_days: { label: '28 ngày vừa qua', calc: (t: LocalDate) => interval(add(t, { day: -28 }), t) },
  this_month: { label: 'Tháng này', calc: (t: LocalDate) => interval(startOfMonth(t), tomorrow(t)) },
  this_quarter: { label: 'Quý này', calc: (t: LocalDate) => interval(startOfQuarter(t), tomorrow(t)) },
  this_year: { label: 'Năm nay', calc: (t: LocalDate) => interval(date(t.year, 1, 1), tomorrow(t)) },
} as const;

export type PresetName = keyof typeof PRESETS;

/** Tính lại preset từ tên: gọi mỗi lần mở báo cáo, không lưu ngày cụ thể. */
export function resolvePreset(name: PresetName, today: LocalDate): Interval {
  return PRESETS[name].calc(today);
}

export type CompareName = 'previous_period' | 'previous_month' | 'previous_quarter' | 'previous_year';

export const COMPARE_LABELS: Record<CompareName, string> = {
  previous_period: 'Kỳ trước',
  previous_month: 'Tháng trước',
  previous_quarter: 'Quý trước',
  previous_year: 'Năm trước',
};

/** Lùi `months` tháng theo ngày cuối, có kẹp cuối tháng; không bao giờ ra khoảng rỗng. */
export function shiftMonths(i: Interval, months: number): Interval {
  const start = add(i.start, { month: months });
  const end = add(add(lastDay(i), { month: months }), { day: 1 });
  return compare(start, end) < 0 ? interval(start, end) : interval(start, tomorrow(start));
}

/** Cách của bản gốc: lùi thẳng cả hai đầu. Có thể ra khoảng rỗng. */
export function shiftMonthsNaive(i: Interval, months: number): Interval {
  return interval(add(i.start, { month: months }), add(i.end, { month: months }));
}

export function compareInterval(name: CompareName, i: Interval): Interval {
  switch (name) {
    case 'previous_period': {
      const n = lengthInDays(i);
      return interval(add(i.start, { day: -n }), i.start);
    }
    case 'previous_month':
      return shiftMonths(i, -1);
    case 'previous_quarter':
      return shiftMonths(i, -3);
    case 'previous_year':
      return shiftMonths(i, -12);
  }
}

/** Bấm một ngày trên lịch. Trả null nghĩa là bỏ chọn. */
export function clickDay(current: Interval | null, day: LocalDate): Interval | null {
  if (!current) return interval(day, tomorrow(day));
  const s = current.start;
  const e = lastDay(current);
  const isStart = compare(day, s) === 0;
  const isEnd = compare(day, e) === 0;
  if (isStart || isEnd) {
    if (compare(s, e) === 0) return null; // khoảng một ngày, bấm lại: bỏ chọn
    return interval(day, tomorrow(day)); // thu về đúng ngày vừa bấm
  }
  if (compare(day, s) < 0) return interval(day, current.end);
  return interval(s, tomorrow(day));
}

/** Gõ hai ô ngày theo thứ tự nào cũng được: lấy min và max. */
export function fromTwoDays(a: LocalDate, b: LocalDate): Interval {
  const [lo, hi] = compare(a, b) <= 0 ? [a, b] : [b, a];
  return interval(lo, tomorrow(hi));
}

export interface Validity {
  ok: boolean;
  message?: string;
}

export function validate(i: Interval | null, maxDays = 366): Validity {
  if (!i) return { ok: false, message: 'Chưa chọn khoảng ngày' };
  if (isEmpty(i)) return { ok: false, message: 'Khoảng ngày rỗng' };
  if (lengthInDays(i) > maxDays) return { ok: false, message: `Tối đa ${maxDays} ngày` };
  return { ok: true };
}
