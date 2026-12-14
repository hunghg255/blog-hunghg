/**
 * Lịch sử gỡ lỗi "tua lại được": ghi từng sự kiện của một đối tượng có trạng thái (trình phát video,
 * form, kết nối...), rồi lùi hoặc tiến từng bước để xem trạng thái lúc đó, không cần chụp toàn bộ
 * trạng thái ở mỗi bước.
 *
 * - Mỗi thuộc tính có một "track" riêng biết cách ghi và cách dựng lại:
 *   - `identity`: lưu giá trị ở mọi bước. Đơn giản, tốn bộ nhớ nhất, hợp với giá trị nhỏ đổi liên tục.
 *   - `sparse`: chỉ lưu khi giá trị khác lần trước. Lùi thì tìm lần đổi gần nhất ở trước bước đích.
 *   - `keyed`: mỗi sự kiện đổi trạng thái của một khoá (ví dụ một đoạn video: đang tải, đã tải).
 *     Lùi thì tìm lần trước đó cùng khoá; không có thì về giá trị mặc định.
 *   - `appendLog`: danh sách chỉ thêm vào cuối. Chỉ lưu phần đuôi mới so với lần trước; lùi thì cắt
 *     phần đuôi đó đi, tiến thì nối lại.
 * - `freeze()` chụp trạng thái hiện tại một lần làm điểm xuất phát; `prev()`, `next()` đi từng bước,
 *   `goto(pos)` đi tới khi thuộc tính vị trí khớp `pos`.
 * - Con trỏ `offset` là chỉ số bước đang xem: trạng thái sau khi áp các bước 0..offset. `freeze()` đặt
 *   nó ở bước cuối. Bản gốc đặt con trỏ ở `length` (một bước "ảo" sau bước cuối), nên lần lùi đầu tiên
 *   không đổi gì, và tiến lại tới `length` thì các track identity đọc ô trống, trả về giá trị mặc định.
 *   Bản này dừng `next()` ở bước cuối.
 * - Bản gốc của track sparse không về giá trị đầu khi lùi tới trước lần đổi đầu tiên, mà giữ giá
 *   trị đang hiện. `sparse(init, { legacy: true })` giữ hành vi đó để so sánh.
 *
 * Ý tưởng từ VideoDebugHistory và các lớp VDO*History của Facebook. Đây là bản viết lại.
 */

export type State = Record<string, unknown>;

export interface Track {
  /** Ghi giá trị của bước `i` (gọi ở mọi bước mà giá trị có mặt). */
  record(i: number, value: unknown): void;
  /** Hoàn tác bước `from` để về bước `to = from - 1`. */
  prev(state: State, key: string, from: number, to: number): void;
  /** Áp lại bước `i`. */
  next(state: State, key: string, i: number): void;
  /** Số giá trị đang lưu, để so bộ nhớ với chụp toàn bộ. */
  stored(): number;
}

export function identity(init: unknown): Track {
  const h: unknown[] = [];
  const safe = (v: unknown) => (v === undefined ? init : v);
  return {
    record: (i, v) => void (h[i] = safe(v)),
    prev: (s, k, _from, to) => void (s[k] = safe(h[to])),
    next: (s, k, i) => void (s[k] = safe(h[i])),
    stored: () => h.filter((v) => v !== undefined).length,
  };
}

export function sparse(init: unknown, opts: { legacy?: boolean } = {}): Track {
  const steps: number[] = [];
  const values: unknown[] = [];
  let last: unknown = undefined;
  let any = false;
  return {
    record(i, v) {
      if (any && Object.is(v, last)) return;
      any = true;
      last = v;
      steps.push(i);
      values.push(v);
    },
    prev(s, k, _from, to) {
      let j = -1;
      for (let n = 0; n < steps.length && steps[n] <= to; n++) j = n;
      if (j >= 0) s[k] = values[j];
      else if (!opts.legacy) s[k] = init;
    },
    next(s, k, i) {
      const n = steps.indexOf(i);
      if (n >= 0) s[k] = values[n];
    },
    stored: () => values.length,
  };
}

/** Giá trị là cặp [khoá, trạng thái]; state[k] là object khoá → trạng thái. */
export function keyed(init: unknown): Track {
  const ids: (string | undefined)[] = [];
  const vals: unknown[] = [];
  const bag = (s: State, k: string) => ((s[k] ??= {}) as Record<string, unknown>);
  return {
    record(i, v) {
      const [id, val] = v as [string, unknown];
      ids[i] = id;
      vals[i] = val;
    },
    prev(s, k, from, to) {
      const id = ids[from];
      if (id === undefined) return;
      const j = to < 0 ? -1 : ids.lastIndexOf(id, to);
      bag(s, k)[id] = j === -1 ? init : vals[j];
    },
    next(s, k, i) {
      const id = ids[i];
      if (id !== undefined) bag(s, k)[id] = vals[i];
    },
    stored: () => ids.filter((x) => x !== undefined).length,
  };
}

/** Giá trị là danh sách các mảng chỉ thêm cuối (mỗi luồng một mảng). Chỉ lưu phần đuôi mới. */
export function appendLog(): Track {
  const diffs: unknown[][][] = [];
  let lens: number[] = [];
  return {
    record(i, v) {
      const lists = v as unknown[][];
      diffs[i] = lists.map((l, n) => l.slice(lens[n] ?? 0));
      lens = lists.map((l) => l.length);
    },
    prev(s, k, from) {
      const d = diffs[from];
      const cur = s[k] as unknown[][] | undefined;
      if (!d || !cur) return;
      d.forEach((tail, n) => {
        if (tail.length) cur[n].splice(cur[n].length - tail.length, tail.length);
      });
    },
    next(s, k, i) {
      const d = diffs[i];
      const cur = (s[k] ??= []) as unknown[][];
      d?.forEach((tail, n) => (cur[n] ??= []).push(...tail));
    },
    stored: () => diffs.reduce((a, d) => a + (d ? d.reduce((b, t) => b + t.length, 0) : 0), 0),
  };
}

const clone = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(clone) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;

export class DebugHistory {
  readonly events: string[] = [];
  readonly tracks: Record<string, Track>;
  private snapshot: () => State;
  private posKey: string;
  state: State = {};
  offset = -1;

  constructor(opts: { tracks: Record<string, Track>; snapshot: () => State; positionKey?: string }) {
    this.tracks = opts.tracks;
    this.snapshot = opts.snapshot;
    this.posKey = opts.positionKey ?? 'position';
  }

  /** Ghi một bước: tên sự kiện và trạng thái hiện tại (chỉ các khoá có track mới được ghi). */
  record(event: string, values: State) {
    const i = this.events.length;
    this.events.push(event);
    for (const k in this.tracks) if (values[k] !== undefined) this.tracks[k].record(i, values[k]);
  }

  /** Chụp trạng thái sống một lần (bản sao sâu) và đặt con trỏ ở cuối lịch sử. */
  freeze() {
    this.offset = this.events.length - 1;
    this.state = clone(this.snapshot()) as State;
    return this.offset;
  }

  get length() {
    return this.events.length;
  }

  get eventName() {
    return this.events[this.offset];
  }

  prev(): number {
    const from = Math.min(this.offset, this.events.length - 1);
    const to = from - 1;
    if (to < 0) return -Infinity;
    for (const k in this.tracks) this.tracks[k].prev(this.state, k, from, to);
    return (this.offset = to);
  }

  next(): number {
    const i = Math.min(this.offset, this.events.length - 1) + 1;
    if (i >= this.events.length) return Infinity;
    for (const k in this.tracks) this.tracks[k].next(this.state, k, i);
    return (this.offset = i);
  }

  /** Lùi hoặc tiến tới khi vị trí khớp `pos`, kẹp vị trí hiển thị trong [0, vị trí cuối]. */
  goto(pos: number, lastPos: number): number {
    let r = 0;
    const cur = () => Number(this.state[this.posKey] ?? 0);
    while (cur() > pos && Number.isFinite(r)) r = this.prev();
    while (cur() < pos && Number.isFinite(r)) r = this.next();
    this.state[this.posKey] = Math.max(0, Math.min(pos, lastPos));
    return pos > lastPos ? Infinity : r;
  }

  /** Số giá trị đã lưu so với chụp toàn bộ mọi khoá ở mọi bước. */
  cost() {
    const tracked = Object.values(this.tracks).reduce((a, t) => a + t.stored(), 0);
    return { tracked, naive: this.events.length * Object.keys(this.tracks).length };
  }
}
