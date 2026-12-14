/**
 * Viết lại ý tưởng của `CallbackDependencyManager` + `Arbiter` (facebook.com, bus sự kiện đời cũ):
 * "chạy hàm này khi CẢ các sự kiện A, B, C đều đã xảy ra", kể cả khi có cái đã xảy ra từ trước.
 * - Mỗi callback giữ một bộ đếm số điều kiện chưa thỏa; mỗi điều kiện giữ danh sách callback chờ nó;
 * - điều kiện "bền" (persistent): thỏa một lần là thỏa mãi, callback đăng ký sau chạy ngay;
 * - điều kiện "thoáng qua": chỉ trừ bộ đếm của callback ĐÃ đăng ký lúc đó, callback đến sau vẫn phải chờ lần sau;
 *   trong lúc phát, điều kiện tạm coi là đã thỏa, nên callback đăng ký ngay bên trong không bị lỡ;
 * - callback lỗi được bọc lại, không chặn các callback khác;
 * - bus: inform(type, data, behavior) với 'event' (không giữ), 'state' (giữ bản mới nhất),
 *   'persistent' (giữ tất cả); subscribe 'all' nhận cả những gì đang được giữ, 'new' chỉ nhận từ giờ;
 *   listener trả false thì các listener sau bỏ qua lần phát đó và sự kiện không được giữ nữa.
 * Khác bản gốc: có hủy callback (bản gốc không có), và dữ liệu null vẫn tính là đã xảy ra
 * (bản gốc bỏ qua: inform(type, null) không thỏa điều kiện nào), tùy chọn qua `nullSatisfies`.
 */

type Fn = () => void;

interface Pending {
  fn: Fn;
  remaining: number;
  waitingOn: Set<string>;
}

export class DependencyManager {
  private waiting = new Map<string, Set<number>>();
  private callbacks = new Map<number, Pending>();
  private satisfied = new Set<string>();
  private nextId = 1;

  private onError: (err: unknown) => void;

  constructor(onError: (err: unknown) => void = (e) => console.error(e)) {
    this.onError = onError;
  }

  private run(fn: Fn) {
    try {
      fn();
    } catch (err) {
      this.onError(err);
    }
  }

  private attach(id: number, deps: Iterable<string>, into: Pending): number {
    let added = 0;
    for (const dep of new Set(deps)) {
      if (this.satisfied.has(dep) || into.waitingOn.has(dep)) continue;
      into.waitingOn.add(dep);
      let set = this.waiting.get(dep);
      if (!set) this.waiting.set(dep, (set = new Set()));
      set.add(id);
      added++;
    }
    return added;
  }

  /** Chạy ngay (trả null) nếu mọi điều kiện đã thỏa, ngược lại trả id để thêm điều kiện hoặc hủy. */
  register(fn: Fn, deps: string[]): number | null {
    const id = this.nextId++;
    const p: Pending = { fn, remaining: 0, waitingOn: new Set() };
    p.remaining = this.attach(id, deps, p);
    if (p.remaining === 0) {
      this.run(fn);
      return null;
    }
    this.callbacks.set(id, p);
    return id;
  }

  addDependencies(id: number, deps: string[]): boolean {
    const p = this.callbacks.get(id);
    if (!p) return false;
    p.remaining += this.attach(id, deps, p);
    return true;
  }

  cancel(id: number): boolean {
    const p = this.callbacks.get(id);
    if (!p) return false;
    for (const dep of p.waitingOn) this.waiting.get(dep)?.delete(id);
    this.callbacks.delete(id);
    return true;
  }

  private release(dep: string) {
    const ids = this.waiting.get(dep);
    if (!ids) return;
    this.waiting.delete(dep);
    for (const id of ids) {
      const p = this.callbacks.get(id);
      if (!p) continue;
      p.waitingOn.delete(dep);
      if (--p.remaining <= 0) {
        this.callbacks.delete(id);
        this.run(p.fn);
      }
    }
  }

  satisfyPersistent(dep: string) {
    this.satisfied.add(dep);
    this.release(dep);
  }

  satisfyTransient(dep: string) {
    const already = this.satisfied.has(dep);
    this.satisfied.add(dep); // tạm coi là thỏa trong lúc phát
    try {
      this.release(dep);
    } finally {
      if (!already) this.satisfied.delete(dep);
    }
  }

  isSatisfied(dep: string) {
    return this.satisfied.has(dep);
  }

  get pendingCount() {
    return this.callbacks.size;
  }
}

export type Behavior = 'event' | 'state' | 'persistent';
export type Listener<T = unknown> = (type: string, data: T) => unknown;

interface Sub {
  type: string;
  fn: Listener;
  active: boolean;
}

export interface BusOptions {
  onError?: (err: unknown) => void;
  nullSatisfies?: boolean;
}

export class EventBus {
  readonly deps: DependencyManager;
  private subs: Sub[] = [];
  private held = new Map<string, unknown[]>();
  private behavior = new Map<string, Behavior>();
  private onError: (err: unknown) => void;
  private nullSatisfies: boolean;

  constructor(opts: BusOptions = {}) {
    this.onError = opts.onError ?? ((e) => console.error(e));
    this.nullSatisfies = opts.nullSatisfies ?? true;
    this.deps = new DependencyManager(this.onError);
  }

  private call(fn: Listener, type: string, data: unknown): unknown {
    try {
      return fn(type, data);
    } catch (err) {
      this.onError(err);
      return undefined;
    }
  }

  /** 'all': nhận ngay các sự kiện đang được giữ của loại này, rồi các sự kiện mới. */
  subscribe(type: string, fn: Listener, mode: 'all' | 'new' = 'all'): () => void {
    const sub: Sub = { type, fn, active: true };
    this.subs.push(sub);
    if (mode === 'all') for (const data of [...(this.held.get(type) ?? [])]) this.call(fn, type, data);
    return () => {
      sub.active = false;
      this.subs = this.subs.filter((s) => s !== sub);
    };
  }

  /** Phát; trả về giá trị listener cuối cùng đã chạy trả lại. */
  inform(type: string, data: unknown = undefined, behavior: Behavior = 'event'): unknown {
    this.behavior.set(type, behavior);
    // giữ theo kiểu: event không giữ, state chỉ giữ bản mới nhất, persistent giữ hết
    const list = behavior === 'persistent' ? (this.held.get(type) ?? []) : [];
    if (behavior !== 'event') list.push(data);
    this.held.set(type, list);
    let last: unknown;
    for (const s of this.subs.filter((x) => x.type === type)) {
      if (!s.active) continue;
      last = this.call(s.fn, type, data);
      if (last === false) {
        // chặn các listener sau và thôi giữ sự kiện này
        const idx = list.lastIndexOf(data);
        if (idx >= 0) list.splice(idx, 1);
        break;
      }
    }
    if (data === null && !this.nullSatisfies) return last;
    if (behavior === 'event') this.deps.satisfyTransient(type);
    else this.deps.satisfyPersistent(type);
    return last;
  }

  /** Chỉ hợp lệ cho loại 'state' (hoặc loại chưa phát lần nào). */
  query<T = unknown>(type: string): T | null {
    const b = this.behavior.get(type);
    if (b && b !== 'state') throw new Error(`query chỉ dùng cho 'state', '${type}' là '${b}'`);
    const list = this.held.get(type);
    return (list?.[list.length - 1] as T) ?? null;
  }

  /** Chờ nhiều sự kiện; callback chạy ngay nếu tất cả đã xảy ra (với điều kiện bền). */
  when(types: string[], fn: Fn): number | null {
    return this.deps.register(fn, types);
  }

  heldCount(type: string) {
    return this.held.get(type)?.length ?? 0;
  }
}
