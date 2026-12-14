/**
 * Viết lại ý tưởng của `TimeSliceImpl` (facebook.com): gắn ngữ cảnh cho callback bất đồng bộ.
 * - `guard(fn, name)` bọc callback lúc ĐĂNG KÝ, nhớ ngữ cảnh đang chạy lúc đó (cha);
 * - lúc callback CHẠY: đẩy một ngữ cảnh mới lên ngăn xếp, ghi id gốc (ngữ cảnh gốc đã sinh ra chuỗi này),
 *   số lần chạy (một guard có thể chạy nhiều lần, như setInterval), rồi bật ra khi xong;
 * - ngữ cảnh gốc (không nằm trong ngữ cảnh nào khác) được ghi vào một buffer vòng có giới hạn;
 * - observer đăng ký theo thứ tự, nhận báo trước và sau mỗi ngữ cảnh (như async_hooks của Node).
 */

export interface SliceContext {
  id: number;
  name: string;
  isRoot: boolean;
  executionNumber: number;
  /** Id của ngữ cảnh gốc đã (trực tiếp hoặc gián tiếp) đăng ký callback này. */
  rootId?: number;
  /** Chuỗi chỉ gồm các bước "tiếp nối" kể từ gốc (ví dụ then của promise), không có bước "thực thi" mới nào xen vào. */
  isEdgeContinuation?: boolean;
  begin: number;
}

export interface SliceRecord {
  id: number;
  name: string;
  begin: number;
  end: number;
  rootId?: number;
  isEdgeContinuation?: boolean;
}

export interface SliceObserver {
  /** Thứ tự gọi: số nhỏ trước. */
  order: number;
  created?(parent: SliceContext | null, name: string): unknown;
  before?(ctx: SliceContext, createdToken: unknown): unknown;
  after?(ctx: SliceContext, createdToken: unknown, beforeToken: unknown): void;
}

export interface GuardOptions {
  continuation?: boolean;
}

export interface TimeSlice {
  guard<A extends unknown[], R>(fn: (...args: A) => R, name: string, opts?: GuardOptions): (...args: A) => R | undefined;
  getContext(): SliceContext | null;
  nameStack(): string[];
  addObserver(o: SliceObserver): () => void;
  records(): SliceRecord[];
  /** Hàm tiếp nối: gọi `cont(fn)` sau này thì fn chạy trong ngữ cảnh con của nơi tạo `cont`. */
  continuation(name: string): <R>(fn: () => R) => R | undefined;
}

const GUARDED = Symbol('guarded');

export function createTimeSlice(opts: { now?: () => number; bufferSize?: number; onError?: (err: unknown, name: string) => void } = {}): TimeSlice {
  const now = opts.now ?? (() => performance.now());
  const capacity = opts.bufferSize ?? 5000;
  const buffer: SliceRecord[] = [];
  const stack: SliceContext[] = [];
  const observers: SliceObserver[] = [];
  let nextId = 1;

  const current = () => (stack.length ? stack[stack.length - 1] : null);

  function guard<A extends unknown[], R>(fn: (...args: A) => R, name: string, g: GuardOptions = {}): (...args: A) => R | undefined {
    if ((fn as unknown as Record<symbol, boolean>)[GUARDED]) return fn;
    const parent = current();
    const createdTokens = observers.map((o) => o.created?.(parent, name));
    const obs = observers.slice();
    let executions = 0;

    const wrapped = function (this: unknown, ...args: A): R | undefined {
      const ctx: SliceContext = { id: nextId++, name, isRoot: stack.length === 0, executionNumber: executions++, begin: now() };
      if (parent) {
        ctx.rootId = parent.isRoot ? parent.id : parent.rootId;
        ctx.isEdgeContinuation = parent.isRoot ? !!g.continuation : !!(g.continuation && parent.isEdgeContinuation);
      }
      const beforeTokens = obs.map((o, i) => o.before?.(ctx, createdTokens[i]));
      stack.push(ctx);
      try {
        if (!ctx.isRoot) return fn.apply(this, args);
        try {
          return fn.apply(this, args);
        } catch (err) {
          // Ở ngữ cảnh gốc, lỗi được báo rồi nuốt, như ErrorGuard của bản gốc. Không có onError thì ném tiếp.
          if (!opts.onError) throw err;
          opts.onError(err, name);
          return undefined;
        }
      } finally {
        const top = stack.pop();
        if (top !== ctx) stack.length = 0; // ngăn xếp lệch: bỏ hết thay vì ghi sai
        obs.forEach((o, i) => o.after?.(ctx, createdTokens[i], beforeTokens[i]));
        if (ctx.isRoot) {
          const rec: SliceRecord = { id: ctx.id, name, begin: ctx.begin, end: now() };
          if (parent) Object.assign(rec, { rootId: ctx.rootId, isEdgeContinuation: ctx.isEdgeContinuation });
          buffer.push(rec);
        }
        if (buffer.length > capacity) buffer.splice(0, buffer.length - capacity);
      }
    };
    (wrapped as unknown as Record<symbol, boolean>)[GUARDED] = true;
    return wrapped;
  }

  return {
    guard,
    getContext: current,
    nameStack: () => stack.map((c) => c.name),
    addObserver(o) {
      const i = observers.findIndex((x) => x.order > o.order);
      if (i === -1) observers.push(o);
      else observers.splice(i, 0, o);
      return () => {
        const j = observers.indexOf(o);
        if (j !== -1) observers.splice(j, 1);
      };
    },
    records: () => buffer.slice(),
    continuation(name) {
      const run = guard(<R>(f: () => R) => f(), name, { continuation: true });
      return run as <R>(fn: () => R) => R | undefined;
    },
  };
}
