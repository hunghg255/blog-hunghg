/**
 * Bộ nhớ snapshot cho một debugger kiểu "time travel": giữ N trạng thái gần nhất và báo cho người nghe
 * mỗi khi có snapshot mới (ý tưởng từ LaminarDebugger của Facebook; phần tạm dừng và phát lại action
 * của cùng tầng dữ liệu này nằm ở bài #183).
 *
 * Bản gốc:
 *  - tạo sẵn `new Array(100)` toàn ô trống, mỗi snapshot mới thì `push` rồi `shift`, nên lúc đầu
 *    mảng trả ra cho người xem còn đầy ô trống, và mỗi lần thêm là dịch cả mảng;
 *  - đổi sức chứa bằng `queue.length += mới - cũ`: thu nhỏ thì JS cắt ở CUỐI mảng, tức là vứt các
 *    snapshot MỚI nhất và giữ cái cũ; phóng to thì thêm ô trống vào cuối, nên phần tử cuối không còn
 *    là snapshot mới nhất cho tới lần thêm sau;
 *  - phát sự kiện TRƯỚC khi đưa snapshot vào mảng: người nghe đọc mảng lúc đó chưa thấy nó.
 * Khác bản gốc: vòng đệm có đầu và số lượng, đổi sức chứa giữ lại N cái mới nhất, phát sau khi lưu.
 */

export interface Snapshot<S> {
  seq: number;
  action: string;
  state: S;
}

type Listener<T> = (item: T, view: ReadonlyArray<T | undefined>) => void;

/** Phỏng theo bản gốc. */
export class LegacySnapshotQueue<T> {
  private queue: Array<T | undefined>;
  private capacity: number;
  private listeners: Array<Listener<T>> = [];
  lastState: T | null = null;

  constructor(capacity = 100) {
    this.capacity = capacity;
    this.queue = new Array(capacity);
  }

  add(item: T) {
    this.lastState = item;
    this.listeners.forEach((l) => l(item, this.queue)); // phát trước
    this.queue.push(item);
    this.queue.shift();
  }

  setCapacity(n: number) {
    if (n > 0) {
      this.queue.length += n - this.capacity;
      this.capacity = n;
    }
  }

  onAdd(listener: Listener<T>) {
    this.listeners.push(listener);
  }

  /** Mảng như bản gốc trả ra, kể cả ô trống. */
  view(): ReadonlyArray<T | undefined> {
    return this.queue;
  }
}

/** Vòng đệm: thêm O(1), không có ô trống lộ ra ngoài. */
export class SnapshotRing<T> {
  private buf: Array<T | undefined>;
  private start = 0; // vị trí phần tử cũ nhất
  private count = 0;
  private listeners: Array<Listener<T>> = [];

  constructor(capacity = 100) {
    if (!Number.isInteger(capacity) || capacity <= 0) throw new Error('capacity phải là số nguyên dương');
    this.buf = new Array(capacity);
  }

  get capacity() {
    return this.buf.length;
  }

  get size() {
    return this.count;
  }

  add(item: T) {
    const cap = this.buf.length;
    if (this.count < cap) {
      this.buf[(this.start + this.count) % cap] = item;
      this.count++;
    } else {
      this.buf[this.start] = item; // đè cái cũ nhất
      this.start = (this.start + 1) % cap;
    }
    const view = this.toArray();
    this.listeners.forEach((l) => l(item, view)); // phát sau khi đã lưu
  }

  /** Cũ nhất trước, mới nhất sau. */
  toArray(): T[] {
    const cap = this.buf.length;
    const out: T[] = [];
    for (let i = 0; i < this.count; i++) out.push(this.buf[(this.start + i) % cap] as T);
    return out;
  }

  latest(): T | undefined {
    return this.count === 0 ? undefined : this.buf[(this.start + this.count - 1) % this.buf.length];
  }

  /** Đổi sức chứa, luôn giữ lại các snapshot MỚI nhất. */
  resize(n: number) {
    if (!Number.isInteger(n) || n <= 0) return;
    const keep = this.toArray().slice(-n);
    this.buf = new Array(n);
    keep.forEach((item, i) => (this.buf[i] = item));
    this.start = 0;
    this.count = keep.length;
  }

  onAdd(listener: Listener<T>) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}
