---
title: 'Học từ Facebook #316: Nghe nhiều store, tính lại một lần mỗi lượt: gom mọi lần báo đổi về một setImmediate, và giữ nguyên Map khi các khoá đang xem không đổi'
description: 'PureStoreBasedStateMixin của Facebook nối một component React với nhiều store Flux. Store nào báo đổi thì nó hẹn một lần tính lại bằng setImmediate, các lần báo tiếp theo trong cùng lượt bị gộp vào. FluxMapStore.getAll lấy một nhóm khoá từ store và trả lại chính Map cũ nếu không có gì đổi. Bài này đọc hai mảnh đó, chỉ ra chỗ hở (lần hẹn không bị huỷ khi gỡ component, state luôn được đẩy dù kết quả như cũ) và viết lại thành một hàm connectStores có huỷ, có so sánh, cùng hàm pickAll giữ tham chiếu.'
date: '2026-12-24T22:20'
series: facebook
seriesOrder: 316
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-store-coalesce-recalc.png
tags: ['facebook', 'flux', 'react', 'performance', 'state']
---

Một component hiển thị danh sách bạn đang online thường đọc nhiều store: danh sách bạn, trạng thái online, số tin chưa đọc, cài đặt âm thanh. Khi một gói dữ liệu từ server cập nhật cả bốn store trong cùng một lượt, mỗi store phát một sự kiện change. Nếu component tính lại state ở mỗi sự kiện, nó tính bốn lần, và ba lần đầu nhìn thấy dữ liệu nửa cũ nửa mới.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `PureStoreBasedStateMixin` giải quyết chuyện này bằng một lần hẹn cho cả lượt, còn `FluxMapStore.getAll` lo phần còn lại: tính lại mà không đổi gì thì không tạo object mới.

> [!TIP]
> **Tóm tắt**
> - Component khai báo `static calculateState()` (không nhận props) và danh sách store. Mixin nghe mọi store qua một helper.
> - Store báo đổi: nếu chưa có lần hẹn nào thì hẹn `setImmediate(recalc)`; có rồi thì thôi. `recalc` kiểm `isMounted()`, gọi `calculateState()`, `setState`, rồi xoá dấu hẹn.
> - Ba store đổi trong một lượt thành một lần tính lại, và lần tính đó thấy cả ba giá trị mới.
> - Chỗ hở: gỡ component không huỷ lần hẹn (dựa vào `isMounted()` lúc chạy), và `setState` luôn được gọi kể cả khi kết quả y như cũ.
> - `FluxMapStore.getAll(keys, prev)` sửa trên chính Map `prev` bằng `withMutations`: bỏ khoá không còn cần, đặt khoá cần. Không có gì đổi thì Immutable trả lại chính `prev`, nên so nông ở component con thấy "không đổi".
> - Bản viết lại `connectStores` gom một lần mỗi lượt, huỷ lần hẹn khi gỡ, chỉ đẩy state khi kết quả khác; `pickAll` làm việc của `getAll` với `Map` thường.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/store-coalesce-recalc" title="Demo Nghe nhiều store, tính lại một lần mỗi lượt" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/store-coalesce-recalc" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/storeCoalesce.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/storeCoalesce.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Một component đọc ba store (danh sách bạn, số tin chưa đọc, cài đặt) và chỉ hiện hai người u1, u2. Ba cách nối cùng nghe các store đó. "Gói đồng bộ đổi cả ba store": cách tính ngay tính 3 lần, bản gốc 1 lần, bản mới 1 lần và đẩy state 1 lần. "Store báo đổi mà không đổi gì": bản gốc vẫn tính và đẩy state; bản mới tính nhưng không đẩy. "Đổi tên người ngoài danh sách đang xem" đổi u3: cách tính ngay tạo Map mới và danh sách bạn vẽ lại, bản mới giữ nguyên Map nhờ `pickAll` nên không đẩy gì. "Phát change rồi gỡ component ngay": bản gốc còn một việc hẹn chạy sau khi đã gỡ, chỉ bị chặn nhờ cờ `isMounted`; bản mới đã huỷ việc đó. Ba ô 'Lần tính (ngay / gốc / mới)', 'Lần đẩy state (gốc / mới)', 'Danh sách bạn vẽ lại (Map mới / pickAll)' cộng dồn qua các lần bấm.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// PureStoreBasedStateMixin (rút gọn, tên đặt lại, bỏ phần đo đạc)
const PureStoreBasedStateMixin = (...stores) => ({
  getInitialState() {
    return this.constructor.calculateState();
  },
  UNSAFE_componentWillMount() {
    invariant(this.constructor.calculateState, 'cần static calculateState');
    this.pendingRecalc = null;
    const recalc = () => {
      if (this.isMounted()) this.setState(this.constructor.calculateState());
      this.pendingRecalc = null;
    };
    this.helper = new StoreSubscriptions(stores);
    this.helper.subscribe(() => {
      if (this.pendingRecalc === null) this.pendingRecalc = setImmediate(recalc);
    });
  },
  componentWillUnmount() {
    this.helper.release();     // không clearImmediate
    this.helper = null;
  },
});

// FluxMapStore.getAll (rút gọn, tên đặt lại)
getAll(keys, prev) {
  const wanted = Immutable.Set(keys);
  const base = prev || Immutable.Map();
  return base.withMutations((m) => {
    for (const [k] of base) if (!wanted.has(k) || !this.has(k)) m.delete(k);
    for (const k of wanted) if (this.has(k)) m.set(k, this.at(k));
  });
}
```

Bản thật còn bọc mọi thứ trong một lớp đo đạc (`FluxMixinLegacyInstrumentation`) để ghi lại store nào đã phát trước mỗi lần tính lại.

## Bên trong: gộp theo lượt, giữ theo danh tính

**Một dấu hẹn.** `pendingRecalc` vừa là id của `setImmediate` vừa là cờ "đã hẹn". Lần báo đầu tiên trong lượt đặt nó; mọi lần báo sau thấy khác `null` và về luôn. `recalc` đặt lại `null` sau khi chạy, nên lượt sau có lần hẹn mới. `setImmediate` ở Facebook là bản tự viết bằng `postMessage` hay `MessageChannel` (xem [#78](/blogs/facebook-setimmediate-mouse-batching)), chạy sau khi luồng hiện tại xong và trước lần vẽ kế, theo tôi biết.

**`calculateState` là static.** Nó không nhận props hay state, nên kết quả chỉ phụ thuộc vào store. Đó là điều kiện để gộp được: tính lại một lần ở cuối lượt cho cùng kết quả với tính ba lần rồi lấy lần cuối. Component cần dữ liệu theo props phải dùng một mixin khác.

**Không huỷ khi gỡ.** `componentWillUnmount` chỉ gỡ đăng ký. Nếu một store phát change ngay trước khi component bị gỡ trong cùng lượt, lần hẹn vẫn chạy và tới `isMounted()` mới bị chặn. Nó không gây lỗi, nhưng giữ tham chiếu tới component cho tới lúc chạy, và `isMounted` là API React đã khuyên bỏ từ lâu.

**Luôn `setState`.** Nhiều store phát change cả khi giá trị không đổi (ví dụ nhận lại cùng gói dữ liệu từ server). Mixin vẫn tính và gọi `setState` với object mới; component có `shouldComponentUpdate` nông vẫn vẽ lại nếu `calculateState` tạo object hay mảng mới ở bất kỳ trường nào.

**`getAll` và `withMutations`.** Đây là nửa còn lại của lời giải: nếu `calculateState` gọi `store.getAll(visibleIds, this.state.friends)`, kết quả là chính Map cũ khi các khoá đang xem không đổi. Theo tôi biết, Immutable.js không đánh dấu Map là "đã sửa" khi `set` một giá trị bằng giá trị cũ, và `withMutations` trả lại đúng đối tượng gốc nếu không có sửa đổi nào. Nhờ vậy, đổi tên một người ngoài màn hình không làm danh sách trên màn hình vẽ lại.

| Tình huống | Tính ngay | Bản gốc | Bản mới |
| --- | --- | --- | --- |
| 3 store đổi trong một lượt | 3 lần tính | 1 lần tính, 1 lần đẩy | 1 lần tính, 1 lần đẩy |
| Store báo đổi, giá trị như cũ | 1 tính, 1 đẩy | 1 tính, 1 đẩy | 1 tính, 0 đẩy |
| Phát change rồi gỡ trong cùng lượt | đã tính trước khi gỡ | việc hẹn vẫn chạy, bị `isMounted` chặn | việc hẹn bị huỷ |

## Viết lại

::: spoiler `src/lib/storeCoalesce.ts`: ba cách nối để so, và connectStores cùng pickAll
```ts /**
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
```
:::

## Đi qua code

**`Store`, `createStore`** là store tối thiểu: `get`, `subscribe`, và `set` luôn báo cho mọi listener, kể cả khi giá trị như cũ, giống một store Flux phát change.

**`Schedule`** là kiểu của bộ hẹn giờ: nhận hàm, trả hàm huỷ. `microtaskSchedule` dùng `queueMicrotask` với một cờ để huỷ; `manualSchedule` giữ hàng đợi để test và demo tự `flush()`.

**`connectEager`** là cách ngây thơ, để so. **`connectLegacy`** chép mixin: một cờ `pending`, không huỷ khi gỡ, kiểm cờ `mounted` lúc chạy, luôn gọi `onState`.

**`connectStores(stores, compute, onState, { schedule, equal })`** tính một lần lúc đầu để có `last`. Mỗi lần store báo, nếu chưa có lần hẹn thì hẹn `run` và giữ hàm huỷ trong `cancel`. `run` xoá `cancel`, tính, so với `last` bằng `equal` (mặc định so nông), và chỉ gọi `onState` khi khác. `dispose` gỡ đăng ký và huỷ lần hẹn đang chờ. `stats` đếm `emits`, `computes` và `pushes` để thấy hiệu quả.

**`shallowEqual`** so cùng tập khoá và từng giá trị bằng `Object.is`. Nó chỉ có ích khi từng trường giữ được danh tính, đó là việc của `pickAll`.

**`pickAll(keys, source, prev)`** lấy các khoá có trong `source`, bỏ trùng. Nếu `prev` có đúng số khoá đó và mỗi khoá trỏ tới cùng giá trị (`Object.is`), trả lại `prev`. Ngược lại tạo `Map` mới. Thứ tự khoá trong `keys` không ảnh hưởng tới việc giữ tham chiếu, chỉ ảnh hưởng thứ tự của Map mới.

## Tại sao không làm cách khác?

**Microtask hay `setImmediate`.** Bản mới mặc định dùng microtask: chạy ngay sau đoạn mã đồng bộ hiện tại, trước mọi task khác. Nếu các store được cập nhật qua nhiều task liên tiếp (ví dụ mỗi gói WebSocket là một task), microtask không gộp được giữa chúng, còn `setImmediate` cũng không. Muốn gộp theo khung hình thì truyền một `Schedule` dùng `requestAnimationFrame`.

**Tính lại đồng bộ ở lần báo cuối.** Không biết lần nào là cuối. Flux có `waitFor` và dispatcher biết khi nào một action xong; nối vào sự kiện "dispatch xong" của dispatcher cũng là một cách gộp, chính xác hơn hẹn giờ nhưng gắn chặt với dispatcher.

**`useSyncExternalStore`.** React 18 đọc store đồng bộ trong lúc render và tự gộp các lần cập nhật. Với một store, đó là cách nên dùng. Với nhiều store và một hàm tính dẫn xuất, vẫn cần giữ tham chiếu kết quả (memo theo các giá trị đầu vào) để `getSnapshot` không trả object mới mỗi lần, nếu không React sẽ vẽ lại vô hạn.

**So sâu thay vì giữ tham chiếu.** So sâu trên danh sách lớn mỗi lần tính là tốn kém và dễ sai (xem [#272](/blogs/facebook-deep-equals-vs-compare)). Giữ tham chiếu ở chỗ tạo dữ liệu rồi so nông ở chỗ dùng rẻ hơn nhiều.

## Edge case và cạm bẫy

- **Store báo đổi trong lúc đang tính.** `run` xoá `cancel` trước khi gọi `compute`, nên một store phát change bên trong `compute` sẽ hẹn thêm một lần nữa. Nếu `compute` luôn làm store phát change, đó là vòng lặp vô hạn qua bộ hẹn giờ, không treo trang nhưng chạy mãi.
- **`equal` sai.** So nông với kết quả chứa mảng tạo mới mỗi lần thì luôn "khác". Hoặc giữ tham chiếu từng phần như `pickAll`, hoặc truyền `equal` riêng.
- **Giá trị `NaN` và `-0`.** `Object.is` coi `NaN` bằng `NaN` và `0` khác `-0`, giống React khi so state.
- **Gỡ rồi gắn lại.** Mỗi lần gắn gọi `connectStores` mới, tính lại ngay từ đầu; không mang `last` từ lần trước.
- **`pickAll` với khoá không tồn tại.** Khoá không có trong `source` bị bỏ, giống `getAll` gốc; nơi dùng cần tự xử lý trường hợp người trong danh sách đang xem không còn dữ liệu.

## Dùng trong dự án

```tsx
import { useEffect, useState } from 'react';
import { connectStores, pickAll } from './lib/storeCoalesce';
import { friendsStore, unreadStore, settingsStore } from './stores';

export function useBuddyList(visibleIds: string[]) {
  const [state, setState] = useState(() => ({
    friends: pickAll(visibleIds, friendsStore.get()),
    unread: unreadStore.get(),
    sound: settingsStore.get().sound,
  }));

  useEffect(() => {
    let picked = state.friends;
    const { dispose } = connectStores(
      [friendsStore, unreadStore, settingsStore],
      () => {
        picked = pickAll(visibleIds, friendsStore.get(), picked);
        return { friends: picked, unread: unreadStore.get(), sound: settingsStore.get().sound };
      },
      setState,
    );
    return dispose;
  }, [visibleIds.join(',')]);

  return state;
}
```

`friendsStore`, `unreadStore`, `settingsStore` là store của dự án, có `get` và `subscribe` như kiểu `Store` ở trên.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { connectEager, connectLegacy, connectStores, createStore, manualSchedule, pickAll } from './storeCoalesce';

function three() {
  const a = createStore(1);
  const b = createStore(2);
  const c = createStore(3);
  return { a, b, c, all: [a, b, c], read: () => ({ a: a.get(), b: b.get(), c: c.get() }) };
}

describe('storeCoalesce', () => {
  it('ba store đổi trong một lượt: tính ngay 3 lần, gom còn 1', () => {
    const s = three();
    const clock = manualSchedule();
    const eager = connectEager(s.all, s.read, () => {});
    const legacy = connectLegacy(s.all, s.read, () => {}, clock.schedule);
    const fresh = connectStores(s.all, s.read, () => {}, { schedule: clock.schedule });
    s.a.set(10);
    s.b.set(20);
    s.c.set(30);
    clock.flush();
    expect(eager.stats.computes).toBe(3);
    expect(legacy.stats.computes).toBe(1);
    expect(fresh.stats.computes).toBe(1);
    expect(fresh.stats.pushes).toBe(1);
  });

  it('báo đổi mà giá trị như cũ: bản mới không đẩy state', () => {
    const s = three();
    const clock = manualSchedule();
    const pushed: unknown[] = [];
    const fresh = connectStores(s.all, s.read, (x) => {
      pushed.push(x);
    }, { schedule: clock.schedule });
    s.b.set(2);
    clock.flush();
    expect(fresh.stats.computes).toBe(1);
    expect(pushed).toEqual([]);
  });

  it('gỡ ngay sau khi store báo: bản gốc còn việc chờ, bản mới đã huỷ', () => {
    const s = three();
    const clockA = manualSchedule();
    const clockB = manualSchedule();
    const legacy = connectLegacy(s.all, s.read, () => {}, clockA.schedule);
    const fresh = connectStores(s.all, s.read, () => {}, { schedule: clockB.schedule });
    s.a.set(5);
    legacy.dispose();
    fresh.dispose();
    expect(clockA.pending()).toBe(1);
    expect(clockB.pending()).toBe(0);
  });

  it('pickAll giữ Map cũ khi các khoá đang xem không đổi', () => {
    const src = new Map([['u1', 'Lan'], ['u2', 'Minh'], ['u3', 'Hoa']]);
    const first = pickAll(['u1', 'u2'], src);
    const changedOffscreen = new Map(src).set('u3', 'Hoà');
    expect(pickAll(['u2', 'u1'], changedOffscreen, first)).toBe(first);
    const changedVisible = new Map(src).set('u2', 'Minh (bận)');
    const next = pickAll(['u1', 'u2'], changedVisible, first);
    expect(next).not.toBe(first);
    expect(next.get('u2')).toBe('Minh (bận)');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`useSyncExternalStore`** của React là cách chính thức để nối store ngoài; nó tự gộp cập nhật trong cùng lượt, nhưng `getSnapshot` phải trả về giá trị ổn định, tức là vẫn cần kỹ thuật giữ tham chiếu như `pickAll`.
- **Reselect** (`createSelector`) ghi nhớ kết quả theo đầu vào, giải đúng bài toán "tính lại mà không đổi thì trả object cũ" cho Redux.
- **Zustand** có `useShallow` để so nông kết quả chọn từ store, tương đương `equal` mặc định ở trên.
- **Signals** (Preact Signals, Solid, `@preact/signals-core` `batch`) gộp mọi thay đổi trong một `batch` và chỉ chạy lại những tính toán phụ thuộc vào giá trị thật sự đổi.
- Trong series: [setImmediate bằng postMessage](/blogs/facebook-setimmediate-mouse-batching), [Dispatcher Flux mà store chỉ nhận action khi có component đăng ký tường minh](/blogs/facebook-explicit-store-registration), [Memo nhiều đối số bằng Map/WeakMap](/blogs/facebook-multikey-memo-interning).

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
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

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
- **#316 Nghe nhiều store, tính lại một lần** (bài này)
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




