/**
 * "5 phút trước" kiểu Facebook, viết lại từ CometRelativeTimestamp.react, useServerTime và ServerTime.
 *
 * - Một bộ hẹn giờ chung cho mọi nhãn trên trang: một setInterval 60 giây, chạy ở độ ưu tiên thấp,
 *   gom các lần tick dồn lại thành một.
 * - Giờ "bây giờ" là giờ server, suy ra từ độ lệch lúc tải trang.
 * - Ba kiểu chữ: normal ("5 phút trước"), shortened ("5 phút"), minimized ("5 phút", dưới 1 phút là "1 phút").
 */

export type RelFormat = 'normal' | 'shortened' | 'minimized';
export type RelUnit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'year';

export const SEC_PER_MIN = 60;
export const MIN_PER_HOUR = 60;
export const HOUR_PER_DAY = 24;
export const DAY_PER_WEEK = 7;
export const DAY_PER_YEAR = 365;

export interface RelParts {
  unit: RelUnit;
  value: number;
}

/** Phép chia bậc thang của bản gốc: luôn làm tròn xuống, tuần dùng tới 364 ngày (52 tuần). */
export function relativeParts(nowMs: number, thenMs: number): RelParts {
  const sec = (nowMs - thenMs) / 1000;
  if (sec < SEC_PER_MIN) return { unit: 'second', value: sec };
  const min = Math.floor(sec / SEC_PER_MIN);
  if (min < MIN_PER_HOUR) return { unit: 'minute', value: min };
  const hour = Math.floor(min / MIN_PER_HOUR);
  if (hour < HOUR_PER_DAY) return { unit: 'hour', value: hour };
  const day = Math.floor(hour / HOUR_PER_DAY);
  if (day < DAY_PER_WEEK) return { unit: 'day', value: day };
  if (day < DAY_PER_YEAR) return { unit: 'week', value: Math.floor(day / DAY_PER_WEEK) };
  return { unit: 'year', value: Math.floor(day / DAY_PER_YEAR) };
}

const VI: Record<Exclude<RelUnit, 'second'>, string> = { minute: 'phút', hour: 'giờ', day: 'ngày', week: 'tuần', year: 'năm' };

/** Chữ tiếng Việt như chuỗi fbt của bản gốc. */
export function formatRelative(nowMs: number, thenMs: number, format: RelFormat = 'normal'): string {
  const { unit, value } = relativeParts(nowMs, thenMs);
  if (unit === 'second') {
    if (format === 'minimized') return '1 phút';
    if (format === 'shortened') return 'Vừa xong';
    return 'vài giây trước';
  }
  const word = VI[unit];
  if (format !== 'normal') return `${value} ${word}`;
  if (value === 1 && (unit === 'minute' || unit === 'hour')) return `khoảng 1 ${word} trước`;
  return `${value} ${word} trước`;
}

/**
 * Bản dùng Intl.RelativeTimeFormat, xử lý thêm thời điểm tương lai (đồng hồ máy chạy nhanh
 * hoặc bài hẹn giờ) thay vì gọi mọi số âm là "vài giây trước".
 */
export function formatRelativeIntl(nowMs: number, thenMs: number, locale = 'vi'): string {
  const diffSec = (thenMs - nowMs) / 1000; // âm = quá khứ
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  const sign = Math.sign(diffSec) || -1;
  if (abs < 60) return rtf.format(0, 'second');
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86400],
    ['week', 604800],
    ['month', 30 * 86400],
    ['year', 365 * 86400],
  ];
  let unit: Intl.RelativeTimeFormatUnit = 'minute';
  let size = 60;
  for (const [u, s] of steps) if (abs >= s) [unit, size] = [u, s];
  return rtf.format(sign * Math.floor(abs / size), unit);
}

/** Khi nào nhãn đổi chữ lần tới (ms kể từ bây giờ). Dùng để hẹn giờ đúng lúc thay vì tick mỗi phút. */
export function msUntilNextChange(nowMs: number, thenMs: number): number {
  const age = nowMs - thenMs;
  if (age < 0) return -age; // tương lai: đợi tới lúc nó thành quá khứ
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const { unit, value } = relativeParts(nowMs, thenMs);
  let next: number;
  if (unit === 'second') next = MIN;
  else if (unit === 'minute') next = (value + 1) * MIN;
  else if (unit === 'hour') next = (value + 1) * HOUR;
  else if (unit === 'day') next = (value + 1) * DAY;
  else if (unit === 'week') next = Math.min((value + 1) * 7 * DAY, 365 * DAY);
  else next = (value + 1) * 365 * DAY;
  return Math.max(1, next - age);
}

/* ---------------- Giờ server ---------------- */

export interface ServerClock {
  /** Giờ server ước lượng, ms. */
  now(): number;
  /** Độ lệch: giờ máy trừ giờ server. */
  skew(): number;
  update(serverMs: number): void;
}

/**
 * ServerTime của bản gốc: lúc tải trang server gửi kèm giờ của nó, client nhớ độ lệch.
 * `clientNow` tiêm vào được để test và để demo giả đồng hồ máy chạy sai.
 */
export function createServerClock(initialServerMs: number, clientNow: () => number = Date.now): ServerClock {
  let offset = clientNow() - initialServerMs;
  return {
    now: () => clientNow() - offset,
    skew: () => offset,
    update(serverMs) {
      offset = clientNow() - serverMs;
    },
  };
}

/* ---------------- Một bộ hẹn giờ cho cả trang ---------------- */

export interface TickerOptions {
  intervalMs?: number;
  /** Lên lịch chạy ở độ ưu tiên thấp. Bản gốc dùng JSScheduler.scheduleSpeculativeCallback. */
  schedule?: (cb: () => void) => void;
  setInterval?: (cb: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
}

/**
 * Tập listener dùng chung một setInterval. Interval chỉ tồn tại khi có ít nhất một listener.
 * Cờ `pending` chặn việc xếp hàng nhiều lần chạy khi tab bị bóp (tab nền) rồi tỉnh dậy.
 */
export function createSharedTicker(opts: TickerOptions = {}) {
  const intervalMs = opts.intervalMs ?? 60_000;
  const schedule =
    opts.schedule ??
    ((cb: () => void) => {
      const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
      if (ric) ric(cb, { timeout: 1000 });
      else setTimeout(cb, 0);
    });
  const setI = opts.setInterval ?? ((cb, ms) => setInterval(cb, ms));
  const clearI = opts.clearInterval ?? ((id) => clearInterval(id as ReturnType<typeof setInterval>));
  const listeners = new Set<() => void>();
  let timer: unknown = null;
  let pending = false;
  let ticks = 0;
  let runs = 0;

  function flush() {
    runs++;
    listeners.forEach((l) => l());
    pending = false;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (timer == null) {
      timer = setI(() => {
        ticks++;
        if (!pending) {
          pending = true;
          schedule(flush);
        }
      }, intervalMs);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && timer != null) {
        clearI(timer);
        timer = null;
      }
    };
  }

  return {
    subscribe,
    stats: () => ({ listeners: listeners.size, active: timer != null, ticks, runs }),
  };
}
