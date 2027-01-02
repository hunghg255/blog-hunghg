/**
 * Hàng nghìn hẹn giờ, một setTimeout. Heap mỗi nút K con, kèm bảng "khoá → vị trí" để dời hoặc huỷ
 * một hẹn giờ mà không phải tìm. Theo ý tưởng KHeap và MultiTimeout của TDLib. Viết lại từ đầu.
 */
export class TimerHeap {
  private times: number[] = [];
  private keys: number[] = [];
  private positions = new Map<number, number>();
  private arity: number;

  constructor(arity = 4) {
    this.arity = arity;
  }

  get size() {
    return this.keys.length;
  }
  /** mốc sớm nhất, Infinity khi rỗng */
  get next() {
    return this.times.length ? this.times[0] : Infinity;
  }

  /** Đặt mới, hoặc dời hẹn giờ đang có. */
  set(key: number, at: number) {
    const found = this.positions.get(key);
    const position = found ?? this.keys.length;
    const old = found === undefined ? Infinity : this.times[position];
    if (at < old) this.up(position, key, at);
    else this.down(position, key, at);
  }

  cancel(key: number) {
    const position = this.positions.get(key);
    if (position === undefined) return false;
    this.removeAt(position);
    return true;
  }

  /** Lấy ra mọi khoá đã tới giờ, theo thứ tự giờ. */
  takeExpired(now: number) {
    const expired: number[] = [];
    while (this.size && this.next <= now) {
      expired.push(this.keys[0]);
      this.removeAt(0);
    }
    return expired;
  }

  private removeAt(position: number) {
    this.positions.delete(this.keys[position]);
    const key = this.keys.pop()!;
    const at = this.times.pop()!;
    if (position === this.keys.length) return;
    // phần tử cuối lấp vào chỗ trống, rồi đi lên hoặc đi xuống
    const parent = Math.floor((position - 1) / this.arity);
    if (position > 0 && at < this.times[parent]) this.up(position, key, at);
    else this.down(position, key, at);
  }

  private place(position: number, key: number, at: number) {
    this.keys[position] = key;
    this.times[position] = at;
    this.positions.set(key, position);
  }

  private up(position: number, key: number, at: number) {
    while (position > 0) {
      const parent = Math.floor((position - 1) / this.arity);
      if (this.times[parent] <= at) break;
      this.place(position, this.keys[parent], this.times[parent]);
      position = parent;
    }
    this.place(position, key, at);
  }

  private down(position: number, key: number, at: number) {
    for (;;) {
      const first = position * this.arity + 1;
      const end = Math.min(first + this.arity, this.keys.length);
      let best = -1;
      let bestTime = at;
      for (let child = first; child < end; child++) {
        if (this.times[child] < bestTime) {
          bestTime = this.times[child];
          best = child;
        }
      }
      if (best < 0) break;
      this.place(position, this.keys[best], bestTime);
      position = best;
    }
    this.place(position, key, at);
  }
}

const MAX_DELAY = 2 ** 31 - 1; // setTimeout giữ số ms trong 32 bit có dấu: lớn hơn là chạy ngay lập tức

/** Bọc heap bằng đúng một setTimeout, chỉ đặt lại khi mốc sớm nhất đổi. */
export class TimerQueue {
  private heap = new TimerHeap();
  private armedFor = Infinity;
  private handle: ReturnType<typeof setTimeout> | undefined;
  private fire: (key: number) => void;
  /** số lần gọi setTimeout thật */
  armed = 0;

  constructor(fire: (key: number) => void) {
    this.fire = fire;
  }

  get size() {
    return this.heap.size;
  }
  set(key: number, delay: number) {
    this.heap.set(key, performance.now() + delay);
    this.arm();
  }
  cancel(key: number) {
    if (this.heap.cancel(key)) this.arm();
  }
  clear() {
    clearTimeout(this.handle);
    this.heap = new TimerHeap();
    this.armedFor = Infinity;
  }

  private arm() {
    const next = this.heap.next;
    if (next === this.armedFor) return;
    clearTimeout(this.handle);
    this.armedFor = next;
    if (next === Infinity) return;
    this.armed++;
    this.handle = setTimeout(() => {
      this.armedFor = Infinity;
      // callback có thể đặt hẹn giờ mới, nên lấy hết danh sách ra trước rồi mới gọi
      for (const key of this.heap.takeExpired(performance.now())) this.fire(key);
      this.arm();
    }, Math.min(MAX_DELAY, Math.max(0, next - performance.now())));
  }
}
