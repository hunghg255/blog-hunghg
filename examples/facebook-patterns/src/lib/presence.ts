/**
 * Viết lại ý tưởng của `PresenceStatus`, `LastActiveTimes` và `AvailableList` (facebook.com, chấm xanh ở thanh chat):
 * - mỗi người có "lần hoạt động cuối" (giây), chỉ cho tiến lên: bản tin cũ đến muộn không kéo lùi;
 * - online = bây giờ − lần cuối < ngưỡng (active_cutoff);
 * - người đang online được đặt MỘT hẹn giờ đúng tới lúc vượt ngưỡng, hết giờ thì kiểm tra lại,
 *   nên chấm xanh tự tắt mà không cần quét cả danh sách theo chu kỳ;
 * - tín hiệu phụ sửa trạng thái cũ: thấy người đó đang gõ hay vừa gửi tin thì coi là online ngay;
 * - người đó tắt hiển thị (quyền riêng tư) thì luôn trả về offline, dù dữ liệu nói gì;
 * - nhiều thay đổi liền nhau chỉ báo "change" một lần (gom trong cùng một lượt).
 * Khác bản gốc: đồng hồ và hẹn giờ truyền vào (để test), không có kênh MQTT hay số liệu ODS.
 */

export type Status = 'active' | 'offline';

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  /** Lên lịch "cuối lượt": mặc định queueMicrotask. */
  defer?(fn: () => void): void;
}

export interface PresenceOptions {
  /** Ngưỡng online, giây. */
  activeCutoff: number;
  clock?: Clock;
  /** Người dùng này có cho người khác thấy mình online không. */
  allows?(id: string): boolean;
}

export interface PresenceStore {
  get(id: string): Status;
  lastActive(id: string): number;
  /** Bản tin từ máy chủ: { id: giây hoạt động cuối }. */
  updateLastActive(map: Record<string, number>): void;
  /** Tín hiệu phụ: đang gõ, vừa gửi tin. Đặt lần cuối = bây giờ. */
  markActive(id: string, source: string): void;
  onlineIds(): string[];
  /** Có hẹn giờ cho ai (để demo và test). */
  pendingTimers(): string[];
  subscribe(fn: (changed: string[]) => void): () => void;
  dispose(): void;
}

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createPresence(opts: PresenceOptions): PresenceStore {
  const clock = opts.clock ?? realClock;
  const defer = clock.defer ?? ((f: () => void) => queueMicrotask(f));
  const last = new Map<string, number>();
  const status = new Map<string, Status>();
  const timers = new Map<string, unknown>();
  const subs = new Set<(changed: string[]) => void>();
  let changed = new Set<string>();
  let flushScheduled = false;

  const nowSec = () => clock.now() / 1000;

  function notify(id: string) {
    changed.add(id);
    if (flushScheduled) return;
    flushScheduled = true;
    defer(() => {
      flushScheduled = false;
      const list = [...changed];
      changed = new Set();
      subs.forEach((f) => f(list));
    });
  }

  function check(id: string) {
    const t = last.get(id) ?? 0;
    const age = nowSec() - t;
    const next: Status = age < opts.activeCutoff ? 'active' : 'offline';
    if (status.get(id) !== next) {
      status.set(id, next);
      notify(id);
    }
    const old = timers.get(id);
    if (old !== undefined) clock.clearTimeout(old);
    timers.delete(id);
    if (next === 'active') {
      // hẹn đúng lúc người này vượt ngưỡng, +1ms để chắc đã qua mốc
      const ms = (opts.activeCutoff - age) * 1000 + 1;
      timers.set(
        id,
        clock.setTimeout(() => {
          timers.delete(id);
          check(id);
        }, ms),
      );
    }
  }

  return {
    get(id) {
      if (opts.allows && !opts.allows(id)) return 'offline';
      return status.get(id) ?? 'offline';
    },
    lastActive: (id) => last.get(id) ?? 0,
    updateLastActive(map) {
      for (const [id, t] of Object.entries(map)) {
        if (!(t > 0)) continue;
        const prev = last.get(id) ?? 0;
        if (t > prev) last.set(id, t); // chỉ tiến lên
        check(id);
      }
    },
    markActive(id) {
      last.set(id, Math.max(last.get(id) ?? 0, nowSec()));
      check(id);
    },
    onlineIds() {
      return [...status].filter(([id, s]) => s === 'active' && (!opts.allows || opts.allows(id))).map(([id]) => id);
    },
    pendingTimers: () => [...timers.keys()],
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    dispose() {
      timers.forEach((t) => clock.clearTimeout(t));
      timers.clear();
      subs.clear();
    },
  };
}

/** Nhãn ngắn kiểu "5 phút", "3 giờ", "2 ngày"; quá 3 ngày thì không hiện. */
export function shortLastActive(lastSec: number, nowSec: number): string | null {
  if (!lastSec || lastSec < 0) return null;
  const minutes = Math.floor((nowSec - lastSec) / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes <= 1) return '1 phút';
  if (minutes < 60) return `${minutes} phút`;
  if (hours < 24) return `${hours} giờ`;
  if (days < 3) return `${days} ngày`;
  return null;
}
