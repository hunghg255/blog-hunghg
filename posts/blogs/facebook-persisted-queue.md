---
title: 'Học từ Facebook #123: Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn'
description: 'PersistedQueue là hàng đợi đứng sau logger Falco của Facebook: tab hiện thì mọi thứ ở RAM, tab ẩn thì ngừng phát việc và ghi phần chưa xong xuống một key riêng, tab mới mở thì gom key của mọi tab đã chết. Ý tưởng rất hay, còn code thì có bốn lỗi đo được, từ con trỏ nối sai tới một phép trừ giây khỏi mili giây.'
date: '2026-12-13T21:10'
series: facebook
seriesOrder: 123
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-persisted-queue.png
tags: ['facebook', 'localstorage', 'queue', 'logging', 'page-lifecycle']
---

Bài [#7 Banzai](/blogs/facebook-batch-logger) có một mục ngắn về `BanzaiStorage`: lưu log chưa gửi vào `localStorage`, lần sau mở trang thì lấy ra gửi. Facebook có một hàng đợi thứ hai làm việc tương tự cho logger Falco, tên là `PersistedQueue`, và nó chọn một điểm cân bằng khác hẳn: **không đụng tới storage chừng nào tab còn hiện**.

Ý tưởng đó đáng học. Code thì không nên chép: khi đọc kỹ và chạy thử, mình tìm ra bốn lỗi, trong đó có một lỗi làm cơ chế khôi phục gần như không bao giờ chạy. Bài này đi qua cả ý tưởng lẫn lỗi, và một bản viết lại ngắn hơn.

> [!TIP]
> **Tóm tắt**
> - **Tab hiện**: hàng đợi ở RAM, có việc là gọi handler, handler `dequeue` tới khi hết.
> - **Tab ẩn hoặc sắp đóng**: `dequeue` trả về `null` (không phát việc mới), phần chưa xong được ghi vào key `<tên>^$<dấu thời gian>`, mỗi tab một key.
> - **Tab hiện lại, hoặc tab mới mở**: lấy khoá [`WebStorageMutex`](/blogs/facebook-storage-mutex), gom mọi key cùng tên, bỏ phần quá cũ, xoá key, đưa vào hàng.
> - **Việc lỗi** được đưa về đầu hàng để thử lại trước.
> - **Lỗi bản gốc**: nối con trỏ sai khi đánh dấu lỗi (gửi trùng hoặc mất việc), so "giây" với "mili giây" (chỉ giữ dữ liệu của tab mở chưa tới 86,4 giây), tự nạp lại key của chính mình (nhân đôi), xoá key trong lúc duyệt theo chỉ số (bỏ sót).

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/persisted-queue" title="Demo persisted-queue" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/persisted-queue" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/persistedQueue.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/persistedQueue.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

`PersistedQueue` nằm trong thư mục `99 ChatComposer/` của codebase, cạnh `FalcoLoggerInternal` (nơi tạo ba hàng đợi `falco_queue_log`, `falco_queue_immediately`, `falco_queue_critical`) và `FalcoLoggerTransports` (nơi gắn handler). Viết lại với tên dễ đọc:

```js
const DAY = 24 * 60 * 60;                        // "max_age_in_seconds" mặc định
const lifecycle = new EventEmitter();            // một bộ phát chung cho mọi hàng đợi

class PersistedQueue {
  constructor(name, options) {
    this.name = name;
    this.storageKey = name + '^$' + performanceAbsoluteNow();
    this.maxAge = options?.max_age_in_seconds ?? DAY;
    this.active = true;
    lifecycle.on('active', () => { if (!this.active) { this.active = true; this.onActive(); } });
    lifecycle.on('inactive', () => { if (this.active) { this.active = false; this.persist(); } });
    requestAnimationFrame(() => this.onActive());
  }

  onActive() { this.restore(); this.runHandler(); }
  runHandler() { if (this.length > 0 && this.handler) this.handler(this); }

  wrapAndEnqueueItem(item) {
    this.append(item);
    this.active ? this.runHandler() : this.persist();
  }

  dequeueItem() {
    if (!this.active) return null;               // tab ẩn: không phát việc
    const node = this.head;
    if (!node) return null;
    this.head = node.next;
    return node;
  }
}

// cuối file: nối trạng thái trang vào bộ phát chung
Visibility.on(HIDDEN, () => lifecycle.emit('inactive'));
Visibility.on(VISIBLE, () => lifecycle.emit('active'));
onBeforeUnload(() => lifecycle.emit('inactive'));
```

Handler của Falco là một vòng lặp:

```js
PersistedQueue.setHandler('falco_queue_log', (queue) => {
  let node;
  while ((node = queue.dequeueItem())) {
    FalcoTransport.log(node.item, (ok) => (ok ? queue.markItemAsCompleted(node) : queue.markItemAsFailed(node)));
  }
});
```

`setHandler` tĩnh có một chi tiết dễ bỏ qua: nếu handler được gắn trước khi hàng đợi được tạo, nó được giữ trong một bảng chờ và gắn vào lúc `create`. Hai module có thể nạp theo thứ tự nào cũng được.

Phần lưu và khôi phục:

```js
persist() {
  const items = this.enumerate();                // mọi phần tử chưa xong, kể cả đang gửi
  if (items.length === 0) storage.removeItem(this.storageKey);
  else setItemGuarded(storage, this.storageKey, JSON.stringify(items));
}

restore() {
  const prefix = this.name + '^$';
  new WebStorageMutex(prefix).lock(() => {
    const cutoff = Date.now() - this.maxAge;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key.startsWith(prefix)) continue;
      const raw = storage.getItem(key);
      storage.removeItem(key);
      if (Number(key.split('^$')[1]) > cutoff) {
        for (const item of JSON.parse(raw)) this.append(item);
      }
    }
  });
}
```

Bên trong là một danh sách liên kết đôi với hai con trỏ: đuôi (phần tử mới nhất) và đầu đọc (phần tử kế tiếp sẽ được phát).

## Bên trong: tại sao chỉ ghi storage khi tab ẩn

Cách thường gặp để "không mất log khi tab chết" là ghi xuống `localStorage` mỗi lần thêm. `localStorage` là đồng bộ: mỗi `setItem` chặn luồng chính, ghi ra đĩa, và với một logger bắn hàng chục sự kiện mỗi giây thì đó là chi phí thật.

`PersistedQueue` dựa vào một quan sát: **trang chỉ chết sau khi đã ẩn**. Người dùng đóng tab, chuyển app trên điện thoại, hệ điều hành giết tiến trình nền: tất cả đều đi qua trạng thái ẩn trước. [#7](/blogs/facebook-batch-logger) có nói kỹ: `visibilitychange` sang `hidden` là sự kiện cuối cùng mà trình duyệt bảo đảm bắn. Vậy chỉ cần ghi đúng một lần lúc ẩn. Trong lúc tab ẩn mà có việc mới thì ghi lại mỗi lần, vì lúc đó trang có thể bị giết bất cứ lúc nào.

Hai quyết định đi kèm:

- **Tab ẩn thì ngừng phát việc.** Việc đã ghi xuống storage mà vẫn được gửi tiếp thì dễ gửi hai lần: một lần từ tab này, một lần từ tab sau khôi phục. Ngừng phát giảm cửa sổ đó.
- **Mỗi tab một key.** Key mang dấu thời gian lúc tạo hàng đợi, nên năm tab không ghi đè lên nhau. Tab nào khôi phục cũng gom **mọi** key cùng tên, kể cả của tab đã chết từ hôm qua, và phải giữ khoá để hai tab không cùng gom.

Một câu hỏi tự nhiên: tại sao khôi phục cả lúc tab **hiện lại**, không chỉ lúc mở trang? Vì trong lúc tab này ẩn, một tab khác có thể đã chết và để lại dữ liệu. Tab nào trở lại trước thì nhận việc.

## Bên trong: bốn lỗi

Mình chép logic của bản gốc ra một file, giữ nguyên cách nối con trỏ và cách tính tuổi, rồi chạy các kịch bản. Demo có nút chạy lại kịch bản đầu tiên.

**1. Đánh dấu lỗi nối sai con trỏ.** Đây là `markItemAsFailed`, nguyên văn:

```js
c.markItemAsFailed = function(a) {
    m(a);
    var b = this.$2;
    if (b) {
        var c = b.next;
        c && (c.prev = a);
        b.prev = a;
        a.next = c
    }
    a.prev = null;
    this.$2 = a;
```

`this.$2` là đầu đọc, `a` là phần tử lỗi cần chèn lên trước nó. Đúng ra phải là `a.next = b`. Code gán `a.next = b.next`, bỏ qua `b`. Còn khi đầu đọc đang trống (handler đã phát hết, đây là trường hợp thường gặp với vòng `while` ở trên), `a.next` giữ nguyên giá trị cũ, trỏ vào phần tử đứng sau `a` lúc nó còn trong hàng, dù phần tử đó có thể đang được gửi.

Kịch bản: A, B, C cùng đang gửi. A lỗi trước, handler chạy lại ngay, rồi B và C thành công.

| | Bản gốc | Bản viết lại |
|---|---|---|
| Handler gửi lại | A, **B, C** | A |
| Ghi xuống storage nếu tab ẩn ngay sau đó | **không gì cả** | A |

B và C bị gửi lần thứ hai trong lúc lần đầu còn đang bay. Và vì `markItemAsFailed` không cập nhật con trỏ đuôi, đường đi ngược từ đuôi (dùng để ghi storage) không còn tới A: nếu tab ẩn đúng lúc đó, A mất.

**2. Trừ giây khỏi mili giây.** `max_age_in_seconds` mặc định là `86400`, tức một ngày tính bằng giây. Nhưng lúc khôi phục:

```js
e = Date.now() - c.$7;
```

`Date.now()` tính bằng mili giây. Mốc cắt thành "86,4 giây trước", không phải "một ngày trước". Cộng thêm việc key mang dấu thời gian **lúc tạo hàng đợi** (gần như lúc tải trang), không phải lúc ghi: dữ liệu chỉ được giữ nếu tab để lại nó mới mở chưa tới 86,4 giây. Mô phỏng: tab mở 2 phút rồi bị giết với một log chưa gửi, tab mới mở ngay sau đó nạp được 0 phần tử. Với phần lớn phiên dùng Facebook, cơ chế khôi phục không bao giờ nạp được gì.

**3. Tự nạp lại key của chính mình.** `restore` gom mọi key cùng tên, kể cả key của tab đang chạy. Nhưng dữ liệu của tab này vẫn còn nguyên trong RAM (lúc ẩn chỉ ghi ra, không xoá khỏi hàng). Tab ẩn rồi hiện lại sẽ nạp thêm một bản sao của mọi thứ chưa xong. Lỗi 2 vô tình che lỗi này: chỉ tab mới mở dưới 86,4 giây mới bị nhân đôi.

**4. Xoá trong lúc duyệt theo chỉ số.** Vòng `for (i = 0; i < storage.length; i++)` gọi `removeItem` ở giữa. Xoá key ở vị trí `i` làm các key sau dồn lên, và `i++` bỏ qua key kế tiếp. Với một storage giả giữ thứ tự chèn, bốn key cùng tên chỉ được đọc hai. Không mất hẳn (key bỏ sót còn đó cho lần sau), nhưng làm chậm việc khôi phục. Thứ tự key của `localStorage` thật thì tuỳ trình duyệt, nên số key bị bỏ sót cũng tuỳ.

Thêm một chi tiết: tuỳ chọn `enable_localstorage` được đọc vào constructor rồi không bao giờ được dùng lại trong bản này.

## Viết lại

::: spoiler `src/lib/persistedQueue.ts`: PersistedQueue, MemoryStorage, LegacyLinkedQueue

```ts title=src/lib/persistedQueue.ts
export class PersistedQueue<T> {
  private pending: QueueEntry<T>[] = [];
  private inflight = new Set<QueueEntry<T>>();
  private active = true;

  enqueue(item: T) {
    this.pending.push({ id: this.nextId++, item });
    if (this.active) this.drain();
    else this.persist();
  }

  dequeue(): QueueEntry<T> | null {
    if (!this.active) return null;
    const e = this.pending.shift();
    if (!e) return null;
    this.inflight.add(e);
    return e;
  }

  complete(e: QueueEntry<T>) {
    if (!this.inflight.delete(e)) return;
    if (!this.active) this.persist();
  }

  fail(e: QueueEntry<T>) {
    if (!this.inflight.delete(e)) return;
    this.pending.unshift(e);           // về đầu hàng; không gọi lại handler ngay
    if (!this.active) this.persist();
  }

  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    if (active) { this.restore(); this.drain(); }
    else this.persist();
  }

  persist() {
    const all = [...this.inflight, ...this.pending].map((e) => ser(e.item));
    if (all.length === 0) st.removeItem(this.storageKey);
    else st.setItem(this.storageKey, JSON.stringify({ savedAt: this.now(), items: all }));
  }

  restore() {
    run(() => {
      const keys: string[] = [];
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);   // gom trước, xoá sau
      }
      const cutoff = this.now() - maxAgeMs;              // mili giây
      for (const k of keys) {
        const raw = st.getItem(k);
        st.removeItem(k);
        if (k === this.storageKey || raw == null) continue; // của mình: RAM vẫn còn
        const data = JSON.parse(raw);
        if (!(data.savedAt >= cutoff)) continue;            // tuổi theo lúc ghi
        for (const it of data.items) this.pending.push({ id: this.nextId++, item: de(it) });
      }
    });
  }
}
```

:::

## Đi qua code

1. **Mảng `pending` và Set `inflight`** thay cho danh sách liên kết. Hàng đợi log hiếm khi dài tới mức `shift()` và `unshift()` thành vấn đề, còn một danh sách liên kết đôi viết tay thì, như vừa thấy, rất dễ sai. Nếu thật sự cần O(1), dùng một deque có sẵn đã được test.
2. **`complete` và `fail` kiểm tra `inflight.delete(e)`.** Gọi hai lần, hoặc gọi cho một phần tử đã được khôi phục ở tab khác, không làm hỏng gì.
3. **`fail` không gọi lại handler.** Bản gốc gọi ngay, nghĩa là server lỗi thì vòng thử lại chạy liên tục không nghỉ. Ở đây người gọi tự quyết thời điểm, ví dụ sau một khoảng backoff, bằng `drain()`.
4. **`persist` ghi cả phần đang gửi**, vì lúc tab ẩn chưa biết chúng tới nơi hay chưa. Chấp nhận gửi trùng (ít nhất một lần) hơn là mất. Server nên khử trùng theo một ID trong mỗi bản ghi.
5. **Lưu `{ savedAt, items }`** thay vì nhét dấu thời gian vào tên key. Tuổi tính theo lúc ghi, và tên key chỉ cần định danh tab.
6. **`withLock`** nhận bất kỳ khoá nào. Demo dùng `StorageMutex` từ [#120](/blogs/facebook-storage-mutex); trình duyệt mới thì dùng `navigator.locks.request(name, { ifAvailable: true }, ...)`.
7. **`LegacyLinkedQueue`** chép cách nối con trỏ của bản gốc, chỉ để demo lỗi 1.

## Tại sao không làm cách khác?

**Ghi storage mỗi lần thêm.** Đơn giản và chắc chắn nhất, nhưng mỗi sự kiện log thành một lần ghi đồng bộ ra đĩa. Với log thưa (vài sự kiện mỗi phút) thì nên làm cách này. Với log dày, cách "chỉ ghi lúc ẩn" của Facebook rẻ hơn nhiều.

**`sendBeacon` lúc ẩn, không cần storage.** [#7](/blogs/facebook-batch-logger) làm vậy: lúc tab ẩn, gửi hết phần còn lại bằng beacon. Beacon có giới hạn kích thước (khoảng 64 KB cho mỗi trang, tuỳ trình duyệt) và không báo kết quả. Storage là lưới an toàn thứ hai cho phần beacon không mang nổi, hoặc lúc mạng đang rớt.

**IndexedDB.** Bất đồng bộ, không chặn luồng chính, dung lượng lớn hơn. Nhưng lúc trang sắp chết, một thao tác bất đồng bộ có thể không kịp xong. `localStorage` đồng bộ lại chính là ưu điểm ở thời điểm đó.

**Service Worker + Background Sync.** Đúng bài cho "gửi khi có mạng", nhưng chỉ có trên các trình duyệt nền Chromium, và kéo thêm một worker cho logger.

## Edge case và cạm bẫy

- **`localStorage` có thể không dùng được**: chế độ riêng tư cũ, bị chặn bởi cài đặt, hết quota. Bản gốc kiểm tra một lần bằng cách ghi rồi xoá một key thử, và nhớ kết quả. Bản viết lại bọc `setItem` trong `try`; dữ liệu vẫn còn trong RAM.
- **Quota là của chung cả origin.** Hàng đợi log không được chiếm chỗ của dữ liệu quan trọng hơn. [#52](/blogs/facebook-quota-aware-storage) có cách dọn khi đầy.
- **Gửi trùng là bình thường.** Phần đang gửi lúc tab ẩn vừa nằm trên đường truyền vừa nằm trong storage. Mỗi bản ghi nên có ID để server khử trùng.
- **Dữ liệu của tài khoản khác.** Đăng xuất, đăng nhập tài khoản khác trên cùng trình duyệt, tab mới sẽ gom log của tài khoản cũ. `BanzaiStorage` lọc theo user; `PersistedQueue` thì không. Nếu log có thông tin người dùng, thêm user ID vào tên key.
- **bfcache.** Trang vào back/forward cache thì ẩn (lưu xuống storage) rồi có thể hiện lại nguyên vẹn khi bấm Back. Bản viết lại xử lý đúng nhờ bỏ qua key của chính mình.
- **Nhiều hàng đợi cùng tiền tố.** Tên `log` và `log^$x` có thể đụng nhau khi lọc theo `startsWith`. Chọn tên không chứa dấu phân cách.

## Dùng trong dự án

```ts
import { PersistedQueue } from './persistedQueue';

const queue = new PersistedQueue<LogEvent>({
  name: 'app_log',
  storage: safeLocalStorage(),
  withLock: (cb) => navigator.locks?.request('app_log', { ifAvailable: true }, (l) => l && cb()) ?? cb(),
});

let backoff = 1000;
queue.setHandler((q) => {
  const batch = [];
  for (let e; (e = q.dequeue()) && batch.length < 50; ) batch.push(e);
  fetch('/log', { method: 'POST', body: JSON.stringify(batch.map((e) => e.item)), keepalive: true })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      batch.forEach((e) => q.complete(e));
      backoff = 1000;
      q.drain();
    })
    .catch(() => {
      batch.reverse().forEach((e) => q.fail(e)); // giữ thứ tự cũ khi đưa về đầu
      setTimeout(() => q.drain(), (backoff = Math.min(backoff * 2, 60_000)));
    });
});

document.addEventListener('visibilitychange', () => queue.setActive(document.visibilityState === 'visible'));
window.addEventListener('pagehide', () => queue.setActive(false));
queue.restore(); // tab mới: nhận phần các tab trước để lại
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { MemoryStorage, PersistedQueue } from './persistedQueue';

describe('PersistedQueue', () => {
  it('việc lỗi về đầu hàng, việc khác không bị gửi lại', () => {
    const q = new PersistedQueue<string>({ name: 'q', storage: null });
    ['A', 'B', 'C'].forEach((x) => q.enqueue(x));
    const [a, b, c] = [q.dequeue()!, q.dequeue()!, q.dequeue()!];
    q.fail(a);
    expect(q.dequeue()!.item).toBe('A');
    expect(q.dequeue()).toBeNull();
    q.complete(b);
    q.complete(c);
  });

  it('tab ẩn ghi xuống storage, tab sau gom lại', () => {
    let now = 0;
    const st = new MemoryStorage();
    const t1 = new PersistedQueue<string>({ name: 'q', storage: st, instanceId: '1', now: () => now });
    t1.enqueue('x');
    t1.setActive(false);
    now += 60 * 60 * 1000;               // một giờ sau
    const t2 = new PersistedQueue<string>({ name: 'q', storage: st, instanceId: '2', now: () => now });
    t2.restore();
    expect(t2.snapshot().pending).toEqual(['x']);
    expect(st.length).toBe(0);
  });

  it('ẩn rồi hiện không nhân đôi dữ liệu của chính mình', () => {
    const st = new MemoryStorage();
    const q = new PersistedQueue<string>({ name: 'q', storage: st, instanceId: '1' });
    q.setActive(false);
    q.enqueue('x');
    q.setActive(true);
    expect(q.size()).toBe(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Page Lifecycle API** (Chrome) thêm sự kiện `freeze` và `resume` ngoài `visibilitychange`. Ghi ở `hidden` là đủ, vì `freeze` luôn đến sau `hidden`.
- **Workbox Background Sync** giữ request thất bại trong IndexedDB và gửi lại khi có mạng, qua Service Worker. Cùng mục đích "không mất", khác tầng.
- **`localForage`, `idb-keyval`**: bọc IndexedDB thành API kiểu key-value bất đồng bộ. Hợp cho hàng đợi lớn, nhưng nhớ rằng thao tác bất đồng bộ lúc trang đang đóng có thể không kịp xong.
- **Hàng đợi tin nhắn phía server** (SQS, Kafka) gọi phần "đang gửi" là "in-flight" và có cơ chế hết hạn hiển thị (visibility timeout) để phần tử không được xác nhận tự quay lại hàng. `fail` ở đây là phiên bản thủ công của cơ chế đó.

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
- **#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn** (bài này)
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




