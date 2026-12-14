/**
 * Chọn định dạng ngày theo khoảng thời gian, rồi định dạng bằng chuỗi ký hiệu kiểu PHP:
 * - người gọi đưa một bảng `{ today: 'g:i A', thisYear: 'M j', older: 'M j, Y' }`;
 * - các khoảng được xét theo thứ tự cố định (hôm nay, trong vòng 24 giờ, hôm qua, tuần này, …,
 *   cũ hơn, tương lai, mọi lúc), khoảng đầu tiên vừa có định dạng vừa chứa ngày sẽ thắng;
 * - không khớp khoảng nào thì dùng định dạng mặc định;
 * - đầu vào là số giây (Unix timestamp) hoặc Date; số quá lớn gần như chắc là nhầm mili giây.
 * Ý tưởng từ formatDate và intlRenderJSDateSymbol của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export const PERIOD_NAMES = [
  'today',
  'withinDay',
  'yesterday',
  'thisWeek',
  'withinWeek',
  'thisMonth',
  'withinMonth',
  'thisYear',
  'withinYear',
  'older',
  'future',
  'allOtherTimes',
] as const;

export type PeriodName = (typeof PERIOD_NAMES)[number];
export type PeriodFormats = Partial<Record<PeriodName, string>>;

export interface Period {
  name: PeriodName;
  start: number;
  end: number;
}

export const DEFAULT_FORMAT = 'M j, Y g:i A';
const DAY = 86_400_000;

/**
 * Tính các khoảng quanh `now` theo giờ địa phương.
 * `weekStartsOn`: 0 = Chủ nhật, 1 = Thứ hai, … (cùng quy ước với `Date.getDay()`).
 */
export function periodsAround(now: Date, weekStartsOn = 1): Period[] {
  const t = now.getTime();
  const y = now.getFullYear();
  const mo = now.getMonth();
  const midnight = new Date(y, mo, now.getDate()).getTime();
  const tomorrow = new Date(y, mo, now.getDate() + 1).getTime();
  const daysInMonth = new Date(y, mo + 1, 0).getDate();
  const daysInYear = new Date(y, 1, 29).getMonth() === 1 ? 366 : 365;
  const back = (now.getDay() - weekStartsOn + 7) % 7;
  const weekStart = new Date(y, mo, now.getDate() - back).getTime();
  const weekEnd = new Date(y, mo, now.getDate() - back + 7).getTime();
  return [
    { name: 'today', start: midnight, end: tomorrow },
    { name: 'withinDay', start: t - DAY, end: t + DAY },
    { name: 'yesterday', start: new Date(y, mo, now.getDate() - 1).getTime(), end: midnight },
    { name: 'thisWeek', start: weekStart, end: weekEnd },
    { name: 'withinWeek', start: t - 7 * DAY, end: t + 7 * DAY },
    { name: 'thisMonth', start: new Date(y, mo, 1).getTime(), end: new Date(y, mo + 1, 1).getTime() },
    { name: 'withinMonth', start: t - daysInMonth * DAY, end: t + daysInMonth * DAY },
    { name: 'thisYear', start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime() },
    { name: 'withinYear', start: t - daysInYear * DAY, end: t + daysInYear * DAY },
    { name: 'older', start: -Infinity, end: t },
    { name: 'future', start: t, end: Infinity },
    { name: 'allOtherTimes', start: -Infinity, end: Infinity },
  ];
}

/** Khoảng đầu tiên (theo thứ tự cố định) vừa có định dạng trong bảng vừa chứa `date`. */
export function pickFormat(date: Date, formats: PeriodFormats | string, now: Date, weekStartsOn = 1): { format: string; period: PeriodName | null } {
  if (typeof formats === 'string') return { format: formats, period: null };
  const x = date.getTime();
  for (const p of periodsAround(now, weekStartsOn)) {
    const f = formats[p.name];
    if (f != null && p.start <= x && x < p.end) return { format: f, period: p.name };
  }
  return { format: DEFAULT_FORMAT, period: null };
}

export interface DateWords {
  months: string[];
  monthsShort: string[];
  weekdays: string[];
  weekdaysShort: string[];
  am: string;
  pm: string;
  ordinal?: (day: number) => string;
}

export const EN_WORDS: DateWords = {
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  am: 'am',
  pm: 'pm',
  ordinal: (d) => (d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'),
};

export const VI_WORDS: DateWords = {
  months: Array.from({ length: 12 }, (_, i) => `tháng ${i + 1}`),
  monthsShort: Array.from({ length: 12 }, (_, i) => `thg ${i + 1}`),
  weekdays: ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'],
  weekdaysShort: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
  am: 'SA',
  pm: 'CH',
};

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Định dạng theo ký hiệu kiểu PHP `date()`. Dấu `\` thoát ký tự ngay sau nó. Ký tự lạ giữ nguyên. */
export function formatPHP(d: Date, pattern: string, words: DateWords = EN_WORDS): string {
  let out = '';
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    switch (c) {
      case '\\':
        i++;
        out += pattern[i] ?? '';
        break;
      case 'd': out += pad(d.getDate()); break;
      case 'j': out += d.getDate(); break;
      case 'S': out += words.ordinal?.(d.getDate()) ?? ''; break;
      case 'D': out += words.weekdaysShort[d.getDay()]; break;
      case 'l': out += words.weekdays[d.getDay()]; break;
      case 'F': out += words.months[d.getMonth()]; break;
      case 'M': out += words.monthsShort[d.getMonth()]; break;
      case 'm': out += pad(d.getMonth() + 1); break;
      case 'n': out += d.getMonth() + 1; break;
      case 'Y': out += d.getFullYear(); break;
      case 'y': out += String(d.getFullYear()).slice(-2); break;
      case 'a': out += h < 12 ? words.am : words.pm; break;
      case 'A': out += (h < 12 ? words.am : words.pm).toUpperCase(); break;
      case 'g': out += h12; break;
      case 'G': out += h; break;
      case 'h': out += pad(h12); break;
      case 'H': out += pad(h); break;
      case 'i': out += pad(d.getMinutes()); break;
      case 's': out += pad(d.getSeconds()); break;
      default: out += c;
    }
  }
  return out;
}

export interface ToDateResult {
  date: Date;
  /** Cảnh báo khi số vào trông như mili giây bị truyền nhầm làm giây. */
  warning?: 'looks-like-milliseconds';
}

/** Số và chuỗi số được hiểu là giây. Date giữ nguyên. Ngày không hợp lệ thì ném lỗi. */
export function toDate(input: number | string | Date): ToDateResult {
  let d: Date;
  if (input instanceof Date) d = input;
  else {
    const n = typeof input === 'string' ? Number(input) : input;
    if (!Number.isFinite(n)) throw new TypeError(`Không phải timestamp: ${JSON.stringify(input)}`);
    d = new Date(n * 1000);
  }
  if (Number.isNaN(d.getTime())) throw new RangeError('Ngày không hợp lệ');
  return d.getTime() >= 1e15 ? { date: d, warning: 'looks-like-milliseconds' } : { date: d };
}

export function formatDate(input: number | string | Date, formats: PeriodFormats | string, now = new Date(), words = EN_WORDS, weekStartsOn = 1): string {
  const { date } = toDate(input);
  return formatPHP(date, pickFormat(date, formats, now, weekStartsOn).format, words);
}
