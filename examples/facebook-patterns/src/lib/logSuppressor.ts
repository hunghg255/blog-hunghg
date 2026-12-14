/**
 * Chặn "bão log": một sự kiện bị ghi quá dày thì tạm ngừng ghi nó.
 * Viết lại từ createLogSuppressor của Facebook (logger của Ads Power Editor dùng nó).
 *
 * Mỗi khoá (ví dụ "ui-click-save") giữ count, first, last.
 *   tốc độ = count / (last - first) tính bằng giây
 *   chặn khi: đã quan sát đủ lâu (> minPeriodSec) VÀ tốc độ > maxPerSecond
 * Lần đầu bị chặn trả về 'begin' kèm tốc độ, để ghi đúng một dòng cảnh báo thay cho cả ngàn dòng.
 * Một vòng quét định kỳ (resetPeriodSec) xoá khoá đã im quá minPeriodSec hoặc có tốc độ thấp:
 * khoá được thả ra và đếm lại từ đầu.
 *
 * Thêm so với bản gốc: đếm số lần đã bỏ, và vòng quét trả về danh sách khoá vừa được thả
 * kèm số đó, để ghi một dòng "đã bỏ N lần" khi bão tan.
 */

export interface SuppressorConfig {
  /** Số lần mỗi giây tối đa. */
  maxPerSecond: number;
  /** Phải quan sát ít nhất bấy nhiêu giây mới xét chặn; cũng là thời gian im lặng để thả. */
  minPeriodSec: number;
  /** Chu kỳ quét để thả khoá. */
  resetPeriodSec: number;
  now?: () => number;
}

export type Verdict =
  | { type: 'pass' }
  | { type: 'begin'; avgPerSecond: number }
  | { type: 'drop' };

interface Entry {
  count: number;
  first: number;
  last: number;
  throttled: boolean;
  dropped: number;
}

export interface Released {
  key: string;
  dropped: number;
}

export function createLogSuppressor(cfg: SuppressorConfig) {
  const now = cfg.now ?? Date.now;
  const entries = new Map<string, Entry>();

  function check(key: string): Verdict {
    const t = now();
    let e = entries.get(key);
    if (!e) {
      e = { count: 0, first: t, last: t, throttled: false, dropped: 0 };
      entries.set(key, e);
    }
    e.count++;
    e.last = t;
    if (e.throttled) {
      e.dropped++;
      return { type: 'drop' };
    }
    const span = (e.last - e.first) / 1000;
    const rate = e.count / (span || 1);
    if (span > cfg.minPeriodSec && rate > cfg.maxPerSecond) {
      e.throttled = true;
      return { type: 'begin', avgPerSecond: Math.round(rate) };
    }
    return { type: 'pass' };
  }

  /** Thả khoá đã im lặng đủ lâu hoặc có tốc độ dưới ngưỡng. Gọi mỗi resetPeriodSec. */
  function sweep(): Released[] {
    const t = now();
    const released: Released[] = [];
    for (const [key, e] of entries) {
      const idle = (t - e.last) / 1000;
      const span = (e.last - e.first) / 1000;
      const rate = span > 0 ? e.count / span : Infinity;
      if (idle > cfg.minPeriodSec || rate < cfg.maxPerSecond) {
        entries.delete(key);
        if (e.throttled) released.push({ key, dropped: e.dropped });
      }
    }
    return released;
  }

  return {
    check,
    sweep,
    isThrottled: (key: string) => entries.get(key)?.throttled ?? false,
    snapshot: () =>
      [...entries.entries()].map(([key, e]) => ({
        key,
        count: e.count,
        throttled: e.throttled,
        dropped: e.dropped,
        rate: e.last > e.first ? e.count / ((e.last - e.first) / 1000) : e.count,
      })),
  };
}

export interface LogRecord {
  key: string;
  data?: Record<string, unknown>;
}

/**
 * Bọc một hàm ghi log: tự chặn, tự ghi dòng 'log_throttled' khi bắt đầu chặn,
 * và dòng 'log_unthrottled' (kèm số đã bỏ) khi thả. Hai khoá này không bao giờ bị chặn.
 */
export function withSuppression(write: (rec: LogRecord) => void, cfg: SuppressorConfig) {
  const s = createLogSuppressor(cfg);
  let timer: ReturnType<typeof setInterval> | null = null;

  function log(rec: LogRecord) {
    const v = s.check(rec.key);
    if (v.type === 'pass') write(rec);
    else if (v.type === 'begin') write({ key: 'log_throttled', data: { original: rec.key, avgPerSecond: v.avgPerSecond } });
  }
  function sweep() {
    for (const r of s.sweep()) write({ key: 'log_unthrottled', data: { original: r.key, dropped: r.dropped } });
  }
  return {
    log,
    sweep,
    start() {
      if (timer === null) timer = setInterval(sweep, cfg.resetPeriodSec * 1000);
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
    suppressor: s,
  };
}
