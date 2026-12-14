---
title: 'Học từ Facebook #193: Chạy hàm khi đủ nhiều sự kiện, điều kiện bền, điều kiện thoáng qua và ba kiểu giữ sự kiện của Arbiter'
description: '"Vẽ bảng tin khi đã đăng nhập VÀ dữ liệu đã tải" là bài toán Promise.all, trừ khi một điều kiện có thể xảy ra nhiều lần, có thể đã xảy ra trước khi ai hỏi, hoặc chỉ có nghĩa ngay lúc nó xảy ra. CallbackDependencyManager của facebook.com đếm số điều kiện còn thiếu cho mỗi callback, tách điều kiện bền và thoáng qua, và tạm coi điều kiện thoáng qua là đã thỏa trong lúc phát. Arbiter, bus sự kiện đời cũ, dựng trên nó với ba kiểu giữ sự kiện. Bài này đọc hai module và viết lại.'
date: '2026-12-14T08:50'
series: facebook
seriesOrder: 193
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-callback-dependency-arbiter.png
tags: ['facebook', 'events', 'async', 'architecture', 'javascript']
---

"Chạy hàm này khi A, B và C đều đã xảy ra" nghe như `Promise.all([a, b, c])`. Nó đúng khi mỗi điều kiện là một việc xảy ra đúng một lần và có sẵn một Promise. Trong một trang lớn thì không phải vậy. "Đã đăng nhập" có thể xảy ra trước khi đoạn code cần nó được tải. "Người dùng bấm" xảy ra nhiều lần, và chỉ có nghĩa với ai đang chờ ngay lúc đó. Có hàng trăm module cùng chờ những tổ hợp khác nhau của cùng vài chục điều kiện.

`CallbackDependencyManager` và `Arbiter` (file `22.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) là lời giải đời cũ của facebook.com. `Arbiter` là bus sự kiện toàn trang; `BootloaderEventsManager` dùng cùng bộ quản lý phụ thuộc để báo các mốc tải tài nguyên. Bài [#36](/blogs/facebook-ui-utility-hooks) đã nói về `EventHolder`, phần giữ sự kiện cho người nghe đến muộn. Bài này nói về phần đếm phụ thuộc và cách `Arbiter` chọn giữ gì.

> [!TIP]
> **Tóm tắt**
> - `registerCallback(fn, deps)` bỏ trùng `deps`, đếm những cái chưa thỏa. Đếm ra 0 thì chạy `fn` ngay (bọc `ErrorGuard`) và trả `null`; ngược lại lưu bộ đếm và trả một id để thêm điều kiện sau.
> - Điều kiện **bền**: thỏa một lần là thỏa mãi, callback đăng ký sau không chờ nó nữa.
> - Điều kiện **thoáng qua**: chỉ trừ bộ đếm của các callback đang chờ lúc đó. Trong lúc trừ, điều kiện được tạm đánh dấu là đã thỏa, nên callback nào đăng ký ngay bên trong không bị lỡ. Xong thì xoá dấu.
> - `Arbiter.inform(type, data, behavior)`: `'event'` không giữ, `'state'` giữ bản mới nhất, `'persistent'` giữ tất cả. `'state'` và `'persistent'` thỏa điều kiện kiểu bền, `'event'` kiểu thoáng qua. Dữ liệu `null` không thỏa điều kiện nào.
> - Listener trả `false` thì các listener sau bỏ qua lần phát đó và sự kiện không được giữ nữa. `query` chỉ dùng được cho loại `'state'`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/callback-deps" title="Demo callback-deps" loading="lazy" style="height: 680px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/callback-deps" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/callbackDeps.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/callbackDeps.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hàng nút trên phát sự kiện, hàng nút dưới đăng ký callback chờ một tổ hợp. "Vẽ bảng tin" chờ đăng nhập và dữ liệu (cả hai bền): bấm theo thứ tự nào, trước hay sau khi đăng ký, nó chạy đúng một lần khi đủ. "Mở menu" chờ dữ liệu và một cú bấm (thoáng qua): đăng ký, bấm, nó chạy; đăng ký lần nữa thì phải bấm lần nữa. "Nghe giao diện" đăng ký người nghe cho loại `'state'` và nhận ngay giá trị mới nhất.

## Facebook làm thế nào?

### Hai map và một bộ đếm

`CallbackDependencyManager` giữ ba cấu trúc:

- phụ thuộc → (id callback → số lần chờ), để biết ai đang chờ một điều kiện;
- id callback → `{ fn, remaining }`;
- tập điều kiện bền đã thỏa.

```js
// (rút gọn)
addWaiting(id, deps) {
  var count = 0;
  for (var dep of new Set(deps)) {
    if (this.satisfied.get(dep)) continue;
    count++;
    var waiting = this.waitingOn.get(dep) || new Map();
    this.waitingOn.set(dep, waiting);
    waiting.set(id, (waiting.get(id) || 0) + 1);
  }
  return count;
}

registerCallback(fn, deps) {
  var id = this.nextId++;
  var remaining = this.addWaiting(id, deps);
  if (remaining === 0) { ErrorGuard.applyWithGuard(fn, null, []); return null; }
  this.callbacks.set(id, { fn, remaining });
  return id;
}
```

### Thỏa một điều kiện

```js
// (rút gọn)
release(dep) {
  var waiting = this.waitingOn.get(dep);
  if (!waiting) return;
  for (var [id, n] of waiting) {
    n - 1 <= 0 ? waiting.delete(id) : waiting.set(id, n - 1);
    var cb = this.callbacks.get(id);
    if (cb !== undefined && --cb.remaining <= 0) {
      this.callbacks.delete(id);
      ErrorGuard.applyWithGuard(cb.fn, null, []);
    }
  }
}

satisfyPersistentDependency(dep) { this.satisfied.set(dep, 1); this.release(dep); }

satisfyNonPersistentDependency(dep) {
  var already = this.satisfied.get(dep) === 1;
  already || this.satisfied.set(dep, 1);
  this.release(dep);
  already || this.satisfied.delete(dep);
}
```

Dòng đáng chú ý là ba dòng của `satisfyNonPersistentDependency`. Một callback chạy trong lúc `release` có thể đăng ký callback mới chờ chính điều kiện đó ("khi người dùng bấm, chuẩn bị xử lý cú bấm"). Nếu điều kiện không được đánh dấu tạm thời, callback mới sẽ chờ lần bấm sau. Đánh dấu tạm làm nó chạy ngay trong cùng lượt.

`addDependenciesToExistingCallback(id, deps)` thêm điều kiện cho một callback đang chờ, cộng vào bộ đếm. Không có cách huỷ callback.

### Arbiter dựng trên đó

```js
// (rút gọn)
inform(types, data, behavior = 'event') {
  var persistent = behavior === 'state' || behavior === 'persistent';
  this.returns.push({});
  for (var type of toArray(types)) {
    this.holder.setHoldingBehavior(type, behavior);
    this.emitter.emitAndHold(type, data);
    if (data !== null) persistent ? this.deps.satisfyPersistentDependency(type) : this.deps.satisfyNonPersistentDependency(type);
  }
  var r = this.returns.pop();
  return Array.isArray(types) ? r : r[types];
}

// mỗi listener được bọc:
wrapped(listener, type, data) {
  var r = this.returns[this.returns.length - 1];
  if (r[type] === false) return;                 // listener trước đã trả false
  var result = ErrorGuard.applyWithGuard(listener, null, [type, data]);
  if (result === false) this.emitter.releaseCurrentEvent();
  r[type] = result;
}
```

Phần giữ sự kiện nằm ở lớp con của `EventHolder`:

```js
// (rút gọn)
holdEvent(type, ...args) {
  var behavior = this.behaviors[type];
  if (behavior !== 'persistent') this.releaseAll(type);   // event, state: bỏ các bản đang giữ
  if (behavior !== 'event') return super.holdEvent(type, ...args); // state, persistent: giữ bản này
}
```

Ba dòng cho ba kiểu: `'event'` xoá hết và không giữ; `'state'` xoá hết rồi giữ bản mới; `'persistent'` không xoá, giữ thêm. `subscribe(type, fn, 'all')` dùng `addRetroactiveListener`, nhận ngay mọi bản đang giữ; `'new'` chỉ nhận từ giờ. `query(type)` đọc bản đang giữ và ném lỗi nếu loại đó không phải `'state'`.

Arbiter vừa là lớp vừa là đối tượng dùng chung: cuối module có `Arbiter.call(Arbiter)`, chạy hàm khởi tạo trên chính hàm lớp, và mọi phương thức tĩnh `Arbiter.inform(...)` chuyển tới bản dùng chung đó. Code cũ gọi `Arbiter.inform`, code mới có thể tạo `new Arbiter()` riêng.

### BootloaderEventsManager

```js
// (rút gọn)
notify(event) {
  this.times.set(event, performanceAbsoluteNow());
  this.deps.satisfyPersistentDependency(event);
}
registerCallback(fn, events) { this.deps.registerCallback(fn, events); }
// tên sự kiện: 'bl:' + danh sách module, 't1:', 't2:', 't3:' + tên, 'beDone:' + tên ...
```

Mọi mốc tải là điều kiện bền: tài nguyên đã tải thì tải mãi. Thời điểm của từng mốc được ghi lại để đo hiệu năng.

## Bên trong: bền, thoáng qua, và thứ tự

Gọi `S` là tập điều kiện bền đã thỏa. Một callback chờ `D` có bộ đếm ban đầu `|D \ S|`. Mỗi lần một điều kiện trong `D \ S` được thỏa (bền hay thoáng qua), bộ đếm giảm 1 và điều kiện đó bị gỡ khỏi danh sách chờ của callback. Callback chạy khi bộ đếm về 0.

Ví dụ với `D = { data, click }`, `data` bền, `click` thoáng qua:

| Thứ tự | Kết quả |
| --- | --- |
| đăng ký, data, click | chạy ở click |
| đăng ký, click, data | chạy ở data: click lúc trước đã trừ bộ đếm, không cần bấm lại |
| data, đăng ký, click | đăng ký đếm 1 (chỉ click), chạy ở click |
| click, đăng ký, data | không chạy: click đã qua trước khi đăng ký, vẫn chờ click |

Dòng thứ hai cho thấy "thoáng qua" có nghĩa là "chỉ tính cho ai đang chờ lúc đó", không có nghĩa là "phải xảy ra sau cùng". Nếu cần "data rồi mới click" thì phải đăng ký callback chờ click bên trong callback chờ data.

Còn một điều về số lần chờ. Trong một lần `registerCallback`, danh sách điều kiện được bỏ trùng, nên `['a', 'b', 'a']` chỉ chờ `a` một lần; sau lần thỏa đầu, id bị xoá khỏi danh sách chờ của `a` (`n − 1 <= 0`) và lần thứ hai không trừ nữa. Nhưng `addDependenciesToExistingCallback(id, ['a'])` với một `a` mà callback đang chờ sẽ cộng thêm một lần chờ, và khi đó phải thỏa `a` hai lần (hai lần thoáng qua, vì bền thì lần sau bị bỏ qua lúc thêm). Bản viết lại coi mỗi điều kiện chỉ chờ một lần.

## Viết lại

::: spoiler `src/lib/callbackDeps.ts`: bộ đếm phụ thuộc, điều kiện bền và thoáng qua, bus có ba kiểu giữ

```ts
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
```

:::

## Đi qua code

- `DependencyManager.attach` bỏ trùng bằng `Set`, bỏ qua điều kiện bền đã thỏa và điều kiện mà callback đã chờ, rồi ghi hai chiều: điều kiện → id, và id → tập điều kiện (`waitingOn`). Chiều thứ hai là cái bản gốc không có, và cần cho `cancel`.
- `register` chạy ngay khi không còn gì để chờ, trả `null`, giống bản gốc. Lỗi trong callback đi vào `onError`, không làm dừng vòng `release`.
- `release` xoá cả danh sách chờ của điều kiện trước khi chạy callback. Callback mới đăng ký trong lúc chạy (chờ cùng điều kiện) sẽ không bị trừ nhầm bởi vòng đang chạy; với điều kiện thoáng qua, nó thấy điều kiện đã được đánh dấu tạm và chạy ngay trong `register`.
- `satisfyTransient` đánh dấu tạm, chạy `release` trong `try`, gỡ dấu trong `finally`. Bản gốc không có `finally`, nhưng callback được bọc `ErrorGuard` nên lỗi không thoát ra giữa chừng.
- `cancel` là phần thêm: gỡ id khỏi mọi danh sách chờ.
- `EventBus.inform` ghi kiểu giữ, cập nhật danh sách đang giữ theo ba quy tắc, gọi từng listener, dừng khi gặp `false` và gỡ bản vừa giữ. Sau đó mới thỏa điều kiện, như bản gốc: listener chạy trước callback chờ phụ thuộc.
- `nullSatisfies` mặc định `true`. Bản gốc coi `inform(type, null)` là "phát nhưng không tính là đã xảy ra"; tôi để mặc định ngược lại vì `null` là giá trị hợp lệ của nhiều trạng thái ("chưa chọn ai"), và để tuỳ chọn cho ai cần hành vi gốc.
- `query` ném lỗi với loại không phải `'state'`, như bản gốc: hỏi "giá trị hiện tại" của một luồng sự kiện không có nghĩa.
- `when(types, fn)` là cách gọi ngắn của `deps.register`, tương ứng `Arbiter.registerCallback`.

## Tại sao không làm cách khác?

**`Promise.all`.** Hợp với việc xảy ra đúng một lần. Không diễn tả được "mỗi lần bấm", không đăng ký trước khi Promise tồn tại, và mỗi điều kiện phải có một Promise được tạo ở đâu đó trước. Với điều kiện bền, một map `tên → Promise` tạo lười gần tương đương; điều kiện thoáng qua thì không.

**Mỗi callback tự nghe từng sự kiện và tự đếm.** Mỗi chỗ viết lại cùng một logic, và hay quên trường hợp sự kiện đã xảy ra trước khi nghe. Bộ đếm tập trung làm một lần cho tất cả.

**RxJS `combineLatest`, `zip`.** Diễn tả được mọi tổ hợp, kể cả "lần mới nhất của mỗi luồng". Đổi lại phải nghĩ bằng luồng, và cần thư viện. Bộ đếm này đơn giản hơn nhiều cho trường hợp "chờ đủ rồi chạy một lần".

**Chỉ có một kiểu giữ.** Giữ tất cả thì bộ nhớ tăng mãi với sự kiện lặp lại. Không giữ gì thì người đến muộn lỡ trạng thái. Cho người phát chọn kiểu theo ý nghĩa của sự kiện là chỗ đúng để quyết định.

## Edge case và cạm bẫy

- **Không huỷ được.** Bản gốc không có cách gỡ một callback đang chờ. Component đã gỡ khỏi trang vẫn có thể bị gọi khi điều kiện cuối cùng tới. Bản viết lại thêm `cancel`; trong React, gọi nó trong hàm dọn của effect.
- **Tên sự kiện là chuỗi toàn cục.** Hai module vô tình dùng cùng tên `'ready'` thì chờ nhầm nhau. Bản gốc đặt tiền tố (`bl:`, `t1:`), nên làm theo.
- **Điều kiện bền không quay lại được.** "Đã đăng nhập" bền thì đăng xuất không làm nó chưa thỏa. Trạng thái có thể đảo ngược nên phát kiểu `'state'` và người nghe tự đọc giá trị, không dùng làm điều kiện chờ.
- **Thứ tự listener và callback.** Listener chạy trước, callback chờ phụ thuộc chạy sau, trong cùng `inform`. Một listener trả `false` chặn listener sau nhưng **không** chặn việc thỏa điều kiện.
- **`persistent` giữ mãi.** Mỗi lần phát thêm một bản. Dùng cho thứ ít và quan trọng (danh sách module đã tải), không cho luồng sự kiện nhiều.
- **Đệ quy.** Callback phát sự kiện làm thỏa điều kiện của callback khác, rồi callback đó lại phát... Không có giới hạn độ sâu. Với một đồ thị phụ thuộc có chu trình thì không bao giờ chạy (bộ đếm không về 0), không có lỗi báo.

## Dùng trong dự án

```ts
import { EventBus } from './callbackDeps';

export const bus = new EventBus({ onError: (e) => reportError(e) });

// Mốc khởi động: bền
auth.ready.then((user) => bus.inform('app:user', user, 'state'));
config.load().then((c) => bus.inform('app:config', c, 'persistent'));

// Ở bất cứ module nào, tải sớm hay muộn
const id = bus.when(['app:user', 'app:config'], () => mountFeed());

// Trạng thái có thể đổi: người nghe nhận ngay giá trị hiện tại
const off = bus.subscribe('app:theme', (_t, theme) => applyTheme(theme as string));

// Trong React
useEffect(() => {
  const id = bus.when(['app:user', 'app:config'], () => setReady(true));
  return () => {
    if (id !== null) bus.deps.cancel(id);
  };
}, []);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { DependencyManager, EventBus } from './callbackDeps';

describe('DependencyManager', () => {
  it('điều kiện bền và thoáng qua', () => {
    const m = new DependencyManager();
    const log: string[] = [];
    m.register(() => log.push('ab'), ['a', 'b', 'a']);
    m.satisfyTransient('a');
    m.satisfyTransient('a');
    expect(log).toEqual([]);
    m.register(() => log.push('a-muộn'), ['a']);
    m.satisfyPersistent('b');
    expect(log).toEqual(['ab']);
    m.satisfyTransient('a');
    expect(log).toEqual(['ab', 'a-muộn']);
    expect(m.register(() => log.push('b-ngay'), ['b'])).toBeNull();
    expect(log.at(-1)).toBe('b-ngay');
  });

  it('đăng ký bên trong lúc phát điều kiện thoáng qua thì chạy ngay', () => {
    const m = new DependencyManager();
    const log: string[] = [];
    m.register(() => m.register(() => log.push('lồng'), ['t']), ['t']);
    m.satisfyTransient('t');
    expect(log).toEqual(['lồng']);
    expect(m.isSatisfied('t')).toBe(false);
  });

  it('thêm điều kiện, huỷ, và lỗi không chặn callback khác', () => {
    const errors: unknown[] = [];
    const m = new DependencyManager((e) => errors.push(e));
    const log: string[] = [];
    const id = m.register(() => log.push('y'), ['y'])!;
    m.addDependencies(id, ['z']);
    m.satisfyPersistent('y');
    expect(log).toEqual([]);
    m.satisfyPersistent('z');
    expect(log).toEqual(['y']);
    const x = m.register(() => log.push('x'), ['x'])!;
    m.cancel(x);
    m.register(() => {
      throw new Error('hỏng');
    }, ['x']);
    m.register(() => log.push('x2'), ['x']);
    m.satisfyPersistent('x');
    expect(log).toEqual(['y', 'x2']);
    expect(errors.length).toBe(1);
  });
});

describe('EventBus', () => {
  it('ba kiểu giữ', () => {
    const bus = new EventBus();
    bus.inform('user', 1, 'state');
    bus.inform('user', 2, 'state');
    const got: unknown[] = [];
    bus.subscribe('user', (_t, d) => got.push(d));
    expect(got).toEqual([2]);
    expect(bus.query('user')).toBe(2);
    bus.inform('log', 1, 'persistent');
    bus.inform('log', 2, 'persistent');
    expect(bus.heldCount('log')).toBe(2);
    bus.inform('click', 'c');
    expect(bus.heldCount('click')).toBe(0);
    expect(() => bus.query('log')).toThrow();
  });

  it('listener trả false chặn listener sau và thôi giữ', () => {
    const bus = new EventBus();
    const order: string[] = [];
    bus.subscribe('s', () => {
      order.push('1');
      return false;
    });
    bus.subscribe('s', () => order.push('2'));
    bus.inform('s', 'v', 'persistent');
    expect(order).toEqual(['1']);
    expect(bus.heldCount('s')).toBe(0);
  });

  it('null không thỏa điều kiện khi bật hành vi gốc', () => {
    const strict = new EventBus({ nullSatisfies: false });
    let ran = 0;
    strict.when(['k'], () => ran++);
    strict.inform('k', null, 'state');
    expect(ran).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Promise.all`, `Promise.withResolvers`.** Đủ cho điều kiện xảy ra một lần; tạo một map tên → Promise là cách gần nhất với điều kiện bền.
- **RxJS (`combineLatest`, `BehaviorSubject`, `ReplaySubject`).** `BehaviorSubject` là kiểu `'state'`, `ReplaySubject` là `'persistent'`, `Subject` là `'event'`. Ba kiểu giữ của Arbiter có tên khác nhưng cùng ý.
- **`EventTarget` của DOM.** Không giữ sự kiện, không có "chờ nhiều sự kiện". Với sự kiện của trình duyệt, `{ once: true }` cùng `AbortSignal` cho dọn dẹp gọn.
- **jQuery `$.Deferred`, `$.when`.** Cùng thời với Arbiter, giải bài toán điều kiện xảy ra một lần.
- Trong series: [#36 EventHolder và sticky event](/blogs/facebook-ui-utility-hooks), [#179 TimeSlice](/blogs/facebook-timeslice-async-context), [#28 bootloader và bitmap tài nguyên](/blogs/facebook-bootloader-bitmap-consistency), [#136 sự kiện giữa các tab](/blogs/facebook-cross-tab-events).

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
- **#193 Chạy hàm khi đủ nhiều sự kiện** (bài này)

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




