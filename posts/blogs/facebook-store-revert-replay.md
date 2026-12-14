---
title: 'Học từ Facebook #183: Store chỉ chạy khi action liên quan, và nút quay về quá khứ có hàng đợi phát lại'
description: 'DataAtomBase là bộ điều phối của tầng dữ liệu "Laminar" trong Ads Manager. Mỗi store đăng ký kèm danh sách action nó nghe nên một dispatch chỉ gọi đúng các store đó, store phụ thuộc được kéo vào theo bao đóng, lỗi trong một store không làm hỏng cả lượt. Nó còn có chức năng cho công cụ gỡ lỗi: quay state về một bản ghi cũ, tạm dừng mọi action mới vào hàng đợi, rồi chọn giữ bản cũ hoặc quay về hiện tại và phát lại. Bài này đọc nó và viết lại gọn trong 200 dòng.'
date: '2026-12-14T07:10'
series: facebook
seriesOrder: 183
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-store-revert-replay.png
tags: ['facebook', 'flux', 'state-management', 'devtools', 'architecture']
---

Flux cổ điển gửi mọi action tới mọi store. Với vài chục store thì không sao. Ads Manager có hàng trăm store, mỗi thao tác của người dùng (đổi ngân sách một quảng cáo, mở một tab) tạo một action, và hầu hết store không quan tâm tới hầu hết action. Gọi tất cả là lãng phí, và khi một store ném lỗi, cả lượt dispatch dừng lại giữa chừng.

`DataAtomBase` trong `99.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) là cách Ads Manager giải quyết: mỗi store khai báo action nó nghe, bộ điều phối giữ một chỉ mục từ loại action sang store, và các store phụ thuộc nhau được kéo vào theo bao đóng. Kèm theo là một tính năng hiếm thấy ngoài Redux DevTools: quay state về một thời điểm cũ trong lúc ứng dụng vẫn chạy, giữ các action mới trong hàng đợi để phát lại sau. Bài này đọc phần đó và viết lại thành một store nhỏ có thể dùng độc lập.

> [!TIP]
> **Tóm tắt**
> - `register(callback, name, store)`: nếu store khai báo `getActionTypes()`, callback được ghi vào `byType[type][token]`; không khai báo thì vào danh sách "nghe mọi action".
> - Store khai báo `__getDependencyStores()` thì bộ điều phối ghi lại quan hệ ngược "ai phụ thuộc ai". Lúc dispatch, tập store được gọi được mở rộng **đệ quy** qua quan hệ đó.
> - Mỗi callback chạy trong `__invokeCallback`: bắt lỗi, ghi log kèm tên store và loại action, rồi đi tiếp. Khi chạy test thì không bắt, để lỗi hiện ra.
> - Mỗi dispatch ghi một bản chụp (số thứ tự, action, store đã chạy, state sau) cho công cụ gỡ lỗi.
> - `revert(state, keys)` bật cờ tạm dừng: action mới **xếp hàng** thay vì chạy. `commitRevert` giữ state cũ và bỏ hàng đợi; `undoRevert` đưa state về hiện tại rồi phát lại hàng đợi theo thứ tự.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/revert-replay" title="Demo revert-replay" loading="lazy" style="height: 800px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/revert-replay" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/revertableStore.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/revertableStore.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có năm store: `ads` nghe các action về quảng cáo, `total` phụ thuộc `ads`, `warning` phụ thuộc `total`, `tab` nghe action đổi tab, và `audit` luôn ném lỗi. Bấm "+100" để thấy log ghi `chạy [ads, total, warning]`; bấm "Đổi tab" để thấy chỉ `tab` chạy. Bấm "Action làm một store lỗi": log báo lỗi trong `audit`, nhưng các store khác vẫn chạy xong. Bấm một dòng trong lịch sử để quay về state lúc đó, thử thêm vài thao tác (chúng xếp hàng), rồi chọn "Quay về hiện tại và phát lại" hoặc "Giữ bản cũ".

## Facebook làm thế nào?

### Chỉ mục theo loại action

Lúc đăng ký, callback được bọc trong `__invokeCallback` rồi đặt vào một trong hai chỗ, tuỳ store có khai báo loại action hay không:

```js
// (rút gọn)
register(callback, name, store, debugName) {
  var token = this.newToken(name);   // "ads", trùng thì "ads_1"
  var invoke = this.__invokeCallback.bind(this, token, callback);
  var types = store.getActionTypes();
  if (Array.isArray(types)) {
    types.forEach(t => {
      this.byType[t] || (this.byType[t] = {});
      this.byType[t][token] = invoke;
    });
    this.tokenTypes[token] = types;
  } else {
    this.listenAll[token] = invoke;
  }
  this.registerStoreDependencies(store, token);
  this.callbacks[token] = invoke;
  this.names[token] = debugName;
  return token;
}
```

Token là chính tên store; nếu tên đó đã có thì thêm hậu tố số tăng dần (`ads_1`, `ads_2`…), không có tên thì là `ID_N`. Hai store cùng tên vẫn có token riêng. `unregister` gỡ token khỏi đúng những danh sách loại action đã ghi trong `tokenTypes`, không phải quét cả chỉ mục.

### Bao đóng phụ thuộc

Store nào khai báo `__getDependencyStores()` thì bộ điều phối ghi quan hệ ngược: với mỗi store được phụ thuộc, một tập các token phụ thuộc nó.

```js
// (rút gọn)
registerDependency(dependent, dependency) {
  this.dependents[dependency] == null && (this.dependents[dependency] = new Set());
  this.dependents[dependency].add(dependent);
}
```

Lúc dispatch (ở nhánh dữ liệu mới, không phải nhánh Flux cũ), sau khi gom các store nghe trực tiếp loại action, bộ điều phối đi đệ quy qua quan hệ này để kéo thêm mọi store phụ thuộc trực tiếp hoặc gián tiếp:

```js
// (rút gọn)
closure(map, tokens) {
  for (var t of tokens) {
    var deps = this.dependents[t];
    if (deps) {
      for (var d of deps) map.has(d) || map.set(d, this.callbacks[d]);
      this.closure(map, deps);
    }
  }
}
```

Lưu ý dòng `this.closure(map, deps)` chạy cả khi mọi phần tử của `deps` đã có trong `map`. Với đồ thị phụ thuộc có vòng, hàm này không dừng. Tôi đoán vòng phụ thuộc giữa các store bị chặn ở chỗ khác (Flux cổ điển báo lỗi khi `waitFor` vòng), nhưng hàm này tự nó không phòng.

Thứ tự chạy được giao cho `AdsDispatchCycle`, một bộ chạy kiểu Flux Dispatcher: store gọi `waitFor(tokens)` bên trong callback để buộc các store kia chạy trước.

### Bắt lỗi theo từng store

```js
// (rút gọn)
__invokeCallback(token, callback, payload) {
  if (this.__catchErrors)
    try { callback(payload); }
    catch (err) {
      var store = this.names[token] ?? token;
      var action = payload && payload.action && payload.action.type;
      FBLogger("laminar").catching(err)
        .warn("Error in DataAtom callback (Store: %s, Action: %s)", store, action);
    }
  else callback(payload);
}
```

`__catchErrors` mặc định là `typeof jest === "undefined"`: trên môi trường thật thì nuốt lỗi và ghi log có ngữ cảnh, trong test thì để lỗi bay ra cho test hỏng.

### Bản chụp cho công cụ gỡ lỗi

Sau mỗi dispatch, nếu có công cụ gỡ lỗi gắn vào (`this.$16`, tôi gọi là `debugger`), bộ điều phối dựng một bản ghi: action, danh sách store đã đổi, state mới, số thứ tự, đồ thị "reducer nào kích hoạt reducer nào", và cả `new Error().stack` để biết action được gửi từ đâu. Bản ghi này được đẩy vào hàng đợi của công cụ gỡ lỗi để hiển thị thành dòng thời gian.

### Quay về quá khứ

Ba hàm ngắn đi cùng nhau:

```js
// (rút gọn)
revert(state, keys) {
  this.debugger && this.debugger.setPauseActionDispatches(true);
  // mỗi key: state mới = state[key] nếu có, không có thì xoá key
  runCycle(keys.map(k => setOrDelete(k, state)), { type: "ADS_DATA_ATOM.REVERT", data: state });
}
commitRevert() {
  this.debugger.setPauseActionDispatches(false);
  this.debugger.clearActionDispatchQueue();
}
undoRevert(current) {
  var keys = Object.keys(current).filter(k => current[k] !== this.state[k]);
  this.revert(current, keys);
  this.debugger.setPauseActionDispatches(false);
  while (!queueEmpty() && !paused()) this.dispatch.apply(this, dequeue());
}
```

Và đầu hàm `dispatch`:

```js
// (rút gọn)
dispatch(payload, options) {
  if (this.debugger && this.debugger.getPauseActionDispatches()) {
    this.debugger.enqueueActionToDispatch(payload, options);
    return;
  }
  // ...
}
```

Khi đang xem state cũ, ứng dụng vẫn chạy: request trả về, người dùng bấm nút, timer chạy. Thay vì để các action đó ghi đè lên state đang xem (làm hỏng việc gỡ lỗi), hoặc vứt chúng đi (làm state thật mất dữ liệu), bộ điều phối giữ chúng lại. Người gỡ lỗi chọn: chấp nhận state cũ (bỏ hàng đợi) hoặc quay về và phát lại như chưa có gì xảy ra.

`revert` cũng là một lượt dispatch thật với một action đặc biệt, nên mọi thứ lắng nghe store (component, container) được cập nhật như bình thường.

## Bên trong: vì sao phát lại là đúng

Phát lại hàng đợi sau khi đưa state về hiện tại cho ra đúng state mà ứng dụng sẽ có nếu không ai bấm "quay về", với điều kiện reducer là hàm thuần của (state, action). Đây là tính chất mà Flux và Redux xây dựng quanh: state = fold(reducer, initial, actions). Đưa state về điểm S rồi áp các action a₁…aₙ theo đúng thứ tự cho cùng kết quả với việc áp chúng ngay lúc đến.

Điều kiện đó dễ bị phá. Reducer đọc `Date.now()`, sinh id ngẫu nhiên, hay đọc một biến toàn cục sẽ cho kết quả khác khi phát lại. Action được tạo từ state (ví dụ "tăng bộ đếm lên giá trị hiện tại + 1" thay vì "tăng 1") sẽ mang giá trị tính từ state cũ đang xem. Đây là lý do action nên mô tả **điều đã xảy ra** chứ không phải **state mới**.

Còn một điểm tinh tế trong `undoRevert` của bản gốc: nó so sánh từng key của state hiện tại với state đang xem và chỉ revert những key khác nhau, nên các store không bị đụng tới không phát sự kiện thay đổi thừa.

## Viết lại

::: spoiler `src/lib/revertableStore.ts`: chỉ mục theo action, bao đóng phụ thuộc, thứ tự topo, bắt lỗi theo store, revert có hàng đợi

```ts
/**
 * Viết lại ý tưởng của `DataAtomBase` (Ads Manager, bộ điều phối "Laminar"):
 * - mỗi store đăng ký kèm danh sách action nó nghe, dispatch chỉ gọi đúng các store đó;
 * - store phụ thuộc store khác (deps) được kéo vào theo bao đóng: A đổi thì B (phụ thuộc A) chạy lại;
 * - store chạy theo thứ tự phụ thuộc, lỗi trong một store bị bắt và ghi kèm tên store + action;
 * - mỗi lần dispatch chụp một bản ghi (số thứ tự, action, state sau) cho công cụ gỡ lỗi;
 * - "du hành thời gian": revert về một bản ghi cũ thì TẠM DỪNG dispatch, action mới xếp hàng;
 *   commitRevert giữ trạng thái cũ và bỏ hàng đợi, undoRevert quay về hiện tại và phát lại hàng đợi.
 * Khác bản gốc: thứ tự chạy tính bằng sắp xếp topo (bản gốc dùng waitFor trong từng callback),
 * không có reducer kiểu Flux cũ, không gom cập nhật React.
 */

export interface Action {
  type: string;
  [k: string]: unknown;
}

export type State = Record<string, unknown>;

export interface StoreSpec<S = unknown> {
  name: string;
  initial: S;
  /** Action store này nghe. Bỏ trống: nghe mọi action. */
  actions?: string[];
  /** Store đọc state của các store khác: chạy sau chúng, và chạy lại khi chúng đổi. */
  deps?: string[];
  reduce(state: S, action: Action, all: State): S;
}

export interface Snapshot {
  seq: number;
  action: Action;
  ran: string[];
  changed: string[];
  state: State;
}

export interface RevertableStore {
  register<S>(spec: StoreSpec<S>): void;
  unregister(name: string): void;
  dispatch(action: Action): void;
  getState(): State;
  history(): readonly Snapshot[];
  isPaused(): boolean;
  queued(): readonly Action[];
  revert(to: State): void;
  commitRevert(): void;
  undoRevert(): void;
  subscribe(fn: (state: State, reason: 'dispatch' | 'revert' | 'undo') => void): () => void;
}

export interface RevertableOptions {
  historyLimit?: number;
  onError?(err: unknown, store: string, action: string): void;
}

export function createRevertableStore(opts: RevertableOptions = {}): RevertableStore {
  const specs = new Map<string, StoreSpec<any>>();
  const byAction = new Map<string, Set<string>>();
  const listenAll = new Set<string>();
  const dependents = new Map<string, Set<string>>();
  let state: State = {};
  let seq = 0;
  let paused = false;
  let liveState: State | null = null;
  const queue: Action[] = [];
  const log: Snapshot[] = [];
  const subs = new Set<(s: State, r: 'dispatch' | 'revert' | 'undo') => void>();
  const limit = opts.historyLimit ?? 50;

  const emit = (r: 'dispatch' | 'revert' | 'undo') => subs.forEach((f) => f(state, r));

  /** Store phụ thuộc trực tiếp hoặc gián tiếp vào các store trong `seed`. */
  function closure(seed: Iterable<string>): Set<string> {
    const out = new Set(seed);
    const stack = [...out];
    while (stack.length) {
      const s = stack.pop()!;
      for (const d of dependents.get(s) ?? []) {
        if (!out.has(d)) {
          out.add(d);
          stack.push(d);
        }
      }
    }
    return out;
  }

  /** Sắp topo: deps chạy trước. Vòng phụ thuộc → ném lỗi ngay khi dispatch. */
  function order(names: Set<string>): string[] {
    const done = new Set<string>();
    const visiting = new Set<string>();
    const res: string[] = [];
    const visit = (n: string) => {
      if (done.has(n)) return;
      if (visiting.has(n)) throw new Error(`vòng phụ thuộc tại store "${n}"`);
      visiting.add(n);
      for (const d of specs.get(n)?.deps ?? []) if (names.has(d)) visit(d);
      visiting.delete(n);
      done.add(n);
      res.push(n);
    };
    [...names].sort().forEach(visit);
    return res;
  }

  function run(action: Action): void {
    const direct = new Set<string>(listenAll);
    for (const n of byAction.get(action.type) ?? []) direct.add(n);
    const targets = closure(direct);
    const next: State = { ...state };
    const changed = new Set<string>();
    const ran: string[] = [];
    for (const name of order(targets)) {
      const spec = specs.get(name);
      if (!spec) continue;
      const isDirect = direct.has(name);
      const depChanged = (spec.deps ?? []).some((d) => changed.has(d));
      // store chỉ được kéo vào vì phụ thuộc: bỏ qua nếu không dep nào thực sự đổi
      if (!isDirect && !depChanged) continue;
      ran.push(name);
      try {
        const v = spec.reduce(next[name], action, next);
        if (!Object.is(v, next[name])) {
          next[name] = v;
          changed.add(name);
        }
      } catch (err) {
        opts.onError?.(err, name, action.type);
      }
    }
    state = next;
    log.push({ seq: ++seq, action, ran, changed: [...changed], state });
    if (log.length > limit) log.shift();
  }

  return {
    register(spec) {
      if (specs.has(spec.name)) throw new Error(`store "${spec.name}" đã đăng ký`);
      specs.set(spec.name, spec);
      if (spec.actions) {
        for (const a of spec.actions) {
          let s = byAction.get(a);
          if (!s) byAction.set(a, (s = new Set()));
          s.add(spec.name);
        }
      } else listenAll.add(spec.name);
      for (const d of spec.deps ?? []) {
        let s = dependents.get(d);
        if (!s) dependents.set(d, (s = new Set()));
        s.add(spec.name);
      }
      state = { ...state, [spec.name]: spec.initial };
    },
    unregister(name) {
      const spec = specs.get(name);
      if (!spec) return;
      specs.delete(name);
      listenAll.delete(name);
      for (const a of spec.actions ?? []) byAction.get(a)?.delete(name);
      for (const d of spec.deps ?? []) dependents.get(d)?.delete(name);
      const { [name]: _gone, ...rest } = state;
      state = rest;
    },
    dispatch(action) {
      if (paused) {
        queue.push(action);
        return;
      }
      run(action);
      emit('dispatch');
    },
    getState: () => state,
    history: () => log,
    isPaused: () => paused,
    queued: () => queue,
    revert(to) {
      if (!paused) liveState = state;
      paused = true;
      // khoá không có trong bản ghi cũ thì xoá đi (store đăng ký sau thời điểm đó)
      const next: State = {};
      for (const k of Object.keys(state)) if (Object.prototype.hasOwnProperty.call(to, k)) next[k] = to[k];
      state = next;
      emit('revert');
    },
    commitRevert() {
      if (!paused) return;
      paused = false;
      liveState = null;
      queue.length = 0;
    },
    undoRevert() {
      if (!paused || !liveState) return;
      state = liveState;
      liveState = null;
      paused = false;
      emit('undo');
      // phát lại theo đúng thứ tự đã xếp; dispatch trong lúc phát lại cũng xếp sau
      while (queue.length && !paused) {
        run(queue.shift()!);
        emit('dispatch');
      }
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
```

:::

## Đi qua code

- `byAction` và `listenAll` là hai chỉ mục của bản gốc. `dependents` là quan hệ ngược.
- `closure(seed)` dùng một ngăn xếp và tập đã thăm thay cho đệ quy, nên dừng được cả khi có vòng.
- `order(names)` sắp topo theo `deps` thay cho `waitFor`. Vòng phụ thuộc ném lỗi rõ ràng ngay lúc dispatch. Sắp `[...names].sort()` trước để thứ tự giữa các store không liên quan ổn định, không phụ thuộc thứ tự đăng ký.
- Trong `run`, store chỉ được kéo vào vì phụ thuộc (không nghe action này) sẽ bị **bỏ qua nếu không dep nào thực sự đổi**. Bản gốc gọi mọi store trong bao đóng; nhờ `hasChangedInDispatchCycle` mà store có thể tự kiểm tra, nhưng phải tự nhớ làm.
- Reducer nhận `next` (state đang được cập nhật trong lượt) làm tham số thứ ba, nên `total` đọc được `ads` mới. So sánh bằng `Object.is` để xác định "đổi".
- `onError` thay cho `FBLogger`, nhận cả tên store và loại action như log của bản gốc.
- `log` là lịch sử có giới hạn, mỗi bản ghi có `ran` và `changed`, đủ để dựng dòng thời gian trong công cụ gỡ lỗi.
- `revert(to)` lưu `liveState` ở lần revert đầu tiên. Bản gốc nhận state hiện tại làm tham số của `undoRevert`, tức là công cụ gỡ lỗi phải tự giữ nó; bản viết lại giữ hộ.
- `undoRevert` phát lại bằng `run` trực tiếp trong vòng `while`, giống vòng lặp của bản gốc.

## Tại sao không làm cách khác?

**Gửi mọi action tới mọi store, store tự `switch` bỏ qua.** Là Flux cổ điển và Redux `combineReducers`. Đơn giản, nhưng chi phí tỉ lệ với (số store × số action), và mọi store đều chạy kể cả khi chỉ có một store cần. Với vài chục reducer thì không đáng kể; với hàng trăm, kèm việc tính toán dẫn xuất, thì đáng.

**Selector có memo thay cho store phụ thuộc.** `total` và `warning` hoàn toàn có thể là selector (`reselect`), chỉ tính khi được đọc. Đó thường là lựa chọn tốt hơn. Store phụ thuộc có lý khi giá trị dẫn xuất đắt và cần sẵn ngay khi có người đọc, hoặc khi chính nó cần nghe thêm action riêng.

**Quay về quá khứ bằng cách thay hẳn state, không tạm dừng.** Action mới sẽ áp lên state cũ và tạo ra một nhánh lịch sử không bao giờ tồn tại. Redux DevTools giải quyết bằng cách tính lại state từ đầu với các action bị "bỏ qua" (skip) hoặc "nhảy tới" (jump); bộ điều phối này chọn cách rẻ hơn: không tính lại gì cả, chỉ giữ hàng đợi.

**Ghi lại toàn bộ action và tính lại state từ đầu khi cần.** Chính xác nhất, nhưng cần reducer thuần tuyệt đối và tốn thời gian tỉ lệ với độ dài lịch sử. Lưu bản chụp state sau mỗi action đổi lấy bộ nhớ (với state bất biến, các bản chụp chia sẻ phần không đổi).

## Edge case và cạm bẫy

- **Reducer không thuần.** Phát lại cho kết quả khác nếu reducer đọc thời gian hay số ngẫu nhiên. Đưa giá trị đó vào action lúc tạo.
- **Hiệu ứng phụ trong lúc tạm dừng.** Middleware gọi API khi thấy action sẽ không chạy cho tới khi phát lại, hoặc không bao giờ chạy nếu chọn "giữ bản cũ". Với công cụ gỡ lỗi thì chấp nhận được; đừng dùng cơ chế này cho logic sản phẩm.
- **Store đăng ký sau thời điểm được revert.** Bản chụp cũ không có key của store đó. Bản gốc xoá key (`delete state[key]`); bản viết lại cũng vậy. Store đó sẽ đọc `undefined` cho tới khi quay về hiện tại; component đọc nó phải chịu được.
- **Lịch sử tốn bộ nhớ.** Mỗi bản chụp giữ tham chiếu tới state lúc đó. Với state lớn có cập nhật bất biến thì phần lớn được chia sẻ, nhưng vẫn nên giới hạn (`historyLimit`).
- **Nuốt lỗi.** Bắt lỗi theo store giữ cho ứng dụng chạy, nhưng state của store lỗi giữ giá trị cũ trong khi các store khác đã đổi, tức là state không còn nhất quán. Cần cảnh báo đủ to (log, đếm lỗi) để không bị lờ đi; bản gốc tắt bắt lỗi trong test vì lý do này.
- **Vòng phụ thuộc.** `A` phụ thuộc `B` và `B` phụ thuộc `A`. Bản viết lại báo lỗi; bản gốc dựa vào `AdsDispatchCycle` để phát hiện khi `waitFor`.

## Dùng trong dự án

```ts
import { createRevertableStore } from './revertableStore';

type Item = { id: string; done: boolean };

export const store = createRevertableStore({
  historyLimit: 100,
  onError: (err, s, a) => console.error(`[store ${s}] lỗi khi xử lý ${a}`, err),
});

store.register<Item[]>({
  name: 'todos',
  initial: [],
  actions: ['todo/add', 'todo/toggle'],
  reduce: (s, a) =>
    a.type === 'todo/add' ? [...s, { id: String(a.id), done: false }] : s.map((t) => (t.id === a.id ? { ...t, done: !t.done } : t)),
});

store.register<number>({
  name: 'remaining',
  initial: 0,
  actions: [],
  deps: ['todos'],
  reduce: (_s, _a, all) => (all.todos as Item[]).filter((t) => !t.done).length,
});

// React
export function useStoreState() {
  return useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => store.getState(),
  );
}

// Bảng gỡ lỗi chỉ bật ở môi trường dev
if (import.meta.env.DEV) {
  (window as any).__timeTravel = {
    list: () => store.history().map((h) => `${h.seq} ${h.action.type}`),
    goto: (seq: number) => {
      const h = store.history().find((x) => x.seq === seq);
      if (h) store.revert(h.state);
    },
    back: () => store.undoRevert(),
    keep: () => store.commitRevert(),
  };
}
```

Lưu ý `getState()` trả về cùng một object cho tới lần dispatch tiếp theo, đúng yêu cầu của `useSyncExternalStore`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createRevertableStore } from './revertableStore';

function setup() {
  const errors: string[] = [];
  const st = createRevertableStore({ onError: (_e, s, a) => errors.push(`${s}:${a}`) });
  st.register<string[]>({ name: 'items', initial: [], actions: ['add'], reduce: (s, a) => [...s, String(a.item)] });
  st.register<number>({ name: 'count', initial: 0, actions: [], deps: ['items'], reduce: (_s, _a, all) => (all.items as string[]).length });
  st.register<string>({ name: 'theme', initial: 'light', actions: ['theme'], reduce: (_s, a) => String(a.v) });
  return { st, errors };
}

describe('createRevertableStore', () => {
  it('chỉ chạy store nghe action và store phụ thuộc', () => {
    const { st } = setup();
    st.dispatch({ type: 'add', item: 'a' });
    expect(st.history().at(-1)!.ran).toEqual(['items', 'count']);
    st.dispatch({ type: 'theme', v: 'dark' });
    expect(st.history().at(-1)!.ran).toEqual(['theme']);
    expect(st.getState().count).toBe(1);
  });

  it('lỗi trong một store không chặn store khác', () => {
    const { st, errors } = setup();
    st.register({ name: 'bad', initial: 0, actions: ['add'], reduce: () => { throw new Error('x'); } });
    st.dispatch({ type: 'add', item: 'a' });
    expect(errors).toEqual(['bad:add']);
    expect(st.getState().count).toBe(1);
  });

  it('revert xếp hàng action mới, undoRevert phát lại', () => {
    const { st } = setup();
    st.dispatch({ type: 'add', item: 'a' });
    st.dispatch({ type: 'add', item: 'b' });
    st.revert(st.history()[0]!.state);
    expect(st.getState().count).toBe(1);
    st.dispatch({ type: 'add', item: 'c' });
    expect(st.queued()).toHaveLength(1);
    expect(st.getState().count).toBe(1);
    st.undoRevert();
    expect(st.getState().count).toBe(3);
    expect(st.isPaused()).toBe(false);
  });

  it('commitRevert giữ bản cũ và bỏ hàng đợi', () => {
    const { st } = setup();
    st.dispatch({ type: 'add', item: 'a' });
    st.dispatch({ type: 'add', item: 'b' });
    st.revert(st.history()[0]!.state);
    st.dispatch({ type: 'add', item: 'z' });
    st.commitRevert();
    expect(st.getState().count).toBe(1);
    expect(st.queued()).toHaveLength(0);
    st.dispatch({ type: 'add', item: 'c' });
    expect(st.getState().items).toEqual(['a', 'c']);
  });

  it('báo vòng phụ thuộc', () => {
    const st = createRevertableStore();
    st.register({ name: 'a', initial: 0, actions: ['x'], deps: ['b'], reduce: (s) => s + 1 });
    st.register({ name: 'b', initial: 0, actions: ['x'], deps: ['a'], reduce: (s) => s + 1 });
    expect(() => st.dispatch({ type: 'x' })).toThrow(/vòng phụ thuộc/);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Redux DevTools**: lưu toàn bộ action, cho phép bỏ qua (skip), nhảy tới (jump), tính lại state từ đầu. Mạnh hơn nhưng cần reducer thuần tuyệt đối. Tính năng "lock changes" của nó gần với cờ tạm dừng ở đây.
- **Flux Dispatcher (facebook/flux)**: gửi mọi action tới mọi store, thứ tự bằng `waitFor`. `DataAtomBase` giữ API `waitFor` nhưng thêm chỉ mục theo loại action.
- **Zustand, Jotai, Recoil**: không có khái niệm "action tới store", mỗi atom hay slice tự cập nhật; giá trị dẫn xuất là selector hay atom dẫn xuất, tự theo dõi phụ thuộc.
- **MobX, Signals (Preact, Solid, TC39 proposal)**: theo dõi phụ thuộc tự động ở mức đọc giá trị, không cần khai báo `deps`; tính lại có thứ tự topo sẵn.
- Trong series: [#81 Flux dispatch đệm qua proxy](/blogs/facebook-flux-dispatch-buffered-proxy), [#91 Middleware profiler kiểm tra memo](/blogs/facebook-profiler-middleware-memo-check), [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings), [#88 Store lạc quan của Relay](/blogs/facebook-relay-optimistic-store), [#125 Chặn bão log](/blogs/facebook-log-suppressor).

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
- **#183 Store có lịch sử, quay lui và phát lại** (bài này)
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




