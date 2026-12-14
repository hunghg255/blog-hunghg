/**
 * Component nghe nhiều store: gom mọi lần báo đổi trong một lượt về một lần tính lại, và giữ nguyên
 * tham chiếu khi kết quả không đổi. Bản viết lại ý tưởng của PureStoreBasedStateMixin và
 * FluxMapStore.getAll (Facebook). Viết lại từ đầu.
 */

export interface Store<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

export interface WritableStore<T> extends Store<T> {
  /** Đặt giá trị và báo cho mọi listener, kể cả khi giá trị như cũ (giống store Flux phát change). */
  set(value: T): void;
}

export function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const l of [...listeners]) l();
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

/** Hẹn chạy một hàm ở lượt sau; trả hàm huỷ. */
export type Schedule = (fn: () => void) => () => void;

export const microtaskSchedule: Schedule = (fn) => {
  let live = true;
  queueMicrotask(() => {
    if (live) fn();
  });
  return () => {
    live = false;
  };
};

/** Bộ hẹn giờ giả cho test và demo: `flush()` chạy mọi việc đang chờ. */
export function manualSchedule() {
  let queue: Array<{ fn: () => void; live: boolean }> = [];
  const schedule: Schedule = (fn) => {
    const job = { fn, live: true };
    queue.push(job);
    return () => {
      job.live = false;
    };
  };
  return {
    schedule,
    pending: () => queue.filter((j) => j.live).length,
    flush() {
      const jobs = queue;
      queue = [];
      for (const j of jobs) if (j.live) j.fn();
    },
  };
}

export interface ConnectStats {
  computes: number;
  emits: number;
}

/** Cách ngây thơ: mỗi lần một store báo đổi là tính lại và đẩy state mới ngay. */
export function connectEager<S>(stores: readonly Store<unknown>[], compute: () => S, onState: (s: S) => void): { stats: ConnectStats; dispose: () => void } {
  const stats: ConnectStats = { computes: 0, emits: 0 };
  const run = () => {
    stats.emits++;
    stats.computes++;
    onState(compute());
  };
  const offs = stores.map((s) => s.subscribe(run));
  return { stats, dispose: () => offs.forEach((off) => off()) };
}

/**
 * Mô phỏng PureStoreBasedStateMixin: một lần hẹn cho cả lượt, nhưng không huỷ lần hẹn khi gỡ
 * (dựa vào isMounted lúc chạy), và luôn đẩy state mới kể cả khi kết quả y như cũ.
 */
export function connectLegacy<S>(
  stores: readonly Store<unknown>[],
  compute: () => S,
  onState: (s: S) => void,
  schedule: Schedule,
): { stats: ConnectStats; dispose: () => void; isMounted: () => boolean } {
  const stats: ConnectStats = { computes: 0, emits: 0 };
  let mounted = true;
  let pending = false;
  const offs = stores.map((s) =>
    s.subscribe(() => {
      stats.emits++;
      if (pending) return;
      pending = true;
      schedule(() => {
        if (mounted) {
          stats.computes++;
          onState(compute());
        }
        pending = false;
      });
    }),
  );
  return {
    stats,
    isMounted: () => mounted,
    dispose: () => {
      offs.forEach((off) => off());
      mounted = false;
    },
  };
}

export type Equal<S> = (a: S, b: S) => boolean;

/** So nông: cùng tập khoá và từng giá trị `Object.is`. */
export function shallowEqual<S>(a: S, b: S): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export interface ConnectOptions<S> {
  schedule?: Schedule;
  /** Kết quả mới bằng kết quả cũ thì không gọi `onState`. Mặc định so nông. */
  equal?: Equal<S>;
}

/**
 * Bản mới: một lần tính lại cho mỗi lượt dù bao nhiêu store báo, huỷ lần hẹn khi gỡ, và chỉ đẩy
 * state khi kết quả thật sự khác. Trả về hàm gỡ.
 */
export function connectStores<S>(
  stores: readonly Store<unknown>[],
  compute: () => S,
  onState: (s: S) => void,
  options: ConnectOptions<S> = {},
): { stats: ConnectStats & { pushes: number }; dispose: () => void } {
  const { schedule = microtaskSchedule, equal = shallowEqual } = options;
  const stats = { computes: 0, emits: 0, pushes: 0 };
  let last = compute();
  let cancel: (() => void) | null = null;
  const run = () => {
    cancel = null;
    stats.computes++;
    const next = compute();
    if (equal(last, next)) return;
    last = next;
    stats.pushes++;
    onState(next);
  };
  const offs = stores.map((s) =>
    s.subscribe(() => {
      stats.emits++;
      cancel ??= schedule(run);
    }),
  );
  return {
    stats,
    dispose: () => {
      offs.forEach((off) => off());
      cancel?.();
      cancel = null;
    },
  };
}

/**
 * Lấy các khoá `keys` từ `source`. Nếu `prev` đã chứa đúng các cặp khoá giá trị đó thì trả lại chính
 * `prev`, để so nông ở component con thấy "không đổi". Khoá không có trong `source` bị bỏ.
 */
export function pickAll<K, V>(keys: Iterable<K>, source: ReadonlyMap<K, V>, prev?: ReadonlyMap<K, V>): ReadonlyMap<K, V> {
  const wanted: K[] = [];
  for (const k of new Set(keys)) if (source.has(k)) wanted.push(k);
  if (prev && prev.size === wanted.length && wanted.every((k) => prev.has(k) && Object.is(prev.get(k), source.get(k)))) return prev;
  const out = new Map<K, V>();
  for (const k of wanted) out.set(k, source.get(k) as V);
  return out;
}
