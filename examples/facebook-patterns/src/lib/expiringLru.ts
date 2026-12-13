/**
 * LRU có hạn dùng, viết lại từ LRUKeyedExpiringCache của Facebook.
 *
 * - LRU bằng Map: Map giữ thứ tự chèn, nên "dùng tới" = xoá rồi chèn lại, mục cũ nhất là key đầu tiên.
 * - Hết hạn kiểu "cơ hội thứ hai": mỗi chu kỳ (mặc định 15 phút) quét một lần; mục nào chưa được
 *   đọc từ lần quét trước thì xoá, mục đã được đọc thì hạ cờ và cho sống thêm một chu kỳ.
 *   Không cần lưu thời điểm cho từng mục, chỉ một bit.
 * - keyFn biến key bất kỳ (object, mảng) thành chuỗi để làm key của Map.
 */

export interface Timers {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

const realTimers: Timers = {
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

interface Entry<V> {
  data: V;
  accessed: boolean;
}

export interface ExpiringLruOptions {
  maxSize?: number;
  /** Chu kỳ quét, ms. 0 = không bao giờ hết hạn. Bản gốc: 15 phút. */
  sweepMs?: number;
  timers?: Timers;
}

export class ExpiringLru<K, V> {
  private readonly map = new Map<string, Entry<V>>();
  private readonly keyFn: (k: K) => string;
  private readonly maxSize: number;
  private readonly sweepMs: number;
  private readonly timers: Timers;
  private timer: unknown = null;
  /** Chỉ để demo: đếm số mục bị xoá vì đầy và vì hết hạn. */
  evicted = 0;
  expired = 0;

  constructor(keyFn: (k: K) => string, opts: ExpiringLruOptions = {}) {
    this.keyFn = keyFn;
    this.maxSize = opts.maxSize ?? 1000;
    this.sweepMs = opts.sweepMs ?? 15 * 60_000;
    this.timers = opts.timers ?? realTimers;
    if (!(this.maxSize > 0)) throw new Error('maxSize phải > 0');
  }

  private schedule() {
    if (this.timer != null) this.timers.clearTimeout(this.timer);
    this.timer = null;
    if (this.sweepMs <= 0) return;
    this.timer = this.timers.setTimeout(() => this.sweep(), this.sweepMs);
  }

  /** Một vòng quét. Công khai để demo bấm tay được. */
  sweep() {
    this.timer = null;
    for (const [key, entry] of [...this.map]) {
      if (!entry.accessed) {
        this.map.delete(key);
        this.expired++;
      } else entry.accessed = false;
    }
    if (this.map.size > 0) this.schedule();
  }

  get(key: K): V | undefined {
    const k = this.keyFn(key);
    const entry = this.map.get(k);
    if (!entry) return undefined;
    entry.accessed = true;
    this.map.delete(k);
    this.map.set(k, entry);
    return entry.data;
  }

  /** Trả về true nếu phải đuổi một mục cũ để có chỗ. */
  set(key: K, value: V): boolean {
    if (this.map.size === 0) this.schedule(); // đồng hồ chỉ chạy khi cache có dữ liệu
    const k = this.keyFn(key);
    this.map.delete(k); // ghi đè key cũ không tính là đầy
    let evicted = false;
    if (this.map.size >= this.maxSize) {
      const oldest = this.map.keys().next().value as string;
      this.map.delete(oldest);
      this.evicted++;
      evicted = true;
    }
    this.map.set(k, { data: value, accessed: true });
    return evicted;
  }

  has(key: K): boolean {
    return this.map.has(this.keyFn(key)); // không tính là "đọc"
  }

  get size() {
    return this.map.size;
  }

  clear() {
    this.map.clear();
    if (this.timer != null) this.timers.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Thứ tự từ cũ nhất tới mới nhất, kèm cờ đã đọc. */
  snapshot(): { key: string; accessed: boolean; data: V }[] {
    return [...this.map].map(([key, e]) => ({ key, accessed: e.accessed, data: e.data }));
  }
}

/**
 * Khoá ổn định cho object: sắp xếp key, để {a:1,b:2} và {b:2,a:1} là một.
 * JSON.stringify thường phụ thuộc thứ tự tạo key.
 */
export function stableKey(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableKey(obj[k])}`)
    .join(',')}}`;
}

/** Bản "hạn dùng chính xác" để so sánh: lưu thời điểm ghi, đọc thì kiểm tra tuổi. */
export class TtlLru<K, V> {
  private readonly map = new Map<string, { data: V; at: number }>();
  private readonly keyFn: (k: K) => string;
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private readonly now: () => number;
  constructor(keyFn: (k: K) => string, maxSize: number, ttlMs: number, now: () => number = Date.now) {
    this.keyFn = keyFn;
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.now = now;
  }
  get(key: K): V | undefined {
    const k = this.keyFn(key);
    const e = this.map.get(k);
    if (!e) return undefined;
    if (this.now() - e.at > this.ttlMs) {
      this.map.delete(k);
      return undefined;
    }
    this.map.delete(k);
    this.map.set(k, e);
    return e.data;
  }
  set(key: K, value: V) {
    const k = this.keyFn(key);
    this.map.delete(k);
    if (this.map.size >= this.maxSize) this.map.delete(this.map.keys().next().value as string);
    this.map.set(k, { data: value, at: this.now() });
  }
  get size() {
    return this.map.size;
  }
}
