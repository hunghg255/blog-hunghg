---
title: 'Học từ Facebook #202: Kho dữ liệu theo khoá "chạy khi có đủ", và bộ tải gom mọi id còn thiếu vào một yêu cầu'
description: 'Mười ô chat cùng cần tên và ảnh của người trong luồng. Mỗi ô tự gọi API thì mười yêu cầu trùng nhau. KeyedCallbackManager của facebook.com cho mỗi ô đăng ký "chạy hàm này khi có đủ các id này"; BaseAsyncLoader gom id còn thiếu của mọi đăng ký trong cùng một lượt vào một yêu cầu. Bài này đọc ba lớp, chỉ ra chỗ đăng ký bị bỏ lặng lẽ và viết lại.'
date: '2026-12-14T10:20'
series: facebook
seriesOrder: 202
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-keyed-callback-manager.png
tags: ['facebook', 'batching', 'cache', 'data-loading', 'javascript']
---

Danh sách chat, ô chat đang mở, thông báo, ô tìm kiếm: cùng lúc có nhiều chỗ cần hồ sơ ngắn (tên, ảnh) của cùng những người. Hồ sơ có thể đã có sẵn (máy chủ đẩy xuống lúc tải trang), có thể đang được tải bởi chỗ khác, hoặc chưa ai hỏi tới.

facebook.com xử lý bằng ba lớp nhỏ (trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)). `CallbackManagerController` giữ danh sách "hàm chờ điều kiện". `KeyedCallbackManager` đặt điều kiện là "kho có đủ các khoá này". `BaseAsyncLoader` thêm phần tải: id còn thiếu được gom lại và hỏi máy chủ trong một yêu cầu. `ShortProfiles`, nơi lấy hồ sơ cho chat, dựng trên lớp cuối với kiểu dữ liệu `"profiles"`.

> [!TIP]
> **Tóm tắt**
> - `executeOrEnqueue(keys, fn)`: nếu kho đủ thì chạy `fn` ngay và trả 0, chưa đủ thì cất vào mảng và trả chỉ số làm id. Ô 0 của mảng để trống, nên id 0 luôn nghĩa là "đã chạy".
> - Mỗi lần kho thêm dữ liệu, chỉ duyệt danh sách đang chờ. Danh sách được thay bằng mảng mới **trước** khi duyệt, và các hàm chỉ được gọi **sau** khi duyệt xong.
> - `undefined` là "chưa có", `null` là một giá trị (ví dụ "không tìm thấy").
> - Bộ tải: các lần `get` trong cùng một lượt chạy được gom lại sau `setTimeout(0)`; mọi khoá còn thiếu thành một yêu cầu; chỉ một yêu cầu bay cùng lúc.
> - Bản gốc bỏ lặng lẽ đăng ký khi yêu cầu lỗi, hoặc khi máy chủ không trả một khoá. Bản viết lại ghi `null` cho khoá vắng và báo lỗi cho người đăng ký.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/keyed-callbacks" title="Demo keyed-callbacks" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/keyed-callbacks" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/keyedCallbacks.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/keyedCallbacks.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm nhanh vài luồng chat. Mỗi luồng cần hồ sơ của vài id, có id trùng giữa các luồng. Log cho thấy các id còn thiếu được gom vào một yêu cầu (máy chủ giả trả lời sau 700 ms), và luồng nào có đủ hồ sơ trong kho thì mở ngay không chờ. Bấm tiếp trong lúc yêu cầu đầu đang bay: id mới đi ở yêu cầu kế tiếp, id đang tải không bị hỏi lại. "Máy chủ đẩy sẵn id 5" thêm dữ liệu từ bên ngoài, luồng nào đang chờ id 5 sẽ chạy. Bật "Yêu cầu tới bị lỗi" để thấy đăng ký được báo lỗi thay vì chờ mãi.

## Facebook làm thế nào?

### Danh sách hàm chờ

```js
// CallbackManagerController (rút gọn, đổi tên)
class CallbackManagerController {
  constructor(isReady) { this.waiting = []; this.requests = [undefined]; this.isReady = isReady; }

  executeOrEnqueue(request, fn, options = {}) {
    var args = this.isReady(request, options);
    if (args) { ErrorGuard.applyWithGuard(fn, { ids: request }, args); return 0; }
    this.requests.push({ fn, request, options });
    var id = this.requests.length - 1;
    this.waiting.push(id);
    return id;
  }
  unsubscribe(id) { delete this.requests[id]; }
  reset() { this.requests = []; }

  runPossibleCallbacks(extra) {
    var list = this.waiting, ready = [];
    this.waiting = [];
    list.forEach((id) => {
      var r = this.requests[id];
      if (!r) return;
      var args = this.isReady(r.request, { ...r.options, ...extra });
      args ? ready.push({ args, id }) : this.waiting.push(id);
    });
    ready.forEach(({ args, id }) => {
      var r = this.requests[id];
      if (!r) return;
      delete this.requests[id];
      ErrorGuard.applyWithGuard(r.fn, { ids: r.request }, args);
    });
  }
}
```

Lớp này không biết gì về khoá. Điều kiện là hàm `isReady` truyền vào lúc tạo: trả mảng tham số nếu sẵn sàng, `false` nếu chưa. `ErrorGuard.applyWithGuard` gọi hàm và bắt lỗi, nên một hàm lỗi không chặn các hàm sau.

### Điều kiện "có đủ khoá"

```js
// KeyedCallbackManager (rút gọn)
class KeyedCallbackManager {
  constructor() { this.resources = {}; this.ctl = new CallbackManagerController(this.isReady.bind(this)); }

  executeOrEnqueue(keys, fn) {
    if (!Array.isArray(keys)) { var key = keys, f = fn; keys = [key]; fn = (vals) => f(vals[key]); }
    keys = keys.filter((k) => {
      var ok = k !== null && k !== undefined;
      ok || FBLogger("KeyedCallbackManager").mustfix("key %s is invalid", JSON.stringify(k));
      return ok;
    });
    return this.ctl.executeOrEnqueue(keys, fn);
  }
  getUnavailableResources(id) {
    var r = this.ctl.getRequest(id);
    return r ? r.request.filter((k) => !this.resources[k]) : [];
  }
  addResourcesAndExecute(values) { Object.assign(this.resources, values); this.ctl.runPossibleCallbacks(); }
  setResource(k, v) { this.resources[k] = v; this.ctl.runPossibleCallbacks(); }

  isReady(keys) {
    var out = {};
    for (var k of keys) {
      var v = this.resources[k];
      if (typeof v === "undefined") return false;
      out[k] = v;
    }
    return [out];
  }
}
```

### Bộ tải gom

```js
// BaseAsyncLoader (rút gọn)
function createLoader(endpoint, type, send) {
  var store = new KeyedCallbackManager(), busy = false, queue = [];
  function kick() { if (!queue.length || busy) return; busy = true; setTimeoutAcrossTransitions(flush, 0); }
  function finish(batch) { busy = false; batch.forEach((id) => store.unsubscribe(id)); kick(); }
  function flush() {
    var want = {}, batch = [];
    queue = queue.filter((id) => {
      var missing = store.getUnavailableResources(id);
      if (!missing.length) return false;
      missing.forEach((k) => (want[k] = true));
      batch.push(id);
      return true;
    });
    var keys = Object.keys(want);
    keys.length
      ? send(endpoint, keys, batch, (res) => { store.addResourcesAndExecute(res.payload[type] || res.payload); finish(batch); }, () => finish(batch))
      : (busy = false);
  }
  return {
    get(keys, fn) {
      var id = store.executeOrEnqueue(keys, fn);
      if (store.getUnavailableResources(id).length) { queue.push(id); kick(); }
    },
    getNow: (k) => store.getResource(k) || null,
    set: (values) => store.addResourcesAndExecute(values),
  };
}
```

Mỗi endpoint có đúng một bộ tải (giữ trong một đối tượng cấp module). `AjaxLoader` cung cấp `send`: một `AsyncRequest` POST với `{ ids }`, hẹn giờ 10 giây, lỗi và hết giờ thì gọi nhánh lỗi và ghi log.

## Bên trong: ba quyết định nhỏ

**Ô 0 để trống.** Mảng bắt đầu là `[undefined]`, nên id của đăng ký đầu tiên là 1. Nhờ vậy `executeOrEnqueue` trả 0 cho "đã chạy" mà không trùng id nào. Bộ tải dựa vào điều này: nó gọi `getUnavailableResources(0)` ngay sau khi đăng ký; ô 0 rỗng nên kết quả là mảng rỗng, và bộ tải không đưa gì vào hàng.

**Thay danh sách trước khi duyệt, gọi hàm sau khi duyệt.** Một hàm được gọi có thể đăng ký thêm (`push` vào danh sách chờ), hoặc gọi `setResource` lần nữa (chạy lại `runPossibleCallbacks` từ bên trong). Vì danh sách đã được thay trước, đăng ký mới đi vào mảng mới và không làm vòng lặp đang chạy thấy phần tử lạ. Vì hàm chỉ được gọi sau khi duyệt xong, không có hàm nào chạy giữa lúc danh sách đang dở. Ở pha gọi, mỗi đăng ký được kiểm tra lại, vì hàm trước có thể đã huỷ đăng ký sau. Đây là cùng một kỷ luật như "đừng sửa mảng khi đang duyệt nó", áp dụng cho trường hợp vòng lặp có thể chạy lồng vào chính nó.

**Gom theo lượt, không theo thời gian.** `setTimeout(fn, 0)` gom mọi lần `get` trong cùng một lượt chạy của JavaScript, ví dụ khi một danh sách vẽ ra hai mươi dòng và mỗi dòng hỏi một id. Bộ tải không chờ thêm để gom nhiều hơn. [#32 Bộ gom lời gọi API](/blogs/facebook-api-batcher) cũng gom trong một tick, nhưng gom các lời gọi; bộ tải ở đây gom **khoá**, biết khoá nào đã có trong kho và chỉ hỏi phần còn thiếu. Trong lúc một yêu cầu đang bay, `busy` giữ các `get` mới lại; khi yêu cầu xong, `kick()` chạy lượt kế tiếp, và lúc đó các id vừa tải đã có trong kho nên không bị hỏi lại.

## Viết lại

::: spoiler `src/lib/keyedCallbacks.ts`: kho theo khoá và bộ tải gom

```ts /**
 * Viết lại ý tưởng của `CallbackManagerController` + `KeyedCallbackManager` + `BaseAsyncLoader`
 * (facebook.com): một kho dữ liệu theo khoá (id người dùng, id luồng chat...), nơi ai cần dữ liệu thì
 * đăng ký "chạy hàm này khi có đủ các khoá này". Nếu đã đủ thì chạy ngay.
 * - id đăng ký là chỉ số trong một mảng; ô 0 để trống, nên id 0 nghĩa là "đã chạy ngay, không cần huỷ";
 * - mỗi khi kho có thêm dữ liệu, chỉ duyệt các đăng ký đang chờ. Danh sách chờ được thay bằng mảng
 *   mới TRƯỚC khi duyệt, và các hàm chỉ được gọi sau khi đã duyệt xong, nên một hàm đăng ký thêm hay
 *   huỷ đăng ký khác giữa chừng không làm hỏng vòng lặp;
 * - `undefined` nghĩa là chưa có; `null` là một giá trị hợp lệ (ví dụ "không tìm thấy");
 * - bộ tải gom: mọi khoá còn thiếu của mọi đăng ký trong cùng một lượt được gom vào MỘT yêu cầu.
 * Khác bản gốc: `reset` giữ ô 0; bộ tải báo lỗi cho người đăng ký nếu muốn (bản gốc lặng lẽ bỏ);
 * không dùng biến cấp module.
 */

type Values<V> = Record<string, V>;

interface Pending<V> {
  keys: string[];
  fn: (values: Values<V>) => void;
  onError?: (err: unknown) => void;
}

export class KeyedStore<V> {
  private resources: Record<string, V> = {};
  private requests: (Pending<V> | undefined)[] = [undefined];
  private waiting: number[] = [];
  /** lỗi trong một callback không chặn các callback khác */
  onCallbackError: (err: unknown) => void = (e) => console.error(e);

  private collect(keys: string[]): Values<V> | null {
    const out: Values<V> = {};
    for (const k of keys) {
      const v = this.resources[k];
      if (typeof v === 'undefined') return null;
      out[k] = v;
    }
    return out;
  }

  private call(fn: (v: Values<V>) => void, values: Values<V>) {
    try {
      fn(values);
    } catch (e) {
      this.onCallbackError(e);
    }
  }

  /**
   * Chạy `fn` khi có đủ `keys`. Trả 0 nếu đã chạy ngay, ngược lại trả id để huỷ.
   * Khoá null/undefined bị bỏ qua (bản gốc ghi log lỗi).
   */
  executeOrEnqueue(keys: readonly (string | null | undefined)[], fn: (values: Values<V>) => void, onError?: (err: unknown) => void): number {
    const clean = keys.filter((k): k is string => k != null);
    const ready = this.collect(clean);
    if (ready) {
      this.call(fn, ready);
      return 0;
    }
    this.requests.push({ keys: clean, fn, onError });
    const id = this.requests.length - 1;
    this.waiting.push(id);
    return id;
  }

  /** Dạng một khoá: hàm nhận thẳng giá trị. */
  whenReady(key: string, fn: (value: V) => void, onError?: (err: unknown) => void): number {
    return this.executeOrEnqueue([key], (vals) => fn(vals[key]), onError);
  }

  unsubscribe(id: number): void {
    if (id > 0) this.requests[id] = undefined;
  }

  /** Khoá còn thiếu của một đăng ký. id 0 (đã chạy) hoặc đã huỷ thì rỗng. */
  missingFor(id: number): string[] {
    const r = this.requests[id];
    return r ? r.keys.filter((k) => typeof this.resources[k] === 'undefined') : [];
  }

  isWaiting(id: number): boolean {
    return this.requests[id] != null;
  }

  failFor(id: number, err: unknown): void {
    const r = this.requests[id];
    this.requests[id] = undefined;
    r?.onError?.(err);
  }

  get(key: string): V | undefined {
    return this.resources[key];
  }

  keys(): string[] {
    return Object.keys(this.resources);
  }

  set(key: string, value: V): void {
    this.resources[key] = value;
    this.runPossible();
  }

  addMany(values: Values<V>): void {
    Object.assign(this.resources, values);
    this.runPossible();
  }

  reset(): void {
    this.resources = {};
    this.requests = [undefined];
    this.waiting = [];
  }

  pendingCount(): number {
    return this.waiting.filter((id) => this.requests[id]).length;
  }

  private runPossible(): void {
    const list = this.waiting;
    this.waiting = [];
    const ready: { id: number; values: Values<V> }[] = [];
    for (const id of list) {
      const r = this.requests[id];
      if (!r) continue;
      const values = this.collect(r.keys);
      if (values) ready.push({ id, values });
      else this.waiting.push(id);
    }
    for (const { id, values } of ready) {
      const r = this.requests[id];
      if (!r) continue; // một callback trước đó đã huỷ đăng ký này
      this.requests[id] = undefined;
      this.call(r.fn, values);
    }
  }
}

export type FetchMany<V> = (keys: string[]) => Promise<Values<V>>;

export interface BatchLoaderOptions {
  /** hoãn tới lượt sau; mặc định setTimeout 0 */
  schedule?: (fn: () => void) => void;
}

/**
 * Bộ tải gom như `BaseAsyncLoader`: `get` đăng ký vào kho, khoá thiếu được gom lại và tải trong một
 * yêu cầu ở lượt sau. Chỉ một yêu cầu bay cùng lúc; đăng ký tới trong lúc chờ sẽ đi ở yêu cầu kế tiếp.
 */
export function createBatchLoader<V>(fetchMany: FetchMany<V>, options: BatchLoaderOptions = {}) {
  const store = new KeyedStore<V>();
  const schedule = options.schedule ?? ((fn: () => void) => void setTimeout(fn, 0));
  let busy = false;
  let queue: number[] = [];
  const requests: string[][] = [];

  function kick() {
    if (!queue.length || busy) return;
    busy = true;
    schedule(flush);
  }

  function flush() {
    const want = new Set<string>();
    const batch: number[] = [];
    queue = queue.filter((id) => {
      const missing = store.missingFor(id);
      if (!missing.length) return false;
      missing.forEach((k) => want.add(k));
      batch.push(id);
      return true;
    });
    if (!want.size) {
      busy = false;
      return;
    }
    const keys = [...want];
    requests.push(keys);
    fetchMany(keys).then(
      (values) => {
        // khoá không có trong kết quả thì ghi null, để đăng ký không chờ mãi
        const filled: Values<V> = {};
        for (const k of keys) filled[k] = (k in values ? values[k] : null) as V;
        store.addMany(filled);
        done(batch);
      },
      (err) => {
        batch.forEach((id) => store.failFor(id, err));
        done(batch);
      },
    );
  }

  function done(batch: number[]) {
    busy = false;
    queue = queue.filter((id) => !batch.includes(id));
    kick();
  }

  return {
    store,
    /** lịch sử các lần tải, để demo và test xem gom có đúng không */
    requests,
    get(keys: string[], fn: (values: Values<V>) => void, onError?: (err: unknown) => void): number {
      const id = store.executeOrEnqueue(keys, fn, onError);
      if (store.missingFor(id).length) {
        queue.push(id);
        kick();
      }
      return id;
    },
    getNow: (key: string) => store.get(key) ?? null,
    set: (values: Values<V>) => store.addMany(values),
  };
}
```

:::

## Đi qua code

- **`KeyedStore`** gộp hai lớp đầu: điều kiện luôn là "có đủ khoá", nên không cần `isReady` truyền vào. Tham số `onError` của mỗi đăng ký là phần thêm.
- **`executeOrEnqueue`** bỏ qua khoá `null`/`undefined` như bản gốc, chỉ không ghi log.
- **`missingFor(id)`** dùng `typeof === 'undefined'`, nhất quán với điều kiện chạy. Bản gốc dùng `!this.resources[k]`, nên một giá trị `0`, `''` hay `null` trong kho bị coi là "thiếu" ở đây nhưng "có" ở `isReady`. Hậu quả: bộ tải hỏi lại máy chủ một khoá đã có giá trị `null`.
- **`runPossible`** giữ hai pha như bản gốc.
- **`reset`** đặt lại mảng thành `[undefined]`, giữ ô 0.
- **`createBatchLoader`** trả thêm `requests` (lịch sử các lần tải) để demo và test kiểm tra việc gom. Khi tải xong, khoá không có trong kết quả được ghi `null`; khi lỗi, mỗi đăng ký trong lượt được gọi `onError` qua `failFor`.

## Tại sao không làm cách khác?

**Mỗi chỗ tự gọi API, có cache theo id.** Cache chỉ giúp lần sau. Lần đầu, mười chỗ cùng hỏi trong một lượt thì mười yêu cầu cùng bay trước khi cái nào kịp vào cache.

**Cache theo Promise (`Map<id, Promise>`).** Cách phổ biến hiện nay, như DataLoader: `load(id)` trả cùng một Promise cho cùng một id, và các `load` trong một lượt được gom. Giải được bài trùng yêu cầu. Thứ nó không có là "đẩy vào từ bên ngoài": khi máy chủ đẩy hồ sơ qua kênh realtime hay khi trang được dựng sẵn dữ liệu, kho của Facebook chỉ cần `set`, và mọi ai đang chờ đều chạy. Với Promise, phải tạo sẵn Promise đã resolve cho từng id. Một khác biệt nữa: callback chạy **đồng bộ** khi dữ liệu đã có, còn Promise luôn chờ tới microtask sau; với giao diện, chạy đồng bộ nghĩa là không có một khung hình trống.

**Store kiểu Redux, component tự chọn dữ liệu.** Đó là hướng của ứng dụng React về sau (Relay trong Comet). Các lớp này có từ trước và phục vụ code không theo mô hình component.

## Edge case và cạm bẫy

- **Đăng ký bị bỏ lặng lẽ.** Khi yêu cầu xong, bản gốc huỷ cả lượt. Một đăng ký cần khoá mà máy chủ không trả (id bị xoá, không có quyền xem) thì không chạy và cũng không bị báo gì. Khi lỗi hay hết giờ, cũng vậy. Bản viết lại ghi `null` cho khoá vắng (đăng ký chạy với `null`) và gọi `onError` khi lỗi.
- **`reset` làm mất ô 0.** Bản gốc đặt mảng thành `[]`, nên sau `reset` đăng ký đầu tiên có id 0, trùng với giá trị "đã chạy ngay". Bộ tải vẫn đúng (nó tra id 0 và thấy đăng ký), nhưng code nào hiểu `0` là "không cần huỷ" sẽ không huỷ được đăng ký này. Tôi không thấy chỗ nào trong dump gọi `reset` rồi dùng id theo cách đó, nên đây là rủi ro tiềm ẩn chứ chưa phải lỗi đã gặp.
- **`getNow(k) || null`.** Giá trị `0` hoặc `''` trong kho thành `null`. Với hồ sơ (luôn là đối tượng) thì không sao.
- **Mảng `requests` chỉ dài ra.** Huỷ đăng ký chỉ xoá phần tử, chỉ số không được dùng lại. Một trang mở cả ngày với hàng chục nghìn đăng ký sẽ có một mảng thưa dài; tôi đoán điều này chấp nhận được vì mỗi ô rỗng gần như không tốn gì.
- **Callback chạy đồng bộ hoặc không.** `fn` có thể chạy ngay trong `executeOrEnqueue`, trước khi hàm trả về id. Code gọi không nên giả định là id có trước khi `fn` chạy (giống cảnh báo "Zalgo" khi một API lúc đồng bộ lúc bất đồng bộ).

## Dùng trong dự án

```ts
import { createBatchLoader } from './keyedCallbacks';

const profiles = createBatchLoader<Profile | null>((ids) => fetch('/api/profiles?ids=' + ids.join(',')).then((r) => r.json()));

// ở bất cứ đâu
profiles.get([thread.otherUserId], (p) => renderHeader(p[thread.otherUserId]), (err) => showRetry(err));

// khi socket đẩy hồ sơ mới
socket.on('profile', (p) => profiles.set({ [p.id]: p }));
```

Hợp với dữ liệu nhỏ theo id, được hỏi lẻ tẻ từ nhiều chỗ: hồ sơ người dùng, tên nhóm, ảnh đại diện, nhãn sản phẩm. Với dữ liệu lớn hoặc cần làm mới thì nên có thời hạn (xem [#118 cache LRU có hạn dùng](/blogs/facebook-expiring-lru-cache)); kho ở đây giữ mãi.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createBatchLoader, KeyedStore } from './keyedCallbacks';

describe('keyedCallbacks', () => {
  it('có đủ thì chạy ngay và trả 0, null là giá trị hợp lệ', () => {
    const s = new KeyedStore<string | null>();
    s.set('a', null);
    let got: unknown;
    expect(s.executeOrEnqueue(['a'], (v) => (got = v))).toBe(0);
    expect(got).toEqual({ a: null });
  });

  it('callback đăng ký thêm hoặc huỷ đăng ký khác giữa chừng', () => {
    const s = new KeyedStore<number>();
    const log: string[] = [];
    let second = 0;
    s.executeOrEnqueue(['x'], () => {
      log.push('1');
      s.unsubscribe(second);
      s.executeOrEnqueue(['y'], () => log.push('3'));
    });
    second = s.executeOrEnqueue(['x'], () => log.push('2'));
    s.set('x', 1);
    expect(log).toEqual(['1']);
    s.set('y', 2);
    expect(log).toEqual(['1', '3']);
  });

  it('reset giữ ô 0', () => {
    const s = new KeyedStore<number>();
    s.reset();
    expect(s.executeOrEnqueue(['k'], () => {})).toBe(1);
  });

  it('gom khoá thiếu vào một yêu cầu, khoá vắng thành null', async () => {
    const tick: (() => void)[] = [];
    const l = createBatchLoader<string | null>(async (ids) => Object.fromEntries(ids.filter((i) => i !== '9').map((i) => [i, 'u' + i])), {
      schedule: (fn) => tick.push(fn),
    });
    const out: unknown[] = [];
    l.get(['1', '2'], (v) => out.push(v));
    l.get(['2', '9'], (v) => out.push(v));
    tick.shift()!();
    await Promise.resolve();
    await Promise.resolve();
    expect(l.requests).toEqual([['1', '2', '9']]);
    expect(out).toEqual([{ 1: 'u1', 2: 'u2' }, { 2: 'u2', 9: null }]);
  });

  it('lỗi thì báo cho người đăng ký', async () => {
    const errs: unknown[] = [];
    const l = createBatchLoader<string>(() => Promise.reject(new Error('mạng')), { schedule: (fn) => fn() });
    l.get(['1'], () => {}, (e) => errs.push((e as Error).message));
    await Promise.resolve();
    await Promise.resolve();
    expect(errs).toEqual(['mạng']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **DataLoader** (GraphQL, MIT): `load(key)` trả Promise, gom các `load` trong một lượt thành một `batchLoadFn(keys)`, có cache theo khoá. Quy ước của nó cũng yêu cầu kết quả có đúng một phần tử cho mỗi khoá, gần với cách ghi `null` cho khoá vắng ở đây.
- **TanStack Query, SWR.** Cache theo khoá truy vấn, gộp các truy vấn trùng đang bay, nhưng mỗi khoá là một yêu cầu riêng; muốn gom nhiều id vào một yêu cầu thì phải tự viết lớp gom bên dưới.
- **Relay store.** Bản ghi chuẩn hoá theo id, component đăng ký theo fragment và được báo khi bản ghi đổi. Đây là phiên bản đầy đủ của ý "kho theo id + người đăng ký".
- Trong series: [#193 điều phối callback theo phụ thuộc](/blogs/facebook-callback-dependency-arbiter), [#32 bộ gom lời gọi API](/blogs/facebook-api-batcher), [#118 cache LRU có hạn dùng](/blogs/facebook-expiring-lru-cache).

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
- **#202 Kho theo khoá và bộ tải gom id** (bài này)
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




