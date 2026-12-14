/**
 * Gửi lỗi JavaScript về server mà không để một lỗi lặp lại làm ngập đường log, nhưng vẫn đếm đúng.
 *
 * - Bộ lọc theo dấu vân tay lỗi (`hash`): trong cửa sổ trượt 60 giây, mỗi lỗi chỉ được gửi tối đa 6
 *   lần. Lần thứ 7 trở đi bị bỏ và cộng vào bộ đếm `dropped`.
 * - Khi lỗi đó lại được phép gửi, bản gửi mang trọng số `dropped + 1`: server cộng trọng số là ra số
 *   lần xảy ra thật, dù chỉ nhận một phần.
 * - Dọn bộ nhớ: tối đa mỗi phút một lần, xoá các dấu vân tay không gặp lại trong 10 phút.
 * - Người gửi đánh số mọi lỗi trên trang (cả lỗi bị lọc), đính kèm danh sách dấu vân tay của các lỗi
 *   đã gửi trước đó (tối đa 15 lỗi đầu tiên), cắt chuỗi thông điệp và tham số ở 1024 ký tự.
 * - Bản gốc không có cách gửi phần `dropped` còn treo khi cơn bão dừng hẳn: lỗi không lặp lại thì số
 *   đó mất khi mục bị dọn. `pending()` ở đây trả về các mục còn treo để gửi tổng kết khi rời trang.
 *
 * Ý tưởng từ ErrorFilter và ErrorPoster của Facebook. Đây là bản viết lại.
 */

export interface FilterOptions {
  perWindow?: number;
  windowMs?: number;
  idleMs?: number;
  now?: () => number;
}

interface Entry {
  dropped: number;
  logged: number[];
  lastAccessed: number;
}

export class ErrorRateFilter {
  readonly perWindow: number;
  readonly windowMs: number;
  readonly idleMs: number;
  private now: () => number;
  private map = new Map<string, Entry>();
  private lastSweep = 0;

  constructor(o: FilterOptions = {}) {
    this.perWindow = o.perWindow ?? 6;
    this.windowMs = o.windowMs ?? 60_000;
    this.idleMs = o.idleMs ?? 10 * 60_000;
    this.now = o.now ?? (() => performance.now());
  }

  private sweep(t: number) {
    if (t <= this.lastSweep + this.windowMs) return;
    const cutoff = t - this.idleMs;
    for (const [k, e] of this.map) if (e.lastAccessed < cutoff) this.map.delete(k);
    this.lastSweep = t;
  }

  /** Trả về trọng số nếu được gửi, `null` nếu phải bỏ. */
  shouldLog(hash: string): number | null {
    const t = this.now();
    this.sweep(t);
    const e = this.map.get(hash);
    if (!e) {
      this.map.set(hash, { dropped: 0, logged: [t], lastAccessed: t });
      return 1;
    }
    e.lastAccessed = t;
    while (e.logged.length && e.logged[0] < t - this.windowMs) e.logged.shift();
    if (e.logged.length < this.perWindow) {
      const w = e.dropped + 1;
      e.dropped = 0;
      e.logged.push(t);
      return w;
    }
    e.dropped++;
    return null;
  }

  pending(): { hash: string; dropped: number }[] {
    return [...this.map].filter(([, e]) => e.dropped > 0).map(([hash, e]) => ({ hash, dropped: e.dropped }));
  }

  get size() {
    return this.map.size;
  }
}

export const MAX_STRING = 1024;
export const MAX_ANCESTORS = 15;

export function truncate(v: unknown, max = MAX_STRING): string {
  const s = String(v);
  return s.length > max ? s.slice(0, max - 3) + '...' : s;
}

/** Gộp cờ: bắt đầu từ danh sách mặc định, cờ `true` thì thêm, cờ `false` thì gỡ. */
export function mergeFlags(own: Record<string, boolean>, defaults: string[] = []): string[] {
  const set = new Set(defaults);
  for (const [k, on] of Object.entries(own)) on ? set.add(k) : set.delete(k);
  return [...set];
}

export interface NormalizedError {
  hash: string;
  name: string;
  messageFormat: string;
  messageParams: unknown[];
  extra?: Record<string, boolean>;
}

export interface ErrorPayload {
  hash: string;
  name: string;
  messageFormat: string;
  messageParams: string[];
  extra: string[];
  ancestors: string[];
  clientWeight: number;
  pagePosition: number;
}

export class ErrorReporter {
  private ancestors: string[] = [];
  private position = 0;
  private filter: ErrorRateFilter;
  private send: (p: ErrorPayload) => void;
  private defaults: { extra?: string[] };

  constructor(filter: ErrorRateFilter, send: (p: ErrorPayload) => void, defaults: { extra?: string[] } = {}) {
    this.filter = filter;
    this.send = send;
    this.defaults = defaults;
  }

  post(err: NormalizedError): boolean {
    this.position++;
    const w = this.filter.shouldLog(err.hash);
    if (w == null) return false;
    const payload: ErrorPayload = {
      hash: err.hash,
      name: err.name,
      messageFormat: truncate(err.messageFormat),
      messageParams: err.messageParams.map((p) => truncate(p)),
      extra: mergeFlags(err.extra ?? {}, this.defaults.extra),
      ancestors: this.ancestors.slice(),
      clientWeight: w,
      pagePosition: this.position,
    };
    if (this.ancestors.length < MAX_ANCESTORS) this.ancestors.push(err.hash);
    this.send(payload);
    return true;
  }
}

/** Dấu vân tay đơn giản cho demo: tên lỗi + thông điệp đã bỏ số + khung đầu của stack. */
export function fingerprint(name: string, messageFormat: string, topFrame = ''): string {
  const s = `${name}|${messageFormat.replace(/\d+/g, '#')}|${topFrame}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
