/**
 * Phần lõi của một hook "state lưu trong localStorage", tách khỏi React để test được.
 *
 * - `readJSON(storage, key, fallback)`: không có storage, giá trị rỗng hay JSON hỏng đều trả `fallback`.
 * - `writeJSON(storage, key, value, policy)`: ghi JSON. `undefined` thì xoá khoá. Khi bộ nhớ đầy:
 *   `'clear-all'` xoá sạch storage như bản gốc (không ghi lại), `'evict-prefix'` xoá các khoá khác có cùng tiền tố
 *   rồi thử ghi lại một lần, `'drop'` bỏ qua lần ghi.
 * - `isQuotaError` nhận cả mã 22 (bản gốc chỉ kiểm mã này), tên `QuotaExceededError` và mã 1014 của Firefox cũ.
 * - `createStoredSlot(storage, key, fallback)`: một kho nhỏ có `get`, `set`, `subscribe`, `receive` để nối với
 *   `useSyncExternalStore` và sự kiện `storage` giữa các tab. Mỗi khoá một kho, nên đổi khoá là đọc lại giá trị
 *   của khoá mới.
 *
 * Hook gốc giữ giá trị trong `useState` chỉ đọc storage lúc mount, ghi trong effect khi có cờ "đã sửa", và ghi lần
 * cuối khi unmount. Vì `useState` không đọc lại, đổi `key` vẫn giữ giá trị của khoá cũ.
 *
 * Ý tưởng từ useBrowserStorage của Facebook. Đây là bản viết lại.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(index: number): string | null;
  readonly length: number;
}

export type QuotaPolicy = 'clear-all' | 'evict-prefix' | 'drop';
export type WriteResult = 'ok' | 'removed' | 'quota' | 'error' | 'no-storage';

export function readJSON<T>(storage: StorageLike | null | undefined, key: string, fallback: T): T {
  if (!storage) return fallback;
  const raw = storage.getItem(key);
  if (raw == null || raw === '') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isQuotaError(e: unknown): boolean {
  const err = e as { code?: number; name?: string } | null;
  return !!err && (err.code === 22 || err.code === 1014 || err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

export function writeJSON(
  storage: StorageLike | null | undefined,
  key: string,
  value: unknown,
  o: { policy?: QuotaPolicy; prefix?: string; onEvict?: (keys: string[]) => void } = {},
): WriteResult {
  if (!storage) return 'no-storage';
  const raw = JSON.stringify(value);
  if (raw === undefined) {
    storage.removeItem(key);
    return 'removed';
  }
  try {
    storage.setItem(key, raw);
    return 'ok';
  } catch (e) {
    if (!isQuotaError(e)) return 'error';
    const policy = o.policy ?? 'drop';
    if (policy === 'clear-all') {
      storage.clear();
      return 'quota';
    }
    if (policy === 'evict-prefix' && o.prefix) {
      const victims: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k != null && k !== key && k.startsWith(o.prefix)) victims.push(k);
      }
      victims.forEach((k) => storage.removeItem(k));
      o.onEvict?.(victims);
      try {
        storage.setItem(key, raw);
        return 'ok';
      } catch {
        return 'quota';
      }
    }
    return 'quota';
  }
}

export interface StoredSlot<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): WriteResult;
  subscribe(cb: () => void): () => void;
  /** Nhận giá trị thô mới từ sự kiện `storage` của tab khác. */
  receive(raw: string | null): void;
}

export function createStoredSlot<T>(
  storage: StorageLike | null | undefined,
  key: string,
  fallback: T,
  o: { policy?: QuotaPolicy; prefix?: string } = {},
): StoredSlot<T> {
  let value = readJSON(storage, key, fallback);
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    get: () => value,
    set(next) {
      value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      const r = writeJSON(storage, key, value, o);
      emit();
      return r;
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    receive(raw) {
      let v = fallback;
      if (raw != null && raw !== '') {
        try {
          v = JSON.parse(raw) as T;
        } catch {
          v = fallback;
        }
      }
      value = v;
      emit();
    },
  };
}

/** Storage trong bộ nhớ có giới hạn số ký tự, để thử trường hợp đầy. */
export function createMemoryStorage(maxChars = Infinity): StorageLike {
  const m = new Map<string, string>();
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem(k, v) {
      const before = m.get(k);
      const size = used() - (before != null ? k.length + before.length : 0) + k.length + v.length;
      if (size > maxChars) {
        const err = new Error('Quota exceeded') as Error & { code: number };
        err.name = 'QuotaExceededError';
        err.code = 22;
        throw err;
      }
      m.set(k, v);
    },
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}
