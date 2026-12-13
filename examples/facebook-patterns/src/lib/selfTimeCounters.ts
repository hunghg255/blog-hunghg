/**
 * Đếm "thời gian tự thân" theo nhãn: bộ đếm lồng nhau, mỗi lúc chỉ bộ đếm trong cùng chạy.
 *
 * - `start(nhãn)` đẩy một bộ đếm lên ngăn xếp và tạm dừng bộ đếm bên dưới (cộng phần đã chạy vào nó).
 *   `stop(token)` cộng phần còn lại, ghi vào tổng của nhãn, rồi cho bộ đếm bên dưới chạy tiếp.
 *   Kết quả: tổng của mỗi nhãn là thời gian *chỉ của nó*, không tính phần của bộ đếm con.
 * - Dừng một bộ đếm khi bên trong còn bộ đếm con chưa dừng: các con bị đóng theo, và toàn bộ
 *   thời gian của chúng (kể cả đoạn đang chạy của con trong cùng) tính cho bộ đếm cha. Tổng của
 *   nhãn con không nhận gì, và dừng token con sau đó trả 0 mà không báo lỗi.
 * - Thêm: cách gán nhãn "quy trách nhiệm" (attribution) cho các đoạn chạy bất đồng bộ con.
 *   Nhãn kiểu ALL đi theo mọi đoạn con; nhãn kiểu ONLY_ON_CONTINUATIONS_AND_FIRST_EXEC chỉ đi theo
 *   đoạn nối tiếp (continuation) và chỉ ở lần chạy đầu của một callback.
 *
 * Ý tưởng từ ProfilingCounters của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

interface Entry {
  value: number;
  counter: string;
  id: number;
  lastStartTime: number;
}

export interface CounterOptions {
  now?: () => number;
  onError?: (e: Error) => void;
}

let nextId = 1;

export class SelfTimeCounters {
  private stack: Entry[] | null = null;
  private index: Record<number, number> | null = null;
  private sums: Record<string, number> | null = null;
  private now: () => number;
  private onError: (e: Error) => void;

  constructor(o: CounterOptions = {}) {
    this.now = o.now ?? (() => performance.now());
    this.onError = o.onError ?? (() => {});
  }

  start(counter: string): number {
    const id = nextId++;
    const entry: Entry = { value: 0, counter, id, lastStartTime: 0 };
    const stack = this.stack ?? [];
    this.index = this.index ?? {};
    this.index[id] = stack.length;
    stack.push(entry);
    const t = this.now();
    entry.lastStartTime = t;
    if (stack.length > 1) {
      const below = stack[stack.length - 2];
      below.value += t - below.lastStartTime; // tạm dừng bộ đếm bên dưới
    }
    this.stack = stack;
    return id;
  }

  stop(token: number): number {
    const t = this.now();
    const index = this.index;
    const stack = this.stack;
    if (index == null || stack == null) {
      this.onError(new Error('token không thuộc bộ đếm này'));
      return 0;
    }
    const pos = index[token];
    delete index[token];
    if (pos == null || stack[pos] == null) return 0;
    let innermostStart: number | null = null;
    let folded = 0;
    while (stack.length - 1 > pos) {
      const child = stack.pop()!;
      folded += child.value;
      delete index[child.id];
      if (innermostStart == null && child.lastStartTime != null) innermostStart = child.lastStartTime;
    }
    const entry = stack.pop()!;
    const from = innermostStart ?? entry.lastStartTime;
    entry.value += t - from;
    entry.value += folded;
    const sums = this.sums ?? {};
    sums[entry.counter] = (sums[entry.counter] ?? 0) + entry.value;
    if (stack.length > 0) stack[stack.length - 1].lastStartTime = t; // bộ đếm bên dưới chạy tiếp
    this.sums = sums;
    return entry.value;
  }

  totals(): Record<string, number> {
    return { ...(this.sums ?? {}) };
  }

  openCount(): number {
    return this.stack?.length ?? 0;
  }

  open(): string[] {
    return (this.stack ?? []).map((e) => e.counter);
  }
}

/** Bọc một hàm đồng bộ trong start/stop, dừng cả khi hàm ném lỗi. */
export function timed<T>(c: SelfTimeCounters, counter: string, fn: () => T): T {
  const token = c.start(counter);
  try {
    return fn();
  } finally {
    c.stop(token);
  }
}

// ---------- gán nhãn cho đoạn chạy con ----------

export type Propagation = 'ALL' | 'ONLY_ON_CONTINUATIONS_AND_FIRST_EXEC';
export type Attributions = Record<string, Propagation>;

/** Nhãn mà một đoạn chạy con nhận từ đoạn cha khi được tạo ra. */
export function attributionsForChild(parent: Attributions | null, continuation: boolean): Attributions | null {
  if (!parent) return null;
  const out: Attributions = {};
  for (const [k, p] of Object.entries(parent)) if (p === 'ALL' || continuation) out[k] = p;
  return out;
}

/** Khi callback chạy: lần chạy thứ hai trở đi bỏ nhãn chỉ-lần-đầu. */
export function attributionsOnRun(propagated: Attributions | null, executionNumber: number): Attributions | null {
  if (!propagated || executionNumber === 0) return propagated;
  const out: Attributions = {};
  for (const [k, p] of Object.entries(propagated)) if (p !== 'ONLY_ON_CONTINUATIONS_AND_FIRST_EXEC') out[k] = p;
  return out;
}

/** Ngữ cảnh lồng nhau giữ tối đa `cap` ngữ cảnh con đã xong (bản gốc: 100), phần sau bị bỏ. */
export function pushNested<T>(list: T[] | null, item: T, cap = 100): T[] {
  const l = list ?? [];
  if (l.length < cap) l.push(item);
  return l;
}
