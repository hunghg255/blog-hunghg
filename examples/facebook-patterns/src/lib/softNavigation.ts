/**
 * Chuyển trang "mềm" (thay nội dung bằng JS, không tải lại trang) mà không mang rác theo:
 * - timer của trang được ghi sổ: setTimeout, setInterval, requestAnimationFrame đi qua một lớp bọc,
 *   timeout tự xoá khỏi sổ khi chạy, và khi chuyển trang thì huỷ hết những gì còn trong sổ;
 *   timer nào cần sống qua lần chuyển trang thì gọi bản "across transitions", không ghi sổ;
 * - chỉ chuyển mềm khi URL cùng domain, không đi qua trang chuyển hướng ra ngoài, không mang tham số
 *   bị cấm và không khớp danh sách trang phải tải cứng;
 * - sau N lần chuyển mềm thì tải cứng một lần, để bộ nhớ rò rỉ có chỗ được dọn;
 * - nếu máy chủ báo phiên bản đã khác, tải cứng và ghi lại thời gian đã mất vào sessionStorage,
 *   trang mới đọc ra trong vòng 10 giây.
 * Ý tưởng từ Quickling, QuickPipeRequest, TimerStorage, QuicklingRefreshOverheadUtil của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export type TimerKind = 'timeout' | 'interval' | 'frame';

export interface TimerHost {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
  requestAnimationFrame(fn: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
}

export interface PageTimers {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
  requestAnimationFrame(fn: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
  /** Không ghi sổ: sống qua lần chuyển trang. */
  acrossTransitions: Pick<TimerHost, 'setTimeout' | 'setInterval'>;
  /** Huỷ mọi timer trong sổ. Trả về số timer đã huỷ theo loại. */
  clearAll(): Record<TimerKind, number>;
  pending(): Record<TimerKind, number>;
}

export function createPageTimers(host: TimerHost): PageTimers {
  const book: Record<TimerKind, Set<number>> = { timeout: new Set(), interval: new Set(), frame: new Set() };
  const cancel: Record<TimerKind, (id: number) => void> = {
    timeout: (id) => host.clearTimeout(id),
    interval: (id) => host.clearInterval(id),
    frame: (id) => host.cancelAnimationFrame(id),
  };
  const count = () => ({ timeout: book.timeout.size, interval: book.interval.size, frame: book.frame.size });

  return {
    setTimeout(fn, ms) {
      // id chỉ có sau khi gọi host, nên callback đọc nó qua biến đóng
      let id = 0;
      id = host.setTimeout(() => {
        book.timeout.delete(id);
        fn();
      }, ms);
      book.timeout.add(id);
      return id;
    },
    clearTimeout(id) {
      host.clearTimeout(id);
      // bản gốc không xoá khỏi sổ ở đây; sổ vẫn đúng nhưng phình dần tới lần chuyển trang kế
      book.timeout.delete(id);
    },
    setInterval(fn, ms) {
      const id = host.setInterval(fn, ms);
      book.interval.add(id);
      return id;
    },
    clearInterval(id) {
      host.clearInterval(id);
      book.interval.delete(id);
    },
    requestAnimationFrame(fn) {
      let id = 0;
      id = host.requestAnimationFrame((t) => {
        book.frame.delete(id);
        fn(t);
      });
      book.frame.add(id);
      return id;
    },
    cancelAnimationFrame(id) {
      host.cancelAnimationFrame(id);
      book.frame.delete(id);
    },
    acrossTransitions: {
      setTimeout: (fn, ms) => host.setTimeout(fn, ms),
      setInterval: (fn, ms) => host.setInterval(fn, ms),
    },
    clearAll() {
      const before = count();
      for (const kind of Object.keys(book) as TimerKind[]) {
        book[kind].forEach(cancel[kind]);
        book[kind].clear();
      }
      return before;
    },
    pending: count,
  };
}

export interface SoftNavRules {
  /** Domain của trang hiện tại. */
  currentHost: string;
  /** Đường dẫn trang chuyển hướng ra ngoài, tham số `u` là đích. Facebook dùng `/l.php`. */
  redirectPath?: string;
  /** Có tham số này thì phải tải cứng. */
  blockedParams?: string[];
  /** Đường dẫn (kèm query) khớp thì phải tải cứng. */
  hardOnly?: RegExp;
}

export type NavVerdict =
  | { kind: 'soft' }
  | { kind: 'hard'; reason: 'hash-only' | 'other-host' | 'redirect-out' | 'blocked-param' | 'hard-only' | 'limit' };

/** URL này có chuyển mềm được không (chưa xét giới hạn số lần). */
export function checkSoftNavigable(href: string, rules: SoftNavRules): NavVerdict {
  if (href === '#') return { kind: 'hard', reason: 'hash-only' };
  const url = new URL(href, 'https://' + rules.currentHost + '/');
  if (url.host !== rules.currentHost) return { kind: 'hard', reason: 'other-host' };
  if (rules.redirectPath && url.pathname === rules.redirectPath) {
    const target = url.searchParams.get('u');
    if (target) {
      try {
        const t = new URL(target);
        if (t.host !== rules.currentHost) return { kind: 'hard', reason: 'redirect-out' };
      } catch {
        // đích không phải URL tuyệt đối: coi như cùng trang
      }
    }
  }
  for (const p of rules.blockedParams ?? []) {
    if (url.searchParams.has(p)) return { kind: 'hard', reason: 'blocked-param' };
  }
  const pathWithQuery = url.pathname + url.search;
  if (rules.hardOnly && rules.hardOnly.test(pathWithQuery)) return { kind: 'hard', reason: 'hard-only' };
  return { kind: 'soft' };
}

export interface SoftNavigatorOptions {
  rules: SoftNavRules;
  /** Sau bao nhiêu lần chuyển (kể cả lần này) thì tải cứng. */
  maxSoftNavs: number;
  timers: PageTimers;
  /** Chạy trước khi bỏ trang cũ: gỡ listener, huỷ component. */
  onLeave?: () => void;
}

export function createSoftNavigator(opts: SoftNavigatorOptions) {
  let loads = 0;
  return {
    /**
     * Gọi khi người dùng bấm link. "soft" thì timer cũ đã được huỷ và
     * ứng dụng tự tải nội dung; "hard" thì để trình duyệt tải cả trang.
     */
    navigate(href: string): NavVerdict & { cleared?: Record<TimerKind, number> } {
      // bản gốc đếm trước khi xét URL, nên cả lần sẽ tải cứng vì URL cũng được đếm
      loads++;
      if (loads >= opts.maxSoftNavs) return { kind: 'hard', reason: 'limit' };
      const verdict = checkSoftNavigable(href, opts.rules);
      if (verdict.kind === 'hard') return verdict;
      const cleared = opts.timers.clearAll();
      opts.onLeave?.();
      return { kind: 'soft', cleared };
    },
    softLoads: () => loads,
  };
}

export interface ReloadOverheadOptions {
  storage: KeyValueStoreLike | null;
  /** Đồng hồ đơn điệu, ví dụ performance.timeOrigin + performance.now(). */
  monotonicNow: () => number;
  wallNow?: () => number;
  /** Quá thời gian này thì số đo cũ coi như không thuộc lần tải này. */
  maxAgeMs?: number;
}

export interface KeyValueStoreLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Đo thời gian bỏ phí khi một lần chuyển mềm phải đổi thành tải cứng
 * vì phiên bản máy chủ đã khác: từ lúc bấm link tới lúc biết phải tải lại.
 */
export function createReloadOverhead(o: ReloadOverheadOptions) {
  const wallNow = o.wallNow ?? Date.now;
  const maxAge = o.maxAgeMs ?? 10_000;
  let startedAt: number | null = null;
  return {
    onSoftStart() {
      startedAt = o.monotonicNow();
    },
    onVersionMatch() {
      startedAt = null;
    },
    /** Gọi ngay trước khi tải cứng vì lệch phiên bản. */
    onReloadStart(): boolean {
      if (startedAt === null || !o.storage) return false;
      o.storage.setItem('reload_overhead', String(o.monotonicNow() - startedAt));
      o.storage.setItem('reload_start', String(wallNow()));
      return true;
    },
    /** Trang mới gọi để lấy số đo, null nếu không có hoặc đã quá cũ. */
    read(at = wallNow()): number | null {
      if (!o.storage) return null;
      const start = o.storage.getItem('reload_start');
      if (start == null) return null;
      if (at - parseInt(start, 10) > maxAge) return null;
      const v = o.storage.getItem('reload_overhead');
      return v != null ? parseFloat(v) : null;
    },
  };
}
