---
title: 'Học từ Telegram #78: Gom nghìn lần ghi vào một giao dịch, mà đọc lại vẫn thấy ngay'
description: 'Mỗi lần ghi IndexedDB là một giao dịch, và giao dịch mới là thứ tốn. TDLib đợi đủ 100 lần ghi hoặc 10 mili giây rồi ghi cả loạt. Phần khó là lúc dữ liệu chưa xuống đĩa mà đã có người hỏi.'
date: '2027-01-01T14:38'
series: telegram
seriesOrder: 78
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-write-buffer.png
tags: ['telegram', 'performance', 'storage', 'indexeddb', 'batching']
---

App chat ghi liên tục: số chưa đọc đổi, bản nháp đổi, trạng thái đổi, mỗi cái là một dòng nhỏ. Ghi từng dòng thì đúng và dễ hiểu. Chỉ là **mỗi lần ghi kéo theo cả một giao dịch**: mở, khoá, ghi nhật ký, đóng. Dữ liệu 50 byte, chi phí thì như nhau.

Trong Chromium, tôi đo 1.000 lần ghi nhỏ vào IndexedDB, mỗi lần một giao dịch: 425 ms. Gom lại còn 77 ms, với 10 giao dịch.

> [!TIP]
> **Tóm tắt**
> - Ghi vào bộ đệm trước. Đủ **100 lần** hoặc lần đầu tiên đã chờ **10 ms** thì ghi cả loạt trong một giao dịch.
> - Cùng khoá sửa nhiều lần thì chỉ lần cuối xuống đĩa.
> - **Đọc phải nhìn vào bộ đệm trước**, nếu không vừa ghi xong đọc lại thấy giá trị cũ.
> - Hẹn giờ tính từ lần ghi đầu tiên và không được lùi, nếu không dòng ghi đều đặn sẽ không bao giờ xuống đĩa.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-write-buffer" title="Demo tg-write-buffer" loading="lazy" style="height: 400px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-write-buffer" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgWriteBuffer.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgWriteBuffer.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo**. Ba cách ghi cùng 1.000 dòng vào một kho tạm. Dòng chữ cuối cho thấy một lần đọc ngay sau khi ghi: nó thấy giá trị mới trước khi kho kịp nhận.

## Telegram làm thế nào?

### TDLib: đếm và đợi

[SqliteKeyValueAsync](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/SqliteKeyValueAsync.cpp#L111-L148) có hai hằng số, `MAX_PENDING_QUERY_DELAY = 0.01` giây và `MAX_PENDING_QUERY_COUNT = 100`, và một hàm dùng cả hai:

```cpp
if (wakeup_at_ == 0) {
  wakeup_at_ = now + MAX_PENDING_QUERY_DELAY;
}
if (now < wakeup_at_ && cnt_ < MAX_PENDING_QUERY_COUNT) {
  set_timeout_at(wakeup_at_);
  return;
}
```

`wakeup_at_` chỉ được đặt khi đang bằng 0. Lần ghi thứ hai không đẩy mốc ra xa. Đây là điểm khác với debounce: debounce đợi tới khi **yên**, còn ở đây là đợi **tối đa** 10 ms.

Phần còn lại mở giao dịch, ghi hết bộ đệm, đóng giao dịch, rồi báo cho mọi người đang chờ.

### Đọc nhìn vào bộ đệm trước

[get](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/SqliteKeyValueAsync.cpp#L91-L97) ngắn mà không thể thiếu:

```cpp
auto it = buffer_.find(key);
if (it != buffer_.end()) {
  return promise.set_value(it->second ? it->second.value() : "");
}
promise.set_value(kv_->get(key));
```

Để ý `optional`: khoá có trong bộ đệm nhưng rỗng nghĩa là **đã xoá, chưa xuống đĩa**. Phải trả "không có", chứ không được đi hỏi kho.

Kho tin nhắn của họ làm y như vậy nhưng đợi [50 lần ghi](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageDb.cpp#L1193-L1207) thay vì 100.

### Web K: gom trong một microtask

[storage.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/storage.ts#L86-L88) của Web K dùng mốc ngắn hơn nhiều: `throttleWith(queueMicrotask, …)`. Mọi lần ghi, đọc và xoá trong cùng một lượt JavaScript gộp thành một giao dịch. Gần như không có độ trễ, đổi lại không gom được các lần ghi rải ra vài mili giây.

## Cơ chế bên dưới

```mermaid
stateDiagram-v2
  [*] --> Trống
  Trống --> ĐangGom: ghi lần đầu, hẹn 10 ms
  ĐangGom --> ĐangGom: ghi thêm, không đổi hẹn
  ĐangGom --> ĐangGhi: đủ 100 lần hoặc hết 10 ms
  ĐangGhi --> Trống: giao dịch xong, báo người chờ
```

Đo 1.000 lần ghi, Chromium trên máy ảo, tính tới khi mọi thứ đã lưu:

| cách | thời gian | số giao dịch |
| --- | --- | --- |
| chờ từng lần ghi | 425 ms | 1.000 |
| 1.000 giao dịch cùng lúc | 373 ms | 1.000 |
| gom 100 lần hoặc 10 ms | 77 ms | 10 |

Dòng giữa đáng chú ý: bỏ `await` từng cái **không** giúp mấy. Các giao dịch ghi trên cùng một kho phải xếp hàng. Thứ cần giảm là số giao dịch.

Trên đĩa chậm hơn, hoặc khi trình duyệt bảo đảm dữ liệu đã xuống đĩa thật, khoảng cách còn rộng hơn. Tôi chưa đo trên điện thoại.

## Viết lại

```ts title=src/lib/tgWriteBuffer.ts
/** Promise xong khi thay đổi này đã vào kho. */
set(key: string, value: V | undefined) {
  this.pending.set(key, value); // ghi đè trong bộ đệm: cùng khoá sửa mười lần chỉ tốn một lần ghi
  const { promise } = this.done;
  if (++this.calls >= this.maxCalls) void this.flush();
  // không đặt lại timer ở lần ghi sau, nếu không dòng ghi liên tục sẽ không bao giờ được ghi
  else this.timer ??= setTimeout(() => void this.flush(), this.maxDelay);
  return promise;
}

/** Luôn thấy giá trị vừa ghi, dù nó chưa xuống kho. */
async get(key: string) {
  const newest = [this.pending, ...this.writing.slice().reverse()].find((changes) => changes.has(key));
  return newest ? newest.get(key) : this.store.get(key);
}

/** Ghi ngay, ví dụ khi trang sắp bị ẩn. */
flush(): Promise<void> {
  clearTimeout(this.timer);
  this.timer = undefined;
  if (!this.pending.size) return this.running;
  const batch = this.pending;
  const { promise, resolve, reject } = this.done;
  promise.catch(() => {}); // ai không chờ kết quả thì không bị báo lỗi vô chủ
  this.pending = new Map();
  this.done = deferred();
  this.calls = 0;
  this.writing.push(batch);
  // các nhóm nối đuôi nhau, nên giá trị mới không bao giờ bị nhóm cũ ghi đè
  this.running = this.running.then(async () => {
    try {
      await this.store.commit(batch);
      this.commits++;
      resolve();
    } catch (error) {
      reject(error);
    } finally {
      this.writing.shift();
    }
  });
  return promise;
}
```

::: spoiler Xem toàn bộ src/lib/tgWriteBuffer.ts

```ts title=src/lib/tgWriteBuffer.ts
/**
 * Gom nhiều lần ghi nhỏ vào một giao dịch. Theo ý tưởng SqliteKeyValueAsync của TDLib: ghi khi đủ 100 lần hoặc
 * khi lần ghi đầu tiên đã chờ 10ms, và đọc thì nhìn vào bộ đệm trước. Viết lại từ đầu cho IndexedDB.
 */
export interface Store<V> {
  /** ghi cả nhóm trong một giao dịch; undefined nghĩa là xoá */
  commit(changes: Map<string, V | undefined>): Promise<void>;
  get(key: string): Promise<V | undefined>;
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((ok, fail) => ((resolve = ok), (reject = fail)));
  return { promise, resolve, reject };
}

export class WriteBuffer<V> {
  private pending = new Map<string, V | undefined>();
  /** các nhóm đã rời pending nhưng chưa xuống kho, nhóm mới nhất ở cuối */
  private writing: Map<string, V | undefined>[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private done = deferred();
  private running: Promise<void> = Promise.resolve();
  private calls = 0;
  private store: Store<V>;
  private maxDelay: number;
  private maxCalls: number;
  commits = 0;

  constructor(store: Store<V>, { maxDelay = 10, maxCalls = 100 } = {}) {
    this.store = store;
    this.maxDelay = maxDelay;
    this.maxCalls = maxCalls;
  }

  /** Promise xong khi thay đổi này đã vào kho. */
  set(key: string, value: V | undefined) {
    this.pending.set(key, value); // ghi đè trong bộ đệm: cùng khoá sửa mười lần chỉ tốn một lần ghi
    const { promise } = this.done;
    if (++this.calls >= this.maxCalls) void this.flush();
    // không đặt lại timer ở lần ghi sau, nếu không dòng ghi liên tục sẽ không bao giờ được ghi
    else this.timer ??= setTimeout(() => void this.flush(), this.maxDelay);
    return promise;
  }
  delete(key: string) {
    return this.set(key, undefined);
  }

  /** Luôn thấy giá trị vừa ghi, dù nó chưa xuống kho. */
  async get(key: string) {
    const newest = [this.pending, ...this.writing.slice().reverse()].find((changes) => changes.has(key));
    return newest ? newest.get(key) : this.store.get(key);
  }

  /** Ghi ngay, ví dụ khi trang sắp bị ẩn. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pending.size) return this.running;
    const batch = this.pending;
    const { promise, resolve, reject } = this.done;
    promise.catch(() => {}); // ai không chờ kết quả thì không bị báo lỗi vô chủ
    this.pending = new Map();
    this.done = deferred();
    this.calls = 0;
    this.writing.push(batch);
    // các nhóm nối đuôi nhau, nên giá trị mới không bao giờ bị nhóm cũ ghi đè
    this.running = this.running.then(async () => {
      try {
        await this.store.commit(batch);
        this.commits++;
        resolve();
      } catch (error) {
        reject(error);
      } finally {
        this.writing.shift();
      }
    });
    return promise;
  }
}

const settled = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });

export const openStore = (name: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export function idbStore<V>(db: IDBDatabase): Store<V> {
  return {
    commit(changes) {
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      for (const [key, value] of changes) value === undefined ? store.delete(key) : store.put(value, key);
      return settled(tx);
    },
    get: (key) =>
      new Promise((resolve, reject) => {
        const request = db.transaction('kv').objectStore('kv').get(key);
        request.onsuccess = () => resolve(request.result as V | undefined);
        request.onerror = () => reject(request.error);
      }),
  };
}
```

:::

## Đi qua code

- **`this.timer ??= setTimeout(…)`** là bản dịch của `wakeup_at_ == 0`. Viết `clearTimeout` rồi đặt lại là sai: ghi mỗi 5 ms thì không bao giờ tới lượt ghi xuống.
- **Có `writing` riêng ngoài `pending`.** Ghi vào IndexedDB là bất đồng bộ. Trong lúc nhóm cũ đang xuống đĩa, nó không còn trong `pending` mà cũng chưa có trong kho. Đọc đúng lúc đó sẽ thấy giá trị cũ. TDLib không gặp chuyện này vì SQLite của họ ghi đồng bộ trong luồng riêng.
- **Nhóm mới hơn được hỏi trước**, kể cả khi vài nhóm cùng đang chờ.
- **`undefined` là "đã xoá".** `changes.has(key)` chứ không phải `changes.get(key)`, để phân biệt "xoá rồi" với "không biết".
- **Các nhóm nối đuôi nhau** qua `this.running`. Hai nhóm chạy song song thì nhóm cũ có thể ghi đè nhóm mới.

**Khác bản gốc:** lỗi ghi của TDLib làm app dừng hẳn (`ensure()`), vì ổ đĩa hỏng thì không có gì để làm tiếp. Trong trình duyệt, hết chỗ trống là chuyện thường, nên bản này trả lỗi về cho người chờ và chạy tiếp nhóm sau.

## Edge case và cạm bẫy

- **Đóng tab trong 10 ms đó** thì mất dữ liệu. Gọi `flush()` ở sự kiện `visibilitychange` khi trang bị ẩn. IndexedDB thường kịp hoàn tất giao dịch đã mở, nhưng không có gì bảo đảm.
- **Đừng gom thứ không được mất.** Tin người dùng vừa gửi phải đợi `await set(…)` xong mới coi là an toàn.
- **Nhiều tab.** Bộ đệm nằm trong một tab. Tab kia đọc thẳng từ kho sẽ thấy trễ vài mili giây.
- **Một dòng lỗi làm hỏng cả nhóm.** Giao dịch là tất cả hoặc không gì cả. Giá trị không chép được (có hàm bên trong) làm `put` ném lỗi, và 99 dòng vô tội đi theo. Kiểm dữ liệu trước khi đưa vào.

## Dùng trong dự án

Cùng khuôn này dùng cho mọi nơi mà **chi phí mỗi lần gọi lớn hơn chi phí mỗi món**: gửi log về server, ghi file, gọi API có bản hàng loạt, cập nhật `localStorage`. Hai con số cần chọn là số món và độ trễ tối đa. Bắt đầu bằng 100 và 10 ms như TDLib là hợp lý.

Với trạng thái toàn app thì nhìn [bài 3](/blogs/telegram-persist-global-state): lưu cả khối theo nhịp, thay vì từng khoá.

## Kiểm thử

Kho giả là một `Map` với `commit` có độ trễ. Hai ca đáng viết nhất: đọc trong lúc nhóm đang ghi, và dòng ghi liên tục vẫn được ghi.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgWriteBuffer.test.ts
import { describe, expect, it } from 'vitest';
import { WriteBuffer, type Store } from './tgWriteBuffer';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function slowStore(ms = 5) {
  const data = new Map<string, string>();
  const store: Store<string> = {
    async commit(changes) {
      await wait(ms);
      for (const [key, value] of changes) value === undefined ? data.delete(key) : data.set(key, value);
    },
    get: async (key) => data.get(key),
  };
  return { data, store };
}

describe('WriteBuffer', () => {
  it('250 lần ghi thành ba giao dịch: hai nhóm đủ 100, phần còn lại chờ 10ms', async () => {
    const { data, store } = slowStore();
    const buffer = new WriteBuffer(store);
    await Promise.all(Array.from({ length: 250 }, (_, i) => buffer.set(`k${i}`, `${i}`)));
    expect(buffer.commits).toBe(3);
    expect(data.size).toBe(250);
  });

  it('đọc thấy giá trị mới ở mọi chặng đường xuống kho', async () => {
    const { store } = slowStore(20);
    const buffer = new WriteBuffer(store);
    void buffer.set('a', 'một');
    void buffer.flush();
    void buffer.set('a', 'hai');
    const done = buffer.flush(); // nhóm một đang ghi, nhóm hai xếp hàng
    expect(await buffer.get('a')).toBe('hai');
    await wait(25); // nhóm một vừa xuống kho
    expect(await buffer.get('a')).toBe('hai');
    await done;
    expect(await buffer.get('a')).toBe('hai');
  });

  it('dòng ghi liên tục vẫn được ghi, không bị lùi mãi', async () => {
    const { data, store } = slowStore(0);
    const buffer = new WriteBuffer(store, { maxDelay: 15, maxCalls: 1e9 });
    for (let i = 0; i < 12; i++) {
      void buffer.set(`k${i}`, 'x');
      await wait(5);
    }
    expect(data.size > 0).toBe(true);
  });

  it('kho báo lỗi thì người chờ biết, và nhóm sau vẫn chạy', async () => {
    let broken = true;
    const { data, store } = slowStore(0);
    const buffer = new WriteBuffer({
      ...store,
      commit: (changes) => (broken ? Promise.reject(new Error('hết chỗ')) : store.commit(changes)),
    });
    await expect(buffer.set('a', '1')).rejects.toThrow('hết chỗ');
    broken = false;
    await buffer.set('b', '2');
    expect([...data.keys()]).toEqual(['b']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`durability: 'relaxed'`** là tuỳ chọn của `db.transaction`. Nó báo xong sớm hơn, trước khi dữ liệu chắc chắn nằm trên đĩa. Chrome đã mặc định như vậy. Dùng được cùng với việc gom.
- **Dexie** có `bulkPut` cho lúc bạn đã có sẵn cả mảng. Phần gom theo thời gian thì bạn vẫn phải viết.
- **DataLoader** của Facebook là cùng ý tưởng cho phía đọc.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- **#78 Gom nghìn lần ghi vào một giao dịch** (bài này)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
