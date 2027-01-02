---
title: 'Học từ Telegram #72: Nghìn hẹn giờ, một setTimeout'
description: 'Mỗi ô một setTimeout thì dời nghìn lần là nghìn lần gọi trình duyệt. TDLib xếp mọi hẹn giờ vào một heap bốn con, biết vị trí từng cái, và chỉ đặt lại đồng hồ thật khi mốc sớm nhất đổi.'
date: '2027-01-01T14:26'
series: telegram
seriesOrder: 72
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-timer-heap.png
tags: ['telegram', 'performance', 'data-structures', 'scheduling', 'algorithm']
---

"Đang gõ…" phải tắt sau vài giây nếu không có tin mới. Trạng thái online hết hạn. Tin tự huỷ. Bản nháp lưu sau khi ngừng gõ. Trong app chat, mỗi cuộc trò chuyện có vài hẹn giờ, và phần lớn bị **dời** chứ không bao giờ chạy tới cùng.

Viết bằng `setTimeout` thì mỗi lần dời là một `clearTimeout` và một `setTimeout`. Mỗi lần gọi đều đi ra ngoài JavaScript. Với vài chục cái thì không sao. Với hàng nghìn cái bị dời liên tục, như khi chuột lướt trên lưới hay tin realtime dồn dập, thì thấy được.

> [!TIP]
> **Tóm tắt**
> - Gom mọi hẹn giờ cùng loại vào một heap. Đặt **một** `setTimeout` cho mốc sớm nhất.
> - Heap kèm bảng khoá → vị trí, để dời hay huỷ không phải đi tìm.
> - Mỗi nút **4 con** thay vì 2: cây thấp đi một nửa, và dời ra xa, việc hay gặp nhất, nhanh hơn rõ rệt.
> - Chỉ gọi tới trình duyệt khi mốc sớm nhất thật sự đổi.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-timer-heap" title="Demo tg-timer-heap" loading="lazy" style="height: 740px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-timer-heap" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgTimerHeap.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgTimerHeap.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Rê chuột qua lưới, hoặc bấm **Chạm ngẫu nhiên** trên điện thoại, và nhìn hai con số. Số lần đặt tăng theo từng cử động, số lần gọi `setTimeout` thật tăng chậm hơn nhiều. Sau đó chọn số hẹn giờ đang chờ và bấm **Đo** để so với `setTimeout` thật.

## Telegram làm thế nào?

### Nút biết mình đang ở đâu

Heap trong sách giỏi lấy phần tử nhỏ nhất, nhưng không biết một phần tử cụ thể nằm chỗ nào. [Heap.h](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/Heap.h#L12-L27) sửa bằng bốn byte: mỗi `HeapNode` giữ `pos_`, vị trí của nó trong mảng. Heap dời ai thì cập nhật `pos_` của người đó.

Cũng ở dòng đó: `template <class KeyT, int K = 4>`. Mặc định là 4 con.

Từ đó, [fix](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/Heap.h#L64-L74) đổi giờ của một nút đang ở giữa heap mà không cần lấy ra rồi bỏ vào lại.

### Một đồng hồ cho cả nhóm

[MultiTimeout::set_timeout_at](https://github.com/tdlib/td/blob/61f2c63ee8/tdactor/td/actor/MultiTimeout.cpp#L17-L35) là nơi tiết kiệm thật sự:

```cpp
bool need_update_timeout = heap_node->is_top();
timeout_queue_.fix(timeout, heap_node);
if (need_update_timeout || heap_node->is_top()) {
  update_timeout("set_timeout");
}
```

Chỉ khi nút này **đang** hoặc **vừa thành** sớm nhất thì mới đụng tới đồng hồ bên ngoài. Dời cái thứ 500 thì chỉ là vài phép so sánh.

TDLib dùng lớp này khắp nơi. Các file header trong `td/telegram` khai báo 55 `MultiTimeout`. Riêng [MessagesManager](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.h#L3481-L3492) có một cái cho lưu nháp, một cái cho gửi lượt xem, một cái cho tắt "đang gõ", một cái cho dọn chat khỏi bộ nhớ… Mỗi cái quản mọi cuộc trò chuyện cùng lúc.

### Rồi heap lại nằm trong heap

Đồng hồ bên ngoài của `MultiTimeout` cũng không phải đồng hồ hệ điều hành. Nó là một nút trong [timeout_queue_](https://github.com/tdlib/td/blob/61f2c63ee8/tdactor/td/actor/impl/Scheduler-decl.h#L232) của bộ lập lịch, lại một `KHeap` nữa. Cả tiến trình cuối cùng chỉ ngủ tới một mốc duy nhất.

### Lấy hết ra rồi mới gọi

[timeout_expired](https://github.com/tdlib/td/blob/61f2c63ee8/tdactor/td/actor/MultiTimeout.cpp#L89-L107) lấy **toàn bộ** khoá đã hết giờ, đặt lại đồng hồ cho phần còn lại, rồi mới gọi từng callback. Callback có quyền đặt hẹn giờ mới cho chính khoá đó. Vừa lấy vừa gọi thì có thể lặp mãi.

## Cơ chế bên dưới

Heap có hai đường đi, giá khác nhau:

| thao tác | đi đâu | so sánh mỗi tầng | số tầng với 100.000 nút |
| --- | --- | --- | --- |
| dời sớm hơn | lên | 1 | 17 (2 con), 9 (4 con) |
| dời muộn hơn | xuống | K | 17 × 2, 9 × 4 |

Nhìn bảng thì đi xuống tốn số phép so sánh như nhau. Nhưng bốn con nằm sát nhau trong mảng nên CPU nạp một lần là đủ, còn mỗi tầng là một chỗ mới. Ít tầng thắng. Hẹn giờ mới lại thường là mốc muộn nhất, nằm gần đáy, và gần như không phải đi đâu.

Đo 300.000 lần dời, Node 22, Xeon 2,1 GHz:

| | 1.000 cái đang chờ | 100.000 cái đang chờ |
| --- | --- | --- |
| `clearTimeout` + `setTimeout` | 179 ms | 403 ms |
| heap 2 con | 37 ms | 94 ms |
| heap 4 con | 22 ms | 60 ms |
| heap 8 con | 19 ms | 56 ms |

Từ 2 lên 4 con được lợi nhiều, lên 8 thì gần như hết. Trong trình duyệt thì chênh hơn nhiều, vì `setTimeout` ở đó phải đi ra khỏi V8. Chromium trên máy ảo, 100.000 lần dời với 10.000 cái đang chờ: `setTimeout` thật 219 ms, heap 2 con 12,7 ms, heap 4 con 8,8 ms.

## Viết lại

```ts title=src/lib/tgTimerHeap.ts
/** Đặt mới, hoặc dời hẹn giờ đang có. */
set(key: number, at: number) {
  const found = this.positions.get(key);
  const position = found ?? this.keys.length;
  const old = found === undefined ? Infinity : this.times[position];
  if (at < old) this.up(position, key, at);
  else this.down(position, key, at);
}

private down(position: number, key: number, at: number) {
  for (;;) {
    const first = position * this.arity + 1;
    const end = Math.min(first + this.arity, this.keys.length);
    let best = -1;
    let bestTime = at;
    for (let child = first; child < end; child++) {
      if (this.times[child] < bestTime) {
        bestTime = this.times[child];
        best = child;
      }
    }
    if (best < 0) break;
    this.place(position, this.keys[best], bestTime);
    position = best;
  }
  this.place(position, key, at);
}

private arm() {
  const next = this.heap.next;
  if (next === this.armedFor) return;
  clearTimeout(this.handle);
  this.armedFor = next;
  if (next === Infinity) return;
  this.armed++;
  this.handle = setTimeout(() => {
    this.armedFor = Infinity;
    // callback có thể đặt hẹn giờ mới, nên lấy hết danh sách ra trước rồi mới gọi
    for (const key of this.heap.takeExpired(performance.now())) this.fire(key);
    this.arm();
  }, Math.min(MAX_DELAY, Math.max(0, next - performance.now())));
}
```

::: spoiler Xem toàn bộ src/lib/tgTimerHeap.ts

```ts title=src/lib/tgTimerHeap.ts
/**
 * Hàng nghìn hẹn giờ, một setTimeout. Heap mỗi nút K con, kèm bảng "khoá → vị trí" để dời hoặc huỷ
 * một hẹn giờ mà không phải tìm. Theo ý tưởng KHeap và MultiTimeout của TDLib. Viết lại từ đầu.
 */
export class TimerHeap {
  private times: number[] = [];
  private keys: number[] = [];
  private positions = new Map<number, number>();
  private arity: number;

  constructor(arity = 4) {
    this.arity = arity;
  }

  get size() {
    return this.keys.length;
  }
  /** mốc sớm nhất, Infinity khi rỗng */
  get next() {
    return this.times.length ? this.times[0] : Infinity;
  }

  /** Đặt mới, hoặc dời hẹn giờ đang có. */
  set(key: number, at: number) {
    const found = this.positions.get(key);
    const position = found ?? this.keys.length;
    const old = found === undefined ? Infinity : this.times[position];
    if (at < old) this.up(position, key, at);
    else this.down(position, key, at);
  }

  cancel(key: number) {
    const position = this.positions.get(key);
    if (position === undefined) return false;
    this.removeAt(position);
    return true;
  }

  /** Lấy ra mọi khoá đã tới giờ, theo thứ tự giờ. */
  takeExpired(now: number) {
    const expired: number[] = [];
    while (this.size && this.next <= now) {
      expired.push(this.keys[0]);
      this.removeAt(0);
    }
    return expired;
  }

  private removeAt(position: number) {
    this.positions.delete(this.keys[position]);
    const key = this.keys.pop()!;
    const at = this.times.pop()!;
    if (position === this.keys.length) return;
    // phần tử cuối lấp vào chỗ trống, rồi đi lên hoặc đi xuống
    const parent = Math.floor((position - 1) / this.arity);
    if (position > 0 && at < this.times[parent]) this.up(position, key, at);
    else this.down(position, key, at);
  }

  private place(position: number, key: number, at: number) {
    this.keys[position] = key;
    this.times[position] = at;
    this.positions.set(key, position);
  }

  private up(position: number, key: number, at: number) {
    while (position > 0) {
      const parent = Math.floor((position - 1) / this.arity);
      if (this.times[parent] <= at) break;
      this.place(position, this.keys[parent], this.times[parent]);
      position = parent;
    }
    this.place(position, key, at);
  }

  private down(position: number, key: number, at: number) {
    for (;;) {
      const first = position * this.arity + 1;
      const end = Math.min(first + this.arity, this.keys.length);
      let best = -1;
      let bestTime = at;
      for (let child = first; child < end; child++) {
        if (this.times[child] < bestTime) {
          bestTime = this.times[child];
          best = child;
        }
      }
      if (best < 0) break;
      this.place(position, this.keys[best], bestTime);
      position = best;
    }
    this.place(position, key, at);
  }
}

const MAX_DELAY = 2 ** 31 - 1; // setTimeout giữ số ms trong 32 bit có dấu: lớn hơn là chạy ngay lập tức

/** Bọc heap bằng đúng một setTimeout, chỉ đặt lại khi mốc sớm nhất đổi. */
export class TimerQueue {
  private heap = new TimerHeap();
  private armedFor = Infinity;
  private handle: ReturnType<typeof setTimeout> | undefined;
  private fire: (key: number) => void;
  /** số lần gọi setTimeout thật */
  armed = 0;

  constructor(fire: (key: number) => void) {
    this.fire = fire;
  }

  get size() {
    return this.heap.size;
  }
  set(key: number, delay: number) {
    this.heap.set(key, performance.now() + delay);
    this.arm();
  }
  cancel(key: number) {
    if (this.heap.cancel(key)) this.arm();
  }
  clear() {
    clearTimeout(this.handle);
    this.heap = new TimerHeap();
    this.armedFor = Infinity;
  }

  private arm() {
    const next = this.heap.next;
    if (next === this.armedFor) return;
    clearTimeout(this.handle);
    this.armedFor = next;
    if (next === Infinity) return;
    this.armed++;
    this.handle = setTimeout(() => {
      this.armedFor = Infinity;
      // callback có thể đặt hẹn giờ mới, nên lấy hết danh sách ra trước rồi mới gọi
      for (const key of this.heap.takeExpired(performance.now())) this.fire(key);
      this.arm();
    }, Math.min(MAX_DELAY, Math.max(0, next - performance.now())));
  }
}
```

:::

## Đi qua code

- **Hai mảng song song.** `times` toàn số nên V8 lưu chúng liền nhau. Một mảng object thì mỗi lần so lại nhảy đi chỗ khác.
- **`up` và `down` mang theo phần tử** thay vì đổi chỗ từng cặp. Nó chỉ được đặt xuống một lần, ở nơi cuối cùng.
- **`removeAt` lấp bằng phần tử cuối**, và phần tử đó có thể phải đi **lên**, không chỉ đi xuống. Đây là lỗi hay gặp nhất khi tự viết hàm xoá giữa heap.
- **`arm` so với `armedFor`.** Đây là bản dịch của `is_top()`: mốc sớm nhất không đổi thì không làm gì.
- **Chặn ở 2³¹ − 1 ms.** `setTimeout` dài hơn 24,8 ngày sẽ tràn số và chạy **ngay lập tức**. Chặn lại thì nó thức dậy, thấy chưa ai tới giờ, rồi ngủ tiếp.

**Khác bản gốc:** TDLib gắn `pos_` vào chính phần tử, JavaScript dùng `Map` từ khoá sang vị trí. Phần lớn thời gian còn lại nằm ở `Map` đó.

## Edge case và cạm bẫy

- **Tab nằm nền.** Trình duyệt giãn hẹn giờ còn một lần mỗi giây, hoặc mỗi phút. Khi chạy lại, `takeExpired` lấy ra cả loạt. Callback phải chịu được việc bị gọi muộn và dồn.
- **Máy ngủ.** `performance.now()` có thể đứng lại khi máy ngủ, tuỳ hệ điều hành. Hẹn theo giờ thật (hết hạn phiên lúc 9:00) thì dùng `Date.now()`.
- **Callback ném lỗi** sẽ bỏ qua các khoá phía sau trong cùng lượt. Bọc `try` quanh `fire` nếu các khoá không liên quan nhau.
- **Chính xác tới từng mili giây** thì không có. `setTimeout` lồng nhau trên 5 tầng bị giãn tối thiểu 4 ms.

## Dùng trong dự án

Dấu hiệu nên dùng: bạn có một `Map<id, timeoutId>` và nó lớn. Ví dụ: thông báo tự tắt, hiệu ứng hover trên bảng lớn, hết hạn của từng mục trong cache, trạng thái online của danh sách bạn bè, debounce **theo từng ô** trong bảng tính.

Với một debounce đơn lẻ thì `setTimeout` là đúng. Đừng kéo heap vào.

## Kiểm thử

Hai tầng nên kiểm riêng. `TimerHeap` không biết gì về thời gian thật, nên kiểm nó bằng số. `TimerQueue` dùng đồng hồ giả.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgTimerHeap.test.ts
import { describe, expect, it } from 'vitest';
import { TimerHeap, TimerQueue } from './tgTimerHeap';

describe('TimerHeap', () => {
  it('sau nhiều lần đặt, dời, huỷ vẫn lấy ra đúng thứ tự', () => {
    const heap = new TimerHeap();
    const real = new Map<number, number>();
    for (let i = 0; i < 20_000; i++) {
      const key = Math.floor(Math.random() * 800);
      if (Math.random() < 0.3) expect(heap.cancel(key)).toBe(real.delete(key));
      else {
        const at = Math.random();
        heap.set(key, at);
        real.set(key, at);
      }
    }
    const expected = [...real].sort((a, b) => a[1] - b[1]).map(([key]) => key);
    expect(heap.takeExpired(Infinity)).toEqual(expected);
    expect(heap.size).toBe(0);
  });
});

describe('TimerQueue', () => {
  it('mười nghìn hẹn giờ xa chỉ cần một setTimeout', () => {
    const queue = new TimerQueue(() => {});
    queue.set(0, 1000);
    for (let key = 1; key < 10_000; key++) queue.set(key, 2000 + key);
    expect(queue.armed).toBe(1);
    queue.clear();
  });

  it('hẹn 30 ngày không nổ ngay', async () => {
    const fired: number[] = [];
    const queue = new TimerQueue((key) => fired.push(key));
    queue.set(1, 30 * 24 * 3600 * 1000);
    queue.set(2, 5);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(fired).toEqual([2]);
    queue.clear();
  });
});
```

:::

## So với thư viện và chuẩn web

- **Bánh xe thời gian** (Kafka, Netty, kernel Linux) chia mốc vào các ngăn theo giây. Dời là O(1), đổi lại mốc bị làm tròn. Hợp khi có hàng triệu cái và sai vài chục mili giây không sao.
- **`scheduler.postTask(fn, { delay })`** vẫn là mỗi việc một hẹn giờ, chỉ thêm mức ưu tiên.
- **[Facebook #187](/blogs/facebook-presence-expiry-timers)** đặt một hẹn giờ cho mỗi người đang online. Cách ở đây gom tất cả vào một.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#72 Nghìn hẹn giờ, một setTimeout** (bài này)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
