/**
 * Đổi một số giây thành chữ kiểu "1 giờ 30 phút".
 *
 * - Tách bằng số nguyên: lấy đơn vị lớn nhất trước, phần dư đi xuống đơn vị nhỏ hơn. Không có tháng và năm,
 *   vì độ dài của chúng phụ thuộc ngày bắt đầu; cần "x tháng" thì tính theo lịch từ một ngày cụ thể.
 * - `largest` và `smallest` chọn khoảng đơn vị. Làm tròn tới `smallest` trước khi tách, nên 59 phút 40 giây với
 *   `smallest: 'minute'` ra "1 giờ", không ra "59 phút".
 * - `maxParts` giữ vài phần đầu; 0 giây ra "0 phút" (theo `smallest`), không ra chuỗi rỗng.
 * - Các phần nối bằng một dấu cách, không có cách thừa ở đầu, cuối hay giữa.
 *
 * `legacyFormatDuration` tái hiện bản gốc: năm 365,242 ngày, tháng trung bình 30,43 ngày, mỗi phần tính bằng phép
 * chia lấy dư trên số thực, rồi ghép sáu ô vào một mẫu có sẵn dấu cách.
 *
 * Ý tưởng từ ServicesDurationFormatter của Facebook. Đây là bản viết lại.
 */

export type DurationUnit = 'week' | 'day' | 'hour' | 'minute' | 'second';

const UNITS: { unit: DurationUnit; sec: number; long: string; short: string }[] = [
  { unit: 'week', sec: 604800, long: 'tuần', short: 'tuần' },
  { unit: 'day', sec: 86400, long: 'ngày', short: 'ngày' },
  { unit: 'hour', sec: 3600, long: 'giờ', short: 'g' },
  { unit: 'minute', sec: 60, long: 'phút', short: 'ph' },
  { unit: 'second', sec: 1, long: 'giây', short: 'gi' },
];

export interface DurationPart {
  unit: DurationUnit;
  value: number;
}

export interface DurationOptions {
  largest?: DurationUnit;
  smallest?: DurationUnit;
  maxParts?: number;
  short?: boolean;
  /** thêm "trở lên" khi thời lượng thay đổi theo dịch vụ */
  andUp?: boolean;
}

function unitIndex(u: DurationUnit): number {
  return UNITS.findIndex((x) => x.unit === u);
}

export function splitDuration(seconds: number, opts: DurationOptions = {}): DurationPart[] {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError(`Thời lượng không hợp lệ: ${seconds}`);
  const from = unitIndex(opts.largest ?? 'day');
  const to = unitIndex(opts.smallest ?? 'minute');
  if (from > to) throw new RangeError('largest phải lớn hơn hoặc bằng smallest');
  const step = UNITS[to].sec;
  let rest = Math.round(seconds / step) * step;
  const parts: DurationPart[] = [];
  for (let i = from; i <= to; i++) {
    const value = Math.floor(rest / UNITS[i].sec);
    rest -= value * UNITS[i].sec;
    if (value > 0) parts.push({ unit: UNITS[i].unit, value });
  }
  if (parts.length === 0) return [{ unit: UNITS[to].unit, value: 0 }];
  const max = opts.maxParts ?? Infinity;
  return parts.slice(0, Math.max(1, max));
}

export function formatDuration(seconds: number, opts: DurationOptions = {}): string {
  const text = splitDuration(seconds, opts)
    .map((p) => `${p.value} ${UNITS[unitIndex(p.unit)][opts.short ? 'short' : 'long']}`)
    .join(' ');
  return opts.andUp ? `${text} trở lên` : text;
}

export interface ServiceDuration {
  duration: number;
  enabled?: boolean;
  varies?: boolean;
  short?: boolean;
}

export function formatServiceDuration(s: ServiceDuration, opts: DurationOptions = {}): string {
  if (s.enabled === false) return 'Khoảng thời gian không cố định';
  return formatDuration(s.duration, { ...opts, andUp: s.varies, short: s.short });
}

// ---- bản gốc ----

export const LEGACY = {
  SEC_PER_DAY: 86400,
  AVG_DAYS_PER_MONTH: 30.43,
  AVG_DAYS_PER_YEAR: 365.242,
};

export function legacySplit(a: number) {
  const { SEC_PER_DAY, AVG_DAYS_PER_MONTH, AVG_DAYS_PER_YEAR } = LEGACY;
  return {
    years: Math.floor(a / (SEC_PER_DAY * AVG_DAYS_PER_YEAR)),
    months: Math.floor((a / (SEC_PER_DAY * AVG_DAYS_PER_MONTH)) % 12),
    days: Math.floor((a / SEC_PER_DAY) % AVG_DAYS_PER_MONTH),
    hours: Math.floor((a / 3600) % 24),
    minutes: Math.floor((a / 60) % 60),
    seconds: Math.floor(a % 60),
  };
}

export function legacyFormatDuration(a: number, andUp = false): string {
  const s = legacySplit(a);
  const cell = (n: number, label: string) => (n ? `${n} ${label}` : '');
  return [
    cell(s.years, 'năm'),
    cell(s.months, 'tháng'),
    cell(s.days, 'ngày'),
    cell(s.hours, 'giờ'),
    cell(s.minutes, 'phút'),
    cell(s.seconds, 'giây'),
    andUp ? 'trở lên' : '',
  ].join(' ');
}
