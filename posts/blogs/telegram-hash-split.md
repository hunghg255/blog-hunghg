---
title: 'Học từ Telegram #55: Map lớn mà không khựng khi nới'
description: 'Map hai triệu phần tử có thể đứng hơn 100ms chỉ vì một lần ghi. TDLib tách bảng băm thành 256 ngăn khi lớn, để mỗi lần nới chỉ dọn vài nghìn phần tử.'
date: '2027-01-01T09:00'
series: telegram
seriesOrder: 55
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-hash-split.png
tags: ['telegram', 'data-structures', 'performance', 'hashmap', 'latency']
---

`map.set(key, value)` là O(1). Trung bình là vậy. Nhưng khi bảng băm đầy, nó phải xin vùng nhớ lớn gấp đôi và chép **tất cả** sang. Với hai triệu phần tử, lần ghi xui xẻo đó tôi đo được hơn 100ms: sáu khung hình mất hút, chỉ vì một dòng code ai cũng nghĩ là miễn phí.

TDLib giữ trong bộ nhớ mọi người dùng, mọi chat, mọi file nó từng thấy. Một bot lớn có hàng triệu. Họ viết `WaitFreeHashMap`, khoảng 150 dòng bọc ngoài bảng băm thường, chỉ để **không có lần ghi nào chậm**.

> [!TIP]
> **Tóm tắt**
> - Bảng nhỏ thì là một Map bình thường. Tới ngưỡng (4.096) thì tách thành 256 Map con, một lần duy nhất.
> - Từ đó mỗi Map con tự lớn. Lần nới nào cũng chỉ đụng vài nghìn phần tử.
> - Ngưỡng của các Map con **lệch nhau một chút**, để chúng không cùng tách một lúc.
> - Cái giá: tổng thời gian chậm hơn. Đổi trung bình lấy trường hợp xấu nhất.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-hash-split" title="Demo tg-hash-split" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-hash-split" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSplitMap.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSplitMap.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo** và chờ vài giây. Mỗi vạch là một lần ghi lâu hơn 1ms, vạch cao là lâu. Map thường có vài vạch rất cao, cách nhau gấp đôi. SplitMap không có các vạch nới đó, nhưng cả hai đều có vạch do bộ dọn rác xen vào. Nhìn cả ô "tổng thời gian": SplitMap thua ở đó. Số đo là thật, trên máy bạn, nên mỗi lần một khác.

## Telegram làm thế nào?

### Hai trạng thái

[WaitFreeHashMap](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/WaitFreeHashMap.h#L18-L33) hoặc là một bảng thường, hoặc là 256 bảng con cùng kiểu với chính nó. Ghi thì [đi tới đúng bảng rồi kiểm ngưỡng](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/WaitFreeHashMap.h#L59-L68):

```cpp
default_map_[key] = std::move(value);
if (default_map_.size() == max_storage_size_) {
  split_storage();
}
```

### Tách

[split_storage](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/WaitFreeHashMap.h#L43-L56) có hai chi tiết nhỏ mà thiếu là hỏng:

```cpp
uint32 next_hash_mult = hash_mult_ * 1000000007;
for (uint32 i = 0; i < MAX_STORAGE_COUNT; i++) {
  auto &map = wait_free_storage_->maps_[i];
  map.hash_mult_ = next_hash_mult;
  map.max_storage_size_ = DEFAULT_STORAGE_SIZE + i * next_hash_mult % DEFAULT_STORAGE_SIZE;
}
```

**Số nhân đổi theo tầng.** Mọi khoá trong bảng con số 7 đều có cùng kết quả băm ở tầng trên. Tầng dưới mà băm y như vậy thì tất cả lại rơi vào ngăn số 7.

**Ngưỡng lệch nhau**, từ 4.096 tới gần 8.192. Khoá rải đều nên 256 bảng con đầy gần như cùng lúc; cùng ngưỡng thì cả 256 sẽ tách trong một quãng rất ngắn, và cú khựng quay trở lại dưới dạng khác.

Tên "wait free" ở đây nói về chuyện không phải chờ một lần nới dài, không phải về nhiều luồng; lớp này không có khoá hay biến nguyên tử nào.

Trong các header của TDLib có 61 chỗ khai báo kiểu này: danh sách người dùng, kênh, sticker, file, trang web xem trước…

## Cơ chế bên dưới

Chi phí nới của bảng thường là 1, 2, 4, 8… tới N. Cộng lại chia đều ra thì vẫn O(1) mỗi lần ghi, nên sách nói O(1). Nhưng người dùng không cảm nhận trung bình, họ cảm nhận **một khung hình**.

Tôi đo ghi 3 triệu khoá bằng Node 22 trên một máy Linux:

| | Map thường | SplitMap |
| --- | --- | --- |
| lần ghi chậm nhất | 107,5ms (khi có 2²¹ phần tử) | khoảng 13ms |
| lần nới ở 2²⁰ và 2¹⁹ | 44ms và 21ms | không có |
| tổng thời gian | 1.193ms | 1.983ms |

Số của SplitMap gồm cả những lần bộ dọn rác xen vào, nên 13ms không hẳn do tách. Trình duyệt và máy khác sẽ ra số khác. Tôi chạy thử demo một lần trong Chromium với 1,5 triệu khoá thì khoảng cách hẹp hơn nhiều: 28,7ms so với 21,8ms. Cú 21,8ms của SplitMap nhiều khả năng là do bộ dọn rác, thứ mà tách bảng không giúp được. Đo trên máy của bạn rồi hãy quyết định.

## Viết lại

```ts title=src/lib/tgSplitMap.ts
/** Mỗi tầng trộn bằng một số nhân khác: dùng lại cùng hàm băm thì cả nghìn khoá lại rơi chung một ngăn. */
private childFor(key: number) {
  let h = Math.imul(key ^ (key / 2 ** 32), this.salt | 1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return this.children![(h ^ (h >>> 13)) & (CHILDREN - 1)];
}

private home(key: number) {
  let node: SplitMap<V> = this;
  while (node.children) node = node.childFor(key);
  return node;
}

set(key: number, value: V) {
  const node = this.home(key);
  node.own!.set(key, value);
  if (node.own!.size >= node.limit) node.split();
}

private split() {
  const salt = Math.imul(this.salt, 1_000_000_007);
  // ngưỡng mỗi ngăn lệch nhau một chút: bằng nhau hết thì các ngăn sẽ đầy, và tách, gần như cùng lúc
  this.children = Array.from({ length: CHILDREN }, (_, i) => new SplitMap<V>(salt, BASE_LIMIT + ((i * (salt >>> 0)) % BASE_LIMIT)));
  for (const [key, value] of this.own!) this.childFor(key).own!.set(key, value);
  this.own = undefined;
}
```

::: spoiler Xem toàn bộ src/lib/tgSplitMap.ts

```ts title=src/lib/tgSplitMap.ts
/**
 * Map lớn bao nhiêu thì một lần ghi cũng chỉ dọn lại vài nghìn phần tử. Theo ý tưởng WaitFreeHashMap của TDLib
 * (tdutils/td/utils/WaitFreeHashMap.h). Viết lại từ đầu cho khoá là số nguyên.
 */
const CHILDREN = 256;
const BASE_LIMIT = 4096;

export class SplitMap<V> {
  private own: Map<number, V> | undefined = new Map();
  private children: SplitMap<V>[] | undefined;
  private salt: number;
  private limit: number;

  constructor(salt = 1, limit = BASE_LIMIT) {
    this.salt = salt;
    this.limit = limit;
  }

  /** Mỗi tầng trộn bằng một số nhân khác: dùng lại cùng hàm băm thì cả nghìn khoá lại rơi chung một ngăn. */
  private childFor(key: number) {
    let h = Math.imul(key ^ (key / 2 ** 32), this.salt | 1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return this.children![(h ^ (h >>> 13)) & (CHILDREN - 1)];
  }

  private home(key: number) {
    let node: SplitMap<V> = this;
    while (node.children) node = node.childFor(key);
    return node;
  }

  get(key: number) {
    return this.home(key).own!.get(key);
  }
  delete(key: number) {
    return this.home(key).own!.delete(key);
  }

  set(key: number, value: V) {
    const node = this.home(key);
    node.own!.set(key, value);
    if (node.own!.size >= node.limit) node.split();
  }

  private split() {
    const salt = Math.imul(this.salt, 1_000_000_007);
    // ngưỡng mỗi ngăn lệch nhau một chút: bằng nhau hết thì các ngăn sẽ đầy, và tách, gần như cùng lúc
    this.children = Array.from({ length: CHILDREN }, (_, i) => new SplitMap<V>(salt, BASE_LIMIT + ((i * (salt >>> 0)) % BASE_LIMIT)));
    for (const [key, value] of this.own!) this.childFor(key).own!.set(key, value);
    this.own = undefined;
  }

  get size(): number {
    return this.own ? this.own.size : this.children!.reduce((sum, child) => sum + child.size, 0);
  }

  *[Symbol.iterator](): IterableIterator<[number, V]> {
    if (this.own) yield* this.own;
    else for (const child of this.children!) yield* child;
  }
}
```

:::

## Đi qua code

- **`home` là vòng lặp, không đệ quy.** Hai tầng đã chứa được 256 × 4.096 ≈ một triệu, ba tầng được hơn 268 triệu.
- **`key ^ (key / 2 ** 32)`** trộn phần cao của khoá, vì phép bit của JavaScript chỉ nhìn 32 bit thấp. Thiếu nó thì hai khoá chỉ khác phần cao luôn vào cùng ngăn.
- **`this.own = undefined`** sau khi tách để vùng nhớ của bảng lớn được thu lại.
- **`size` đi cộng mọi ngăn**, chậm hơn `map.size`. Gọi nhiều thì giữ một bộ đếm.

**Khác bản gốc:** chỉ nhận khoá là số. TDLib nhận mọi kiểu có hàm băm. Map của JavaScript tự băm khoá bên trong, mình không đọc được kết quả đó, nên khoá chuỗi thì phải tự băm thêm một lần.

## Edge case và cạm bẫy

- **Dưới vài trăm nghìn phần tử thì đừng dùng.** Map thường nhanh hơn và lần nới lớn nhất chỉ vài mili giây.
- **Mất thứ tự chèn.** Map giữ thứ tự, SplitMap duyệt theo ngăn.
- **Xoá không gộp lại.** Xoá hết vẫn còn 256 Map rỗng.
- **Nạp một lần** (dựng cả bảng lúc khởi động) thì tổng thời gian mới là thứ cần quan tâm, và Map thường thắng. `new Map(entries)` cũng vậy.

## Dùng trong dự án

Trên web, chỗ hay gặp nhất là vòng vẽ: trò chơi, bản đồ, bảng tính, biểu đồ, nơi có một Map lớn dần theo thời gian trong luồng chính. Trước khi đổi cấu trúc, thử hai cách rẻ hơn: chuyển Map sang worker, hoặc dùng mảng `TypedArray` với chỉ số nếu khoá là số nhỏ liên tục.

Bài học chung lớn hơn cái Map: khi một việc thỉnh thoảng rất chậm, hãy tìm xem nó đang **gom nợ** ở đâu, rồi chia nhỏ khoản nợ đó.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgSplitMap.test.ts
import { describe, expect, it } from 'vitest';
import { SplitMap } from './tgSplitMap';

describe('split map', () => {
  it('giữ đủ dữ liệu qua nhiều lần tách', () => {
    const map = new SplitMap<number>();
    for (let i = 0; i < 300_000; i++) map.set(i * 977, i);
    expect(map.size).toBe(300_000);
    for (let i = 0; i < 300_000; i += 1231) expect(map.get(i * 977)).toBe(i);
    expect(map.get(-5)).toBe(undefined);
    expect(map.delete(977)).toBe(true);
    expect([...map].length).toBe(299_999);
  });

  it('khoá lớn hơn 32 bit vẫn phân biệt được', () => {
    const map = new SplitMap<string>();
    map.set(2 ** 40 + 1, 'a');
    map.set(1, 'b');
    expect(map.get(2 ** 40 + 1)).toBe('a');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Redis** giải cùng bài toán bằng cách khác: giữ hai bảng song song và chuyển dần vài ngăn sau mỗi lệnh. Không có lần nào chậm, nhưng mỗi lần đọc phải xem cả hai bảng.
- **Map của Go** cũng chuyển dần trong nhiều năm; bản mới dùng kiểu Swiss table chia thành nhiều bảng nhỏ, rất gần ý của TDLib.
- **Immutable.js** dùng cây 32 nhánh (HAMT), không bao giờ nới, đổi lại mọi lần đọc đều chậm hơn.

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
- **#55 Map lớn mà không khựng khi nới** (bài này)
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
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
