---
title: 'Học từ Facebook #277: Hook state lưu localStorage, ghi khi có cờ đã sửa, đổi khoá mà không đọc lại, và xoá sạch storage khi đầy'
description: 'useBrowserStorage của Facebook giống useState nhưng nhớ giá trị qua localStorage: đọc lười lúc mount, JSON hỏng thì dùng mặc định, chỉ ghi khi có cờ "đã sửa", và ghi lần cuối trong cleanup. Bài này đọc nó, chỉ ra vì sao đổi khoá vẫn giữ giá trị của khoá cũ (rồi ghi đè sang khoá mới), vì sao lỗi đầy bộ nhớ dẫn tới storage.clear(), và viết lại phần lõi tách khỏi React, nối bằng useSyncExternalStore, có test.'
date: '2026-12-22T17:50'
series: facebook
seriesOrder: 277
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-stored-state-hook.png
tags: ['facebook', 'react', 'localstorage', 'hooks', 'javascript']
---

"Nhớ lựa chọn của người dùng qua lần tải trang" là việc hầu như dự án React nào cũng làm: tab đang mở, bộ lọc, bản nháp. Cách quen thuộc là một hook `useLocalStorage(key, defaultValue)` trả về `[value, setValue]` như `useState`. Facebook có một hook như vậy, `useBrowserStorage(storage, key, defaultValue)`, nhận storage từ ngoài (localStorage, sessionStorage, hoặc `null` khi không dùng được).

Hook ngắn, có vài lựa chọn tốt (đọc lười, cờ "đã sửa"), và hai chỗ đáng biết trước khi chép: đổi `key` không đọc lại giá trị, và khi bộ nhớ đầy thì xoá sạch storage. [#52](/blogs/facebook-quota-aware-storage) và [#157](/blogs/facebook-safe-web-storage) đã đọc cách Facebook lấy và dọn localStorage; bài này đọc lớp React ở trên.

> [!TIP]
> **Tóm tắt**
> - `useState` khởi tạo lười: không có storage, giá trị rỗng hoặc JSON hỏng đều trả `defaultValue`.
> - `setValue` cập nhật một ref giữ giá trị mới nhất, bật cờ "đã sửa" rồi gọi `setState`.
> - Effect theo `[key, storage, value]` ghi khi cờ bật, và cleanup ghi giá trị trong ref; ghi thành công thì tắt cờ. Không sửa thì không bao giờ ghi.
> - Lỗi mã 22 (đầy bộ nhớ) thì `storage.clear()` và ghi cảnh báo. Cờ vẫn bật, nên lần render sau thử ghi lại.
> - `useState` chỉ đọc storage lúc mount, nên đổi `key` vẫn hiện giá trị của khoá cũ, và lần sửa tiếp theo ghi đè giá trị đó sang khoá mới.
> - Bản viết lại: phần lõi (`readJSON`, `writeJSON`, `createStoredSlot`) tách khỏi React, mỗi khoá một slot nối bằng `useSyncExternalStore`, và ba chính sách khi đầy.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/stored-state" title="Demo state lưu localStorage" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/stored-state" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/storedState.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/storedState.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là ô soạn bài lưu nháp theo người dùng, khoá `draft:A` và `draft:B`, trên một storage giả chứa tối đa 160 ký tự; dòng cuối liệt kê mọi khoá trong storage. Với "Hook kiểu gốc", bấm "Người dùng B": nhật ký ghi storage có "Nháp của B" nhưng ô vẫn hiện "Nháp của A". Gõ thêm một chữ: `draft:B` bị ghi đè bằng nháp của A. Bấm "Đặt lại storage", chuyển sang "Slot mỗi khoá (bản sửa)" và làm lại: đổi người dùng là ô đọc đúng nháp của khoá mới. Ba nút chính sách quyết định chuyện gì xảy ra khi bấm "Ghi bản nháp lớn" (110 ký tự, vượt giới hạn): "Đầy thì xoá hết (gốc)" làm mất cả `settings:theme`, "Đầy thì xoá nháp khác" chỉ xoá các khoá `draft:` rồi ghi được, "Đầy thì bỏ qua" không ghi gì.

## Facebook làm thế nào?

Rút gọn, đặt lại tên:

```js
// useBrowserStorage (rút gọn, tên đặt lại)
function useBrowserStorage(storage, key, defaultValue) {
  const [value, setValue] = useState(() => {
    if (!storage) return defaultValue;
    const raw = storage.getItem(key);
    try {
      return isStringNullOrEmpty(raw) ? defaultValue : JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  });
  const latest = useRef(value);
  const dirty = useRef(false);

  useEffect(() => {
    if (!storage) return;
    function save(v) {
      if (!dirty.current) return;
      const raw = JSON.stringify(v);
      if (raw == null) return;
      try {
        storage.setItem(key, raw);
        dirty.current = false;
      } catch (e) {
        if (e?.code === 22) storage.clear();
        logger.warn('Cannot save to local storage.');
      }
    }
    save(value);
    return () => save(latest.current);
  }, [key, storage, value]);

  const set = useCallback((next) => {
    latest.current = typeof next === 'function' ? next(latest.current) : next;
    dirty.current = true;
    return setValue(next);
  }, []);
  return [value, set];
}
```

## Bên trong: cờ "đã sửa" và một effect làm hai việc

**Đọc lười.** Hàm truyền vào `useState` chỉ chạy lần render đầu, nên `getItem` và `JSON.parse` không chạy lại mỗi render. Chuỗi rỗng, `null`, JSON hỏng đều về `defaultValue` thay vì ném lỗi làm sập component.

**Không ghi khi không sửa.** Cờ `dirty` chỉ bật trong `set`. Component mount với giá trị mặc định sẽ không ghi giá trị mặc định đó vào storage, nên storage không đầy dần những khoá chưa ai đụng tới, và đổi `defaultValue` trong code về sau vẫn có tác dụng với người chưa từng sửa.

**Ghi ở đâu.** Lần `set` làm component render lại, effect cũ dọn dẹp trước khi effect mới chạy. Cleanup của effect cũ gọi `save(latest.current)`: cờ đang bật, giá trị mới được ghi, cờ tắt. Effect mới gọi `save(value)`: cờ đã tắt, bỏ qua. Vậy thực tế lần ghi xảy ra trong cleanup. Cleanup cũng chạy khi component gỡ, nên giá trị cuối không bị mất nếu component gỡ trước khi effect kịp chạy.

**Ref giữ giá trị mới nhất.** `latest` được cập nhật ngay trong `set`, kể cả khi `set` nhận hàm (`set(n => n + 1)`), nên cleanup luôn ghi giá trị mới nhất chứ không phải giá trị của lần render mà effect đó thuộc về.

**Đổi khoá.** `useState` không đọc lại khi `key` đổi. Effect chạy lại vì `key` nằm trong danh sách phụ thuộc, nhưng cờ đang tắt nên không ghi gì. Ô vẫn hiện giá trị của khoá cũ dưới khoá mới. Lần `set` kế tiếp ghi giá trị đó (đã sửa) vào khoá mới, và giá trị cũ của khoá mới mất. Với bản nháp theo người dùng hay theo cuộc trò chuyện, đây là mất dữ liệu.

**Đầy bộ nhớ.** Lỗi có `code === 22` (`QuotaExceededError` trên phần lớn trình duyệt) dẫn tới `storage.clear()`: xoá mọi khoá của cả origin, không chỉ của hook này. Cờ vẫn bật vì `setItem` thất bại, nên lần render sau sẽ thử ghi lại, lần này nhiều khả năng được vì storage đã trống. Firefox cũ báo lỗi đầy bằng mã 1014 và tên `NS_ERROR_DOM_QUOTA_REACHED`, không khớp điều kiện mã 22.

**`undefined`.** `JSON.stringify(undefined)` trả `undefined`, `save` bỏ qua và cờ vẫn bật. `set(undefined)` không xoá khoá; giá trị cũ còn trong storage và sẽ quay lại ở lần tải trang sau.

## Viết lại

::: spoiler `src/lib/storedState.ts`: đọc, ghi JSON an toàn và một kho nhỏ cho mỗi khoá
```ts /**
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
```
:::

## Đi qua code

- `StorageLike` là phần của Web Storage mà code cần, để thay bằng storage giả trong test và demo.
- `readJSON` giữ đúng ba trường hợp trả mặc định của bản gốc.
- `isQuotaError` nhận mã 22, mã 1014, và hai tên lỗi.
- `writeJSON` trả kết quả thay vì nuốt lỗi: `'ok'`, `'removed'` (giá trị `undefined` thì xoá khoá), `'quota'`, `'error'`, `'no-storage'`. Khi đầy: `'clear-all'` làm như bản gốc (xoá sạch, không thử lại trong cùng lần gọi), `'evict-prefix'` xoá các khoá khác có cùng tiền tố rồi thử ghi lại một lần, `'drop'` bỏ qua.
- `createStoredSlot` là một kho nhỏ cho một khoá: `get`, `set` (ghi ngay và báo cho người nghe), `subscribe`, và `receive` để nhận giá trị thô từ sự kiện `storage` của tab khác.
- `createMemoryStorage(maxChars)` là storage trong bộ nhớ có giới hạn, ném lỗi có `name` và `code` giống trình duyệt.
- Trong demo, hook bản sửa là `useMemo(() => createStoredSlot(storage, key, …), [storage, key])` cộng `useSyncExternalStore(slot.subscribe, slot.get, slot.get)`. Khoá đổi thì slot đổi, giá trị được đọc lại.

## Tại sao không làm cách khác?

- **`useEffect(() => setValue(read(key)), [key])`** để sửa việc đổi khoá: chạy được, nhưng có một lần render với giá trị cũ trước khi effect kịp đọc, và lần render đó có thể ghi sai nếu cờ đang bật. `useSyncExternalStore` đọc đúng ngay trong render.
- **Ghi ngay trong `set`** thay vì đợi effect: đơn giản hơn và là điều slot làm. Bản gốc ghi trong cleanup có lẽ để gom nhiều lần `set` trong một lượt render thành một lần ghi, tôi đoán vậy; với localStorage đồng bộ và nhỏ, ghi ngay vẫn đủ nhanh.
- **Xoá sạch khi đầy** là cách chắc chắn nhất để lần ghi sau được, nhưng xoá cả dữ liệu của phần khác trong trang (cài đặt, hàng đợi log). [#52](/blogs/facebook-quota-aware-storage) dọn theo khoá ít quan trọng trước; chính sách `'evict-prefix'` là bản nhỏ của ý đó.
- **IndexedDB** cho dữ liệu lớn: dung lượng lớn hơn nhiều, bất đồng bộ, nhưng không đọc được trong lần render đầu.

## Edge case và cạm bẫy

- **Nhiều component cùng khoá**: bản gốc mỗi component một `useState`, không biết nhau; component này sửa thì component kia vẫn hiện giá trị cũ. Slot dùng chung (cache theo khoá ở ngoài) giải quyết việc này; trong demo mỗi lần đổi khoá tạo slot mới, đủ cho một ô.
- **Tab khác sửa cùng khoá**: không ai lắng nghe sự kiện `storage`. Nối `window.addEventListener('storage', e => e.key === key && slot.receive(e.newValue))`. Xem [#136](/blogs/facebook-cross-tab-events).
- **SSR**: `localStorage` không có trên server; truyền `storage = null` khi render server, và `getServerSnapshot` trả mặc định.
- **Safari chế độ riêng tư cũ** ném lỗi ngay khi `setItem` với dung lượng 0. Với `'clear-all'`, mỗi lần ghi đều xoá sạch rồi vẫn thất bại.
- **Giá trị không phải JSON thuần**: `Date` thành chuỗi, `Map` thành `{}`. Đọc lại phải tự đổi kiểu.
- **Đổi hình dạng dữ liệu giữa hai phiên bản code**: giá trị cũ trong storage vẫn được đọc ra. Thêm số phiên bản vào khoá (`draft:v2:A`) hoặc kiểm hình dạng sau `readJSON`.

## Dùng trong dự án

Một hook nhỏ dựa trên slot, có cache theo khoá để nhiều component dùng chung và nghe tab khác:

```ts
import { useSyncExternalStore } from 'react';
import { createStoredSlot, type StoredSlot } from './lib/storedState';

const slots = new Map<string, StoredSlot<unknown>>();
const storage = typeof window === 'undefined' ? null : window.localStorage;

function slotFor<T>(key: string, fallback: T) {
  let s = slots.get(key) as StoredSlot<T> | undefined;
  if (!s) {
    s = createStoredSlot(storage, key, fallback, { policy: 'evict-prefix', prefix: 'draft:' });
    slots.set(key, s as StoredSlot<unknown>);
  }
  return s;
}

if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key) slots.get(e.key)?.receive(e.newValue);
  });

export function useStored<T>(key: string, fallback: T) {
  const s = slotFor(key, fallback);
  const value = useSyncExternalStore(s.subscribe, s.get, () => fallback);
  return [value, s.set] as const;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, createStoredSlot, isQuotaError, readJSON, writeJSON } from './storedState';

describe('storedState', () => {
  it('readJSON trả mặc định khi thiếu, rỗng hoặc hỏng', () => {
    const s = createMemoryStorage();
    s.setItem('bad', '{');
    s.setItem('empty', '');
    s.setItem('ok', '{"n":1}');
    expect(readJSON(null, 'x', 'fb')).toBe('fb');
    expect(readJSON(s, 'missing', 'fb')).toBe('fb');
    expect(readJSON(s, 'bad', 'fb')).toBe('fb');
    expect(readJSON(s, 'empty', 'fb')).toBe('fb');
    expect(readJSON(s, 'ok', null)).toEqual({ n: 1 });
  });

  it('undefined xoá khoá', () => {
    const s = createMemoryStorage();
    writeJSON(s, 'k', 1);
    expect(writeJSON(s, 'k', undefined)).toBe('removed');
    expect(s.getItem('k')).toBeNull();
  });

  it('ba chính sách khi đầy', () => {
    const seed = () => {
      const s = createMemoryStorage(60);
      s.setItem('draft:a', '"' + 'a'.repeat(20) + '"');
      s.setItem('theme', '"dark"');
      return s;
    };
    const big = 'b'.repeat(30);

    const clear = seed();
    expect(writeJSON(clear, 'draft:b', big, { policy: 'clear-all' })).toBe('quota');
    expect(clear.length).toBe(0);

    const evict = seed();
    const evicted: string[][] = [];
    expect(writeJSON(evict, 'draft:b', big, { policy: 'evict-prefix', prefix: 'draft:', onEvict: (k) => evicted.push(k) })).toBe('ok');
    expect(evicted).toEqual([['draft:a']]);
    expect(evict.getItem('theme')).toBe('"dark"');

    const drop = seed();
    expect(writeJSON(drop, 'draft:b', big, { policy: 'drop' })).toBe('quota');
    expect(drop.length).toBe(2);
  });

  it('nhận đủ các kiểu lỗi đầy', () => {
    expect(isQuotaError({ code: 22 })).toBe(true);
    expect(isQuotaError({ code: 1014 })).toBe(true);
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaError(new Error('khác'))).toBe(false);
  });

  it('slot báo người nghe và nhận giá trị từ tab khác', () => {
    const s = createMemoryStorage();
    const slot = createStoredSlot(s, 'k', 0);
    const seen: number[] = [];
    slot.subscribe(() => seen.push(slot.get()));
    slot.set(1);
    slot.set((n) => n + 1);
    expect(s.getItem('k')).toBe('2');
    slot.receive('7');
    slot.receive('{');
    expect(seen).toEqual([1, 2, 7, 0]);
  });

  it('mỗi khoá một slot nên đổi khoá là đọc lại', () => {
    const s = createMemoryStorage();
    s.setItem('draft:A', '"Nháp của A"');
    s.setItem('draft:B', '"Nháp của B"');
    expect(createStoredSlot(s, 'draft:A', '').get()).toBe('Nháp của A');
    expect(createStoredSlot(s, 'draft:B', '').get()).toBe('Nháp của B');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`useLocalStorage` của usehooks-ts** (theo tôi biết) đọc lại khi khoá đổi, nghe sự kiện `storage`, và đồng bộ giữa các hook cùng khoá trong một tab bằng sự kiện tự phát.
- **Zustand `persist`** và **Redux Persist** lưu cả store, có số phiên bản và hàm `migrate`, và cho chọn storage (kể cả bất đồng bộ).
- **Jotai `atomWithStorage`** gắn một atom với một khoá, nghe tab khác, và có `getOnInit` để đọc ngay lần đầu.
- **Web Storage** chỉ có chuỗi và giới hạn cỡ vài MB mỗi origin; `navigator.storage.estimate()` cho biết dung lượng ước tính, `navigator.storage.persist()` xin không bị dọn.
- Trong series: [#52 localStorage tự dọn khi đầy](/blogs/facebook-quota-aware-storage), [#157 lấy localStorage cho chắc](/blogs/facebook-safe-web-storage), [#136 phát sự kiện sang tab khác](/blogs/facebook-cross-tab-events).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- **#277 Hook state lưu localStorage** (bài này)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




