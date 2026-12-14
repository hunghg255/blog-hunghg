/**
 * Đổi "đọc một store có trạng thái tải" thành một Promise: xong thì resolve, lỗi thì reject.
 *
 * - `whenLoaded(stores, read, o)`: đăng ký nghe mọi store trước, rồi mới đọc lần đầu. Thứ tự này quan trọng: nếu
 *   chính lần đọc làm store phát sự kiện ngay (ví dụ lấy từ cache rồi báo đồng bộ), listener đã có mặt để nghe.
 *   `o.checkFirst` đảo thứ tự đó để thấy lỗi bị lỡ sự kiện.
 * - `o.until(value)`: chỉ resolve khi giá trị thoả điều kiện, chưa thoả thì chờ tiếp.
 * - Bản sửa thêm hai lối ra mà bản gốc không có: `o.signal` (huỷ) và `o.timeoutMs` (hết giờ), cả hai đều gỡ
 *   listener. Trạng thái "xong mà không có giá trị" bản sửa reject với `EmptyError`; bản gốc (`legacy: true`) chờ
 *   mãi.
 * - `whenAllLoaded(stores, readMap, o)`: giống trên cho một Map khoá -> trạng thái; resolve một Map giá trị khi tất
 *   cả xong, reject ngay khi có một cái lỗi.
 * - `listenerCount()` của `createLoadableStore` giúp thấy listener còn treo.
 *
 * Ý tưởng từ promiseStoreGet (và cách JSTraceListener.onComplete "xong rồi thì gọi ngay, chưa thì chờ") của
 * Facebook. Đây là bản viết lại.
 */

export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'done'; value?: T }
  | { status: 'error'; error: unknown };

export interface Subscribable {
  subscribe(listener: () => void): () => void;
}

export class EmptyError extends Error {
  constructor() {
    super('Đã tải xong nhưng không có giá trị');
    this.name = 'EmptyError';
  }
}

export interface WhenOptions<T> {
  until?: (value: T) => boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  checkFirst?: boolean;
  legacy?: boolean;
}

function settleOne<T>(
  state: Loadable<T>,
  o: WhenOptions<T>,
): { kind: 'wait' } | { kind: 'ok'; value: T } | { kind: 'err'; error: unknown } {
  if (state.status === 'error') return { kind: 'err', error: state.error };
  if (state.status !== 'done') return { kind: 'wait' };
  if (!('value' in state) || state.value === undefined) {
    return o.legacy ? { kind: 'wait' } : { kind: 'err', error: new EmptyError() };
  }
  if (o.until && !o.until(state.value)) return { kind: 'wait' };
  return { kind: 'ok', value: state.value };
}

function waitFor<R>(
  stores: Subscribable | Subscribable[],
  check: () => { kind: 'wait' } | { kind: 'ok'; value: R } | { kind: 'err'; error: unknown },
  o: { signal?: AbortSignal; timeoutMs?: number; checkFirst?: boolean; legacy?: boolean },
): Promise<R> {
  return new Promise<R>((resolve, reject) => {
    const list = Array.isArray(stores) ? stores : [stores];
    let subs: Array<() => void> = [];
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      done = true;
      subs.forEach((off) => off());
      subs = [];
      if (timer !== undefined) clearTimeout(timer);
      o.signal?.removeEventListener('abort', onAbort);
    };
    const run = () => {
      if (done) return;
      const r = check();
      if (r.kind === 'ok') {
        cleanup();
        resolve(r.value);
      } else if (r.kind === 'err') {
        cleanup();
        reject(r.error);
      }
    };
    const onAbort = () => {
      if (done) return;
      cleanup();
      reject(o.signal?.reason ?? new Error('aborted'));
    };
    if (!o.legacy) {
      if (o.signal?.aborted) return onAbort();
      o.signal?.addEventListener('abort', onAbort);
      if (o.timeoutMs != null) {
        timer = setTimeout(() => {
          if (done) return;
          cleanup();
          reject(new Error(`Hết ${o.timeoutMs} ms mà chưa tải xong`));
        }, o.timeoutMs);
      }
    }
    if (o.checkFirst) {
      run();
      if (done) return;
      subs = list.map((s) => s.subscribe(run));
    } else {
      subs = list.map((s) => s.subscribe(run));
      run();
    }
  });
}

export function whenLoaded<T>(
  stores: Subscribable | Subscribable[],
  read: () => Loadable<T>,
  o: WhenOptions<T> = {},
): Promise<T> {
  return waitFor<T>(stores, () => settleOne(read(), o), o);
}

export function whenAllLoaded<K, T>(
  stores: Subscribable | Subscribable[],
  read: () => Map<K, Loadable<T>>,
  o: WhenOptions<T> = {},
): Promise<Map<K, T>> {
  return waitFor<Map<K, T>>(
    stores,
    () => {
      const out = new Map<K, T>();
      for (const [key, state] of read()) {
        const r = settleOne(state, o);
        if (r.kind === 'err') return r;
        if (r.kind === 'wait') return { kind: 'wait' };
        out.set(key, r.value);
      }
      return { kind: 'ok', value: out };
    },
    o,
  );
}

/** Một store nhỏ để thử: giữ một Map khoá -> trạng thái tải và báo listener khi đổi. */
export function createLoadableStore<T>() {
  const states = new Map<string, Loadable<T>>();
  const listeners = new Set<() => void>();
  const emit = () => [...listeners].forEach((l) => l());
  return {
    get(key: string): Loadable<T> {
      return states.get(key) ?? { status: 'loading' };
    },
    set(key: string, state: Loadable<T>): void {
      states.set(key, state);
      emit();
    },
    subscribe(listener: () => void): () => void {
      const wrapped = () => listener();
      listeners.add(wrapped);
      return () => listeners.delete(wrapped);
    },
    listenerCount(): number {
      return listeners.size;
    },
  };
}
