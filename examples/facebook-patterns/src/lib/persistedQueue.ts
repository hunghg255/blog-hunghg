/**
 * Hàng đợi sống trong RAM khi tab hiện, xuống localStorage khi tab ẩn.
 * Viết lại từ PersistedQueue của Facebook (hàng đợi log Falco dùng nó).
 *
 * Ý tưởng giữ lại:
 *   - Tab đang hiện: mọi thứ ở RAM, không đụng storage (rẻ).
 *   - Tab ẩn hoặc sắp đóng: ngừng phát việc, ghi phần chưa xong xuống một key riêng của tab.
 *   - Tab hiện lại (hoặc tab mới mở): giữ khoá giữa các tab, gom mọi key cùng tên,
 *     bỏ phần quá cũ, xoá key rồi đưa vào hàng đợi.
 *   - Việc lỗi được đưa về đầu hàng để thử lại trước.
 *
 * Sửa so với bản gốc:
 *   - Bản gốc dùng danh sách liên kết đôi, và markItemAsFailed nối sai con trỏ: phần tử phía sau
 *     có thể bị gửi hai lần hoặc biến mất. Ở đây dùng mảng `pending` + Set `inflight`.
 *   - Tuổi tính theo lúc GHI (savedAt), không theo lúc tạo hàng đợi; đơn vị là mili giây.
 *   - Khi khôi phục, key của chính tab chỉ bị xoá, không nạp lại (dữ liệu vẫn còn trong RAM).
 *   - Gom danh sách key trước rồi mới xoá, không xoá trong lúc duyệt theo chỉ số.
 */

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QueueEntry<T> {
  readonly id: number;
  readonly item: T;
}

export interface PersistedQueueOptions<T> {
  name: string;
  storage: StorageLike | null;
  /** Định danh tab, mặc định ngẫu nhiên. Key lưu là `${name}^$${instanceId}`. */
  instanceId?: string;
  /** Dữ liệu ghi cách đây quá lâu thì bỏ. Mặc định 24 giờ. */
  maxAgeMs?: number;
  now?: () => number;
  /** Chạy cb trong khoá giữa các tab (ví dụ StorageMutex). Mặc định chạy luôn. */
  withLock?: (cb: () => void) => void;
  serialize?: (item: T) => unknown;
  deserialize?: (raw: unknown) => T;
}

export const SEP = '^$';

interface Saved {
  savedAt: number;
  items: unknown[];
}

export class PersistedQueue<T> {
  readonly name: string;
  readonly storageKey: string;
  private readonly opts: PersistedQueueOptions<T>;
  private pending: QueueEntry<T>[] = [];
  private inflight = new Set<QueueEntry<T>>();
  private nextId = 1;
  private active = true;
  private handler: ((q: PersistedQueue<T>) => void) | null = null;
  readonly stats = { restored: 0, droppedOld: 0, writes: 0 };

  constructor(opts: PersistedQueueOptions<T>) {
    this.opts = opts;
    this.name = opts.name;
    this.storageKey = `${opts.name}${SEP}${opts.instanceId ?? Math.random().toString(36).slice(2)}`;
  }

  private now() {
    return (this.opts.now ?? Date.now)();
  }

  setHandler(fn: (q: PersistedQueue<T>) => void) {
    this.handler = fn;
    this.drain();
    return this;
  }

  /** Gọi handler nếu đang hiện và còn việc. Handler tự dequeue tới khi null. */
  drain() {
    if (this.active && this.pending.length > 0 && this.handler) this.handler(this);
  }

  enqueue(item: T) {
    this.pending.push({ id: this.nextId++, item });
    if (this.active) this.drain();
    else this.persist();
  }

  /** null khi tab đang ẩn: không phát việc lúc trang có thể bị đóng bất cứ lúc nào. */
  dequeue(): QueueEntry<T> | null {
    if (!this.active) return null;
    const e = this.pending.shift();
    if (!e) return null;
    this.inflight.add(e);
    return e;
  }

  complete(e: QueueEntry<T>) {
    if (!this.inflight.delete(e)) return; // gọi hai lần, hoặc không phải của mình
    if (!this.active) this.persist();
  }

  /** Đưa về đầu hàng. Không gọi lại handler ngay, để người gọi tự quyết lúc thử lại (backoff). */
  fail(e: QueueEntry<T>) {
    if (!this.inflight.delete(e)) return;
    this.pending.unshift(e);
    if (!this.active) this.persist();
  }

  /** Số việc chưa xong: đang chờ + đang gửi. */
  size() {
    return this.pending.length + this.inflight.size;
  }

  snapshot(): { pending: T[]; inflight: T[] } {
    return { pending: this.pending.map((e) => e.item), inflight: [...this.inflight].map((e) => e.item) };
  }

  isActive() {
    return this.active;
  }

  /** Nối vào visibilitychange / pagehide. */
  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    if (active) {
      this.restore();
      this.drain();
    } else {
      this.persist();
    }
  }

  /** Ghi phần chưa xong (kể cả đang gửi, vì chưa biết kết quả) xuống key của tab này. */
  persist() {
    const st = this.opts.storage;
    if (!st) return;
    const ser = this.opts.serialize ?? ((x: T) => x);
    const all = [...this.inflight, ...this.pending].map((e) => ser(e.item));
    try {
      if (all.length === 0) st.removeItem(this.storageKey);
      else {
        const data: Saved = { savedAt: this.now(), items: all };
        st.setItem(this.storageKey, JSON.stringify(data));
        this.stats.writes++;
      }
    } catch {
      // đầy quota hoặc bị chặn: bỏ qua, dữ liệu vẫn còn trong RAM
    }
  }

  /** Gom key của mọi tab (kể cả tab đã chết) và nạp vào hàng đợi. */
  restore() {
    const st = this.opts.storage;
    if (!st) return;
    const run = this.opts.withLock ?? ((cb: () => void) => cb());
    run(() => {
      const prefix = this.name + SEP;
      const keys: string[] = [];
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);
      }
      const cutoff = this.now() - (this.opts.maxAgeMs ?? 24 * 60 * 60 * 1000);
      const de = this.opts.deserialize ?? ((x: unknown) => x as T);
      for (const k of keys) {
        const raw = st.getItem(k);
        st.removeItem(k);
        if (k === this.storageKey || raw == null) continue; // của mình thì RAM vẫn còn
        try {
          const data = JSON.parse(raw) as Saved;
          if (!(data.savedAt >= cutoff)) {
            this.stats.droppedOld += data.items?.length ?? 0;
            continue;
          }
          for (const it of data.items) {
            this.pending.push({ id: this.nextId++, item: de(it) });
            this.stats.restored++;
          }
        } catch {
          // dữ liệu hỏng: đã xoá key, bỏ qua
        }
      }
    });
  }
}

/** Storage trong bộ nhớ có key(i), dùng cho test và demo nhiều "tab" trong một trang. */
export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  entries() {
    return [...this.map.entries()];
  }
}

interface LNode<T> {
  item: T;
  next: LNode<T> | null;
  prev: LNode<T> | null;
}

/**
 * Mô phỏng phần danh sách liên kết của bản gốc (viết lại, giữ nguyên cách nối con trỏ),
 * chỉ để demo lỗi: markItemAsFailed đặt `a.next = head.next` thay vì `head`,
 * không dọn con trỏ cũ của `a`, không cập nhật đuôi.
 */
export class LegacyLinkedQueue<T> {
  private tail: LNode<T> | null = null;
  private head: LNode<T> | null = null;
  count = 0;

  enqueue(item: T) {
    const node: LNode<T> = { item, next: null, prev: null };
    if (this.tail) {
      this.tail.next = node;
      node.prev = this.tail;
    }
    this.tail = node;
    if (!this.head) this.head = node;
    this.count++;
  }
  dequeue(): LNode<T> | null {
    const a = this.head;
    if (!a) return null;
    this.head = a.next;
    return a;
  }
  private unlink(a: LNode<T>) {
    if (a.next) a.next.prev = a.prev;
    if (a.prev) a.prev.next = a.next;
  }
  complete(a: LNode<T>) {
    this.unlink(a);
    if (this.tail === a) this.tail = a.prev;
    this.count--;
  }
  fail(a: LNode<T>) {
    this.unlink(a);
    const b = this.head;
    if (b) {
      const c = b.next;
      if (c) c.prev = a;
      b.prev = a;
      a.next = c; // đúng ra phải là b
    }
    a.prev = null;
    this.head = a;
  }
  /** Thứ bản gốc sẽ ghi xuống storage: đi từ đuôi ngược về. */
  enumerate(): T[] {
    const out: T[] = [];
    for (let n = this.tail; n; n = n.prev) out.push(n.item);
    return out.reverse();
  }
}
