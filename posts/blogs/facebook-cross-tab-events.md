---
title: 'Học từ Facebook #136: Phát sự kiện sang tab khác qua localStorage, và lần emit thứ hai biến mất'
description: 'CrossWindowEventEmitter của Facebook là một EventEmitter mà emit() ghi tham số vào localStorage; các tab khác nghe sự kiện storage và phát lại cục bộ. Gói tin có thêm thời điểm ghi để hai lần emit giống nhau vẫn khác chuỗi, nhưng hai lần trong cùng một mili giây thì vẫn trùng, và trình duyệt không phát sự kiện khi giá trị không đổi. Bài này đi qua cơ chế, ba lỗi nhỏ (remove dùng slice, tên sự kiện bị cắt ở dấu hai chấm, dữ liệu nằm lại trong localStorage) và so với BroadcastChannel.'
date: '2026-12-13T23:20'
series: facebook
seriesOrder: 136
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-cross-tab-events.png
tags: ['facebook', 'localstorage', 'tabs', 'events', 'browser']
---

Người dùng mở Facebook ở ba tab. Đọc một thông báo ở tab này thì số trên chuông ở hai tab kia cũng nên giảm. Đăng xuất ở một tab thì các tab khác nên biết. Trước khi `BroadcastChannel` có mặt ở Safari (bản 15.4, năm 2022), cách duy nhất chạy được ở mọi trình duyệt để các tab cùng origin nói chuyện với nhau là **sự kiện `storage`**: tab A ghi `localStorage`, mọi tab khác nhận một sự kiện kèm key, giá trị cũ và giá trị mới.

`CrossWindowEventEmitter` (`47.js`) đóng gói mẹo đó thành một `EventEmitter` bình thường: `emit('name', ...args)` ở tab này, `addListener('name', fn)` ở tab kia.

> [!TIP]
> **Tóm tắt**
> - **`emit(event, ...args)`** = ghi `localStorage[prefix + ":" + event] = JSON({__t: Date.now(), __v: args})` **và** phát cục bộ. Sự kiện `storage` không bắn trong chính tab ghi, nên phần cục bộ là bắt buộc.
> - **Tab khác** nghe `storage`, lọc theo tiền tố key, parse giá trị và phát lại bằng `EventEmitter` của nó.
> - **`__t` có mặt để gói tin luôn khác nhau**: `setItem` với giá trị y hệt giá trị cũ **không** phát sự kiện. Nhưng hai lần emit cùng tham số trong **cùng một mili giây** vẫn ra cùng một chuỗi, và lần thứ hai không tới tab nào.
> - **Ba lỗi nhỏ**: `remove()` của callback dùng `slice` (không xoá gì); tên sự kiện lấy bằng `split(":")[1]` nên `"typing:start"` thành `"typing"`; giá trị nằm lại trong `localStorage` sau khi đã phát.
> - **Ngày nay**: dùng `BroadcastChannel`, giữ localStorage làm đường lùi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/cross-tab-events" title="Demo cross-tab-events" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/cross-tab-events" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/crossTabEvents.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/crossTabEvents.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Lớp này kế thừa `EventEmitter` và chỉ có hai phương thức riêng:

```js
// rút gọn từ CrossWindowEventEmitter
emitRemote(event, ...args) { this.storage.set(event, args); }
emit(event, ...args)       { this.emitRemote(event, ...args); super.emit(event, ...args); }
```

`this.storage` là một `CacheStorage("localstorage", name + ":")`: lớp bọc `localStorage` mà bài [#52](/blogs/facebook-quota-aware-storage) đã đi qua phần tự dọn khi đầy quota. Tiền tố key là tên của emitter cộng dấu hai chấm, nên `emit('logout')` trên emitter tên `"session"` ghi key `session:logout`.

Ở chiều nhận, constructor gọi `storage.addValueChangeCallback((key, oldValue, newValue) => ...)`:

1. Lấy tên sự kiện: `key.split(":")[1]`.
2. `JSON.parse(newValue)`, lỗi thì bỏ.
3. Có `__v` thì `super.emit(event, ...__v)`: chỉ phát cục bộ, không ghi lại `localStorage` (nếu ghi lại thì các tab sẽ dội qua dội lại mãi).

## Bên trong: CacheStorage nghe sự kiện storage

`CacheStorage` gắn một listener `storage` lên `window` cho mỗi instance dùng `localStorage` hoặc `sessionStorage`. Listener chuyển tiếp mọi thay đổi có key bắt đầu bằng tiền tố của instance tới các callback đã đăng ký.

Phần ghi (`set`) bọc giá trị như sau: chuỗi thì ghi nguyên văn sau một tiền tố đánh dấu ngắn; giá trị khác thì ghi `JSON.stringify({ __t: Date.now(), __v: value })`. Mảng tham số của `emitRemote` thuộc nhánh thứ hai, nên nhận được `__t`.

`__t` vốn để `CacheStorage` biết giá trị được ghi lúc nào, nhưng với emitter nó còn một việc quan trọng hơn: làm cho hai lần emit cùng tham số vẫn là hai chuỗi khác nhau. Theo đặc tả Web Storage, `setItem(key, value)` khi `value` bằng đúng giá trị hiện tại thì **không làm gì**, kể cả không phát sự kiện. Không có `__t`, `emit('ping')` lần thứ hai sẽ không tới tab nào.

## Bên trong: ba lỗi nhỏ

**Cùng mili giây.** `Date.now()` có độ phân giải mili giây. Một vòng lặp gọi `emit('typing', 'Lan')` hai lần liên tiếp gần như chắc chắn rơi vào cùng một mili giây, tạo ra cùng một chuỗi, và lần thứ hai bị trình duyệt bỏ qua. Demo mô phỏng ba tab với đồng hồ đứng yên: A phát ba lần, B và C mỗi tab nhận một lần.

**`remove()` không gỡ được.** `addValueChangeCallback` trả về `{ remove }` với thân:

```js
b._changeCallbacks.slice(b._changeCallbacks.indexOf(a), 1)
```

`slice` trả về một mảng mới và không đụng mảng cũ; ý định là `splice`. Callback đã đăng ký thì sống mãi cùng instance. Với emitter thì vô hại vì nó không bao giờ gọi `remove`, nhưng code khác dùng `CacheStorage` sẽ rò.

**Tên sự kiện bị cắt.** Key `session:logout` cho ra `logout` đúng. Nhưng emitter tên `"chat"` phát `"typing:start"` ghi key `chat:typing:start`, và `split(":")[1]` cho ra `"typing"`. Tab nhận phát sự kiện `typing`, listener của `typing:start` không bao giờ chạy. Tên emitter có dấu hai chấm (`"app:chat"`) thì mọi sự kiện đều sai tên.

Thêm một chi tiết không hẳn là lỗi: sau khi phát, giá trị vẫn nằm trong `localStorage`. Mỗi tên sự kiện giữ đúng một key (ghi đè), nên không phình to, nhưng tham số của lần phát cuối (có thể là ID người dùng, nội dung tin nhắn) nằm lại trên ổ đĩa cho tới khi bị ghi đè.

## Viết lại

::: spoiler `src/lib/crossTabEvents.ts`: emitter qua localStorage, bản BroadcastChannel, localStorage giả cho test
```ts
/**
 * Phát sự kiện sang các tab khác cùng origin qua localStorage và sự kiện
 * "storage", kèm bản dùng BroadcastChannel khi trình duyệt có.
 *
 * Viết lại từ ý tưởng của CrossWindowEventEmitter và
 * CacheStorage.addValueChangeCallback trong code Facebook.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageChange {
  key: string | null;
  oldValue: string | null;
  newValue: string | null;
}

type Listener = (...args: unknown[]) => void;

/** Event emitter nhỏ trong một tab. */
class LocalEmitter {
  private map = new Map<string, Set<Listener>>();
  on(event: string, fn: Listener) {
    let set = this.map.get(event);
    if (!set) this.map.set(event, (set = new Set()));
    set.add(fn);
    return () => {
      // Bản gốc gỡ callback bằng `arr.slice(i, 1)`: slice trả về mảng mới và
      // không đụng mảng cũ, nên remove() không gỡ được gì. Ở đây xoá thật.
      set!.delete(fn);
    };
  }
  emitLocal(event: string, args: unknown[]) {
    for (const fn of [...(this.map.get(event) ?? [])]) fn(...args);
  }
}

export interface CrossTabOptions {
  storage: StorageLike;
  /** Đăng ký nghe thay đổi từ tab khác; trả về hàm huỷ. Trình duyệt: window 'storage'. */
  subscribe: (cb: (c: StorageChange) => void) => () => void;
  now?: () => number;
  /** Mã của tab này, để gói tin luôn khác nhau giữa các tab. */
  tabId?: string;
  /**
   * Bản gốc ghi đè rồi để nguyên giá trị trong localStorage. Bật để xoá
   * ngay sau khi ghi: tab khác vẫn nhận được (sự kiện có newValue), còn
   * localStorage không giữ lại "sự kiện cuối cùng" cho tab mở sau.
   */
  clearAfterWrite?: boolean;
  /**
   * Chạy như bản gốc, để so sánh:
   * - gói tin chỉ có {__t, __v}: hai lần emit cùng tham số trong cùng một
   *   mili giây ra cùng một chuỗi, setItem giá trị không đổi thì không phát
   *   sự kiện, nên tab khác chỉ thấy một lần;
   * - tên sự kiện lấy bằng key.split(':')[1].
   */
  legacy?: boolean;
}

export function createCrossTabEmitter(name: string, opts: CrossTabOptions) {
  const prefix = name + ':';
  const now = opts.now ?? Date.now;
  const tabId = opts.tabId ?? Math.random().toString(36).slice(2, 8);
  const local = new LocalEmitter();
  let seq = 0;
  const stats = { sent: 0, received: 0 };

  const unsubscribe = opts.subscribe((c) => {
    if (c.key == null || !c.key.startsWith(prefix) || c.newValue == null) return;
    // Bản gốc lấy tên sự kiện bằng key.split(':')[1], nên "chat:typing:start"
    // thành "typing". Cắt theo độ dài tiền tố thì giữ nguyên tên.
    const event = opts.legacy ? c.key.split(':')[1] : c.key.slice(prefix.length);
    let payload: { __v?: unknown[] } | null = null;
    try {
      payload = JSON.parse(c.newValue);
    } catch {
      payload = null;
    }
    if (!payload || !Array.isArray(payload.__v)) return;
    stats.received++;
    local.emitLocal(event, payload.__v);
  });

  function emitRemote(event: string, ...args: unknown[]) {
    const body = opts.legacy ? { __t: now(), __v: args } : { __t: now(), __s: `${tabId}.${seq++}`, __v: args };
    const key = prefix + event;
    opts.storage.setItem(key, JSON.stringify(body));
    stats.sent++;
    if (opts.clearAfterWrite) opts.storage.removeItem(key);
  }

  /** Sự kiện storage không bắn trong chính tab ghi, nên phải tự phát cục bộ. */
  function emit(event: string, ...args: unknown[]) {
    emitRemote(event, ...args);
    local.emitLocal(event, args);
  }

  return {
    on: (event: string, fn: Listener) => local.on(event, fn),
    emit,
    emitRemote,
    stats: () => ({ ...stats }),
    destroy: unsubscribe,
  };
}

/**
 * Bản dùng BroadcastChannel: không đụng localStorage, không bị luật "giá trị
 * không đổi thì không phát", truyền được cả object có cấu trúc.
 * Không có BroadcastChannel thì trả về null để chọn bản localStorage.
 */
export function createBroadcastEmitter(name: string) {
  if (typeof BroadcastChannel === 'undefined') return null;
  const ch = new BroadcastChannel(name);
  const local = new LocalEmitter();
  ch.onmessage = (e: MessageEvent<{ event: string; args: unknown[] }>) => local.emitLocal(e.data.event, e.data.args);
  return {
    on: (event: string, fn: Listener) => local.on(event, fn),
    emit(event: string, ...args: unknown[]) {
      ch.postMessage({ event, args });
      local.emitLocal(event, args);
    },
    destroy: () => ch.close(),
  };
}

/** Gắn vào trình duyệt thật. */
export function browserCrossTab(name: string, extra: Partial<CrossTabOptions> = {}) {
  return createCrossTabEmitter(name, {
    storage: window.localStorage,
    subscribe(cb) {
      const fn = (e: StorageEvent) => {
        if (e.storageArea === window.localStorage) cb({ key: e.key, oldValue: e.oldValue, newValue: e.newValue });
      };
      window.addEventListener('storage', fn);
      return () => window.removeEventListener('storage', fn);
    },
    ...extra,
  });
}

/**
 * localStorage giả cho nhiều "tab" trong một tiến trình, theo đúng luật của
 * trình duyệt: tab ghi không nhận sự kiện, ghi giá trị y hệt thì không ai nhận,
 * xoá key không tồn tại cũng không ai nhận. Dùng cho test và demo.
 */
export function createStorageHub() {
  const data = new Map<string, string>();
  const tabs = new Map<number, (c: StorageChange) => void>();
  let nextId = 0;
  function tab() {
    const id = nextId++;
    const fire = (c: StorageChange) => {
      for (const [other, cb] of tabs) if (other !== id) cb(c);
    };
    const storage: StorageLike = {
      getItem: (k) => data.get(k) ?? null,
      setItem(k, v) {
        const old = data.get(k) ?? null;
        if (old === v) return;
        data.set(k, v);
        fire({ key: k, oldValue: old, newValue: v });
      },
      removeItem(k) {
        if (!data.has(k)) return;
        const old = data.get(k)!;
        data.delete(k);
        fire({ key: k, oldValue: old, newValue: null });
      },
    };
    const subscribe = (cb: (c: StorageChange) => void) => {
      tabs.set(id, cb);
      return () => tabs.delete(id);
    };
    return { storage, subscribe, id };
  }
  return { tab, keys: () => [...data.keys()] };
}
```
:::

## Đi qua code

- **`createCrossTabEmitter(name, { storage, subscribe })`** nhận `storage` và hàm đăng ký nghe thay đổi từ ngoài vào, nên chạy được trong Node với `createStorageHub`. **`browserCrossTab`** nối nó với `window.localStorage` và sự kiện `storage` thật, có kiểm tra `storageArea` để bỏ thay đổi của `sessionStorage`.
- **Gói tin** có thêm `__s = tabId + "." + số thứ tự`, luôn khác nhau giữa hai lần emit kể cả cùng mili giây, kể cả từ hai tab.
- **Tên sự kiện** cắt theo độ dài tiền tố, giữ nguyên dấu hai chấm.
- **`clearAfterWrite`** xoá key ngay sau khi ghi. Tab khác vẫn nhận sự kiện (có `newValue`), sự kiện xoá sau đó có `newValue = null` và bị bỏ qua.
- **`legacy: true`** chạy lại hai hành vi của bản gốc (gói tin `{__t, __v}`, `split(":")[1]`) để demo và test so sánh.
- **`createStorageHub`** là `localStorage` giả theo đúng luật của trình duyệt: tab ghi không nhận sự kiện, ghi giá trị không đổi thì không ai nhận.
- **`createBroadcastEmitter`** là bản dùng `BroadcastChannel`, trả `null` khi không có để người gọi chọn đường lùi.

## Tại sao không làm cách khác?

**`BroadcastChannel`.** Đúng công cụ cho việc này: không đụng ổ đĩa, không có luật "giá trị không đổi thì im", truyền được object có cấu trúc (Map, Date, ArrayBuffer) mà không phải JSON. Code này có trước khi Safari hỗ trợ (15.4). Ngày nay chỉ cần đường lùi nếu phải hỗ trợ trình duyệt rất cũ.

**`SharedWorker`.** Một worker dùng chung cho mọi tab, giữ trạng thái và đẩy tin xuống từng tab qua `MessagePort`. Mạnh hơn (có thể giữ một kết nối WebSocket duy nhất cho mọi tab), nhưng Safari mới hỗ trợ lại từ bản 16 và hỗ trợ trên trình duyệt di động lâu nay không đều, nên phải kiểm tra trước khi dựa vào.

**`window.postMessage` giữa các cửa sổ.** Cần tham chiếu tới cửa sổ kia (`window.opener`, `iframe.contentWindow`). Tab người dùng tự mở không có tham chiếu nào tới nhau.

**Service Worker `clients.matchAll()`.** Service worker liệt kê và nhắn tới mọi tab nó điều khiển. Hợp khi trang đã có service worker, nhưng thêm độ trễ và không chạy khi người dùng tải lại cứng (Shift+F5) vì trang lúc đó không bị điều khiển.

## Edge case và cạm bẫy

- **Tab ghi không nhận.** Đây là đặc tả, không phải lỗi. Quên phát cục bộ thì tab hiện tại không cập nhật giao diện của chính nó.
- **Safari chế độ riêng tư (bản cũ).** `localStorage.setItem` ném `QuotaExceededError` ngay cả khi trống. Khi `WebStorage` báo không dùng được `localStorage`, `CacheStorage` lùi về một object trong RAM: emitter vẫn chạy trong tab, nhưng không tới tab nào khác, và không báo lỗi.
- **Iframe khác origin.** Sự kiện `storage` chỉ tới các document cùng origin. Một iframe `static.example.com` không nghe được thay đổi của `www.example.com`, dù cùng site.
- **Dung lượng.** Tham số đi qua `JSON.stringify`, nên `Date` thành chuỗi, `Map` thành `{}`, `undefined` trong mảng thành `null`. Gói tin lớn chiếm quota của cả origin và có thể đẩy dữ liệu khác ra (xem [#52](/blogs/facebook-quota-aware-storage)).
- **Thứ tự.** Sự kiện `storage` tới các tab theo thứ tự ghi, nhưng không có gì bảo đảm khi hai tab cùng ghi một key gần như cùng lúc. Cần thứ tự thì thêm số thứ tự vào gói tin và để bên nhận bỏ gói cũ.
- **Không có hồi âm.** Emitter là một chiều. Cần "có ai đang mở tab chat không?" thì phải tự làm hỏi-đáp với ID yêu cầu và hạn chờ, hoặc dùng khoá như [#120](/blogs/facebook-storage-mutex).

## Dùng trong dự án

```ts
import { browserCrossTab, createBroadcastEmitter } from './crossTabEvents';

// Ưu tiên BroadcastChannel, lùi về localStorage
const bus = createBroadcastEmitter('session') ?? browserCrossTab('session', { clearAfterWrite: true });

bus.on('logout', () => {
  showSignedOutBanner();
  router.push('/login');
});

async function logout() {
  await api.logout();
  bus.emit('logout');   // tab hiện tại và mọi tab khác cùng chạy handler
}

// Đồng bộ số thông báo chưa đọc
bus.on('unread', (n) => setBadge(n as number));
function markRead(id: string) {
  const n = store.markRead(id);
  bus.emit('unread', n);
}
```

Nhớ rằng mọi tab, kể cả tab hiện tại, đều chạy handler. Handler nên idempotent: chạy hai lần không sao.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createCrossTabEmitter, createStorageHub } from './crossTabEvents';

function pair(legacy: boolean) {
  const hub = createStorageHub();
  const now = () => 1000; // đồng hồ đứng yên
  const a = createCrossTabEmitter('chat', { ...hub.tab(), now, legacy, tabId: 'A' });
  const b = createCrossTabEmitter('chat', { ...hub.tab(), now, legacy, tabId: 'B' });
  return { a, b, hub };
}

describe('sự kiện giữa các tab', () => {
  it('bản gốc: hai lần emit cùng mili giây chỉ tới một lần', () => {
    const { a, b } = pair(true);
    a.emit('ping', 1);
    a.emit('ping', 1);
    expect(b.stats().received).toBe(1);
  });

  it('bản sửa: tới đủ hai lần', () => {
    const { a, b } = pair(false);
    a.emit('ping', 1);
    a.emit('ping', 1);
    expect(b.stats().received).toBe(2);
  });

  it('giữ nguyên tên sự kiện có dấu hai chấm', () => {
    const { a, b } = pair(false);
    const got: unknown[] = [];
    b.on('typing:start', (who) => got.push(who));
    a.emit('typing:start', 'Lan');
    expect(got).toEqual(['Lan']);
  });

  it('tab ghi tự nhận cục bộ, gỡ listener thì thôi nhận', () => {
    const hub = createStorageHub();
    const a = createCrossTabEmitter('x', { ...hub.tab(), clearAfterWrite: true });
    const b = createCrossTabEmitter('x', { ...hub.tab() });
    let self = 0;
    let other = 0;
    a.on('ping', () => self++);
    const off = b.on('ping', () => other++);
    a.emit('ping');
    off();
    a.emit('ping');
    expect([self, other]).toEqual([2, 1]);
    expect(hub.keys()).toEqual([]); // clearAfterWrite không để lại gì
  });
});
```

:::

## So với thư viện và chuẩn web

- **`BroadcastChannel`** có ở mọi trình duyệt lớn từ 2022 (Safari 15.4). Chỉ nối các document cùng origin; ở trình duyệt đã phân vùng lưu trữ, iframe bên thứ ba còn bị tách theo trang chứa nó.
- **Đặc tả Web Storage** ghi rõ: `setItem` với giá trị không đổi thì không làm gì, và sự kiện `storage` chỉ tới các document **khác** cùng origin.
- **Thư viện**: `broadcast-channel` (npm, của pubkey) dùng `BroadcastChannel` và lùi về IndexedDB hoặc localStorage, có cả bầu "leader" giữa các tab.
- **Web Locks API** (`navigator.locks`) giải bài toán "chỉ một tab làm việc X" mà không cần tự dựng khoá trên localStorage.
- Trong series: [#52](/blogs/facebook-quota-aware-storage) (CacheStorage và quota), [#83](/blogs/facebook-tab-subdomain-lease-longpoll) (chia subdomain giữa các tab), [#120](/blogs/facebook-storage-mutex) (khoá giữa các tab bằng localStorage), [#123](/blogs/facebook-persisted-queue) (hàng đợi xuống localStorage khi tab ẩn).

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
- **#136 Sự kiện giữa các tab qua localStorage** (bài này)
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




