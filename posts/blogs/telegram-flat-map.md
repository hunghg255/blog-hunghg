---
title: 'Học từ Telegram #71: Bảng băm phẳng: bỏ con trỏ, khoá nằm liền nhau'
description: 'Map của JavaScript giữ một triệu id tốn 45 MB. TDLib tự viết bảng băm phẳng cho toàn bộ code, đụng ngăn thì sang ngăn kế. Viết lại bằng typed array thì còn 25 MB và tìm nhanh hơn từ hai tới bốn lần.'
date: '2027-01-01T14:24'
series: telegram
seriesOrder: 71
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-flat-map.png
tags: ['telegram', 'performance', 'data-structures', 'memory', 'algorithm']
---

[Bài 55](/blogs/telegram-hash-split) kể cách TDLib giữ bảng băm khỏi khựng khi nới. Bài này lùi lại một bước: **bản thân cái bảng** trông thế nào. Trong các thư mục chính của TDLib tôi đếm được 460 dòng dùng `FlatHashMap` và 28 dòng dùng `std::unordered_map`. Họ đã thay gần hết loại có sẵn.

Lý do nằm ở bộ nhớ. Bảng băm trong thư viện chuẩn C++ cấp phát riêng từng phần tử và nối chúng bằng con trỏ. Mỗi lần tìm là nhảy tới một chỗ ngẫu nhiên, và CPU đứng chờ RAM. Bảng phẳng đặt mọi thứ trong một mảng.

> [!TIP]
> **Tóm tắt**
> - Mọi khoá nằm trong **một mảng** dài 2ⁿ. Ngăn của khoá bị chiếm thì thử ngăn kế tiếp, tới khi gặp ngăn trống.
> - Không để bảng đầy quá 3/5, vì đường đi dài ra rất nhanh khi gần đầy.
> - Xoá mà không để lại dấu "đã xoá": kéo các khoá phía sau lùi vào lấp chỗ trống.
> - Với khoá là số, hai typed array thắng `Map` cả về tốc độ lẫn bộ nhớ. Dưới vài nghìn phần tử thì cứ dùng `Map`.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-flat-map" title="Demo tg-flat-map" loading="lazy" style="height: 620px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-flat-map" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFlatMap.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFlatMap.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn số khoá rồi bấm **Đo**. Thử 1.000 trước để thấy gần như không khác biệt, rồi 1.000.000.

## Telegram làm thế nào?

### Tìm: đi tới khi gặp ngăn trống

[find_impl](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashTable.h#L449-L464) là toàn bộ việc tìm kiếm:

```cpp
auto bucket = calc_bucket(key);
while (true) {
  auto &node = nodes_[bucket];
  if (node.empty()) {
    return nullptr;
  }
  if (EqT()(node.key(), key)) {
    return &node;
  }
  next_bucket(bucket);
}
```

`next_bucket` là cộng 1 rồi quay vòng. Nó gần như miễn phí: CPU nạp bộ nhớ theo khối 64 byte, nên ngăn bên cạnh thường đã nằm sẵn trong bộ nhớ đệm.

Khoá phải được trộn trước. [randomize_hash](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/HashTableUtils.h#L21-L28) nhân và xor vài lần, vì id của Telegram hay liền nhau. Không trộn thì chúng nằm thành một dãy dài và ai tới sau cũng phải đi hết dãy.

### Nới ở mức 3/5

[emplace](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashTable.h#L306-L330) nới gấp đôi khi `used_node_count_ * 5 >= bucket_count_mask_ * 3`. Ngược lại, [try_shrink](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashTable.h#L466-L472) thu nhỏ khi bảng đầy chưa tới 1/10. Hai ngưỡng cách xa nhau để việc thêm bớt quanh một mức không làm bảng nới rồi co liên tục.

### Xoá: kéo hàng lên

Xoá trong bảng kiểu này có bẫy. Chỉ cần làm trống ngăn là những khoá đi vòng qua nó sẽ **biến mất**, vì lượt tìm dừng ở ngăn trống. Nhiều bảng đánh dấu "đã xoá", rồi dấu tích lại làm chậm mọi lượt tìm.

[erase_node](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashTable.h#L509-L548) đi tiếp từ ngăn vừa trống. Gặp khoá nào mà ngăn gốc của nó không nằm giữa chỗ trống và chỗ nó đang đứng, thì kéo khoá đó lùi vào, và chỗ nó vừa rời lại thành chỗ trống mới.

### Bắt đầu duyệt ở chỗ ngẫu nhiên

[begin_impl](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashTable.h#L436-L447) chọn **ngẫu nhiên** ngăn bắt đầu khi duyệt. Có hai lợi ích. Không ai lỡ viết code dựa vào thứ tự. Và nó tránh một cái bẫy mà tôi đo được: lấy khoá từ bảng này theo thứ tự ngăn rồi đổ sang bảng khác nhỏ hơn, các khoá dồn vào cùng một đoạn. Chép một triệu khoá theo cách đó mất 191 ms, báo trước kích thước thì còn 51 ms.

## Cơ chế bên dưới

`Map` của V8 cũng là bảng băm, nhưng phải giữ thứ tự thêm vào và chứa được khoá loại nào cũng xong. Id người dùng Telegram vượt quá 2³¹, nên mỗi id trong `Map` thành một số thực nằm riêng trên heap.

Đo với một triệu id lớn hơn 2³², Node 22, Xeon 2,1 GHz:

| việc | `Map` | `FlatMap` |
| --- | --- | --- |
| thêm 1 triệu | 288 ms | 110 ms |
| tìm trúng 1 triệu | 347 ms | 73 ms |
| tìm trượt 1 triệu | 323 ms | 82 ms |
| xoá một nửa | 104 ms | 55 ms |
| bộ nhớ | 45,4 MB | 25,2 MB |

25,2 MB của `FlatMap` là 2.097.152 ngăn, mỗi ngăn 12 byte, dù hơn nửa số ngăn đang trống. Cả hai con số đều đã gồm các id.

Khoảng cách phụ thuộc kích thước. Trong Chromium với 300.000 id, tìm trúng là 24 ms so với 13,8 ms, tức chưa tới hai lần. Bảng càng lớn hơn bộ nhớ đệm của CPU thì bảng phẳng càng lợi.

## Viết lại

```ts title=src/lib/tgFlatMap.ts
/** Ngăn đang giữ khoá, hoặc ngăn trống đầu tiên gặp trên đường đi. */
private slotOf(key: number) {
  let slot = hash(key) & this.mask;
  while (this.keys[slot] !== EMPTY && this.keys[slot] !== key) slot = (slot + 1) & this.mask;
  return slot;
}

set(key: number, value: number) {
  let slot = this.slotOf(key);
  if (this.keys[slot] === EMPTY) {
    // đầy quá 3/5 thì nới: đường đi dài ra rất nhanh khi bảng gần đầy
    if (this.used * 5 >= this.mask * 3) {
      this.resize(this.keys.length * 2);
      slot = this.slotOf(key);
    }
    this.keys[slot] = key;
    this.used++;
  }
  this.values[slot] = value;
}

delete(key: number) {
  let hole = this.slotOf(key);
  if (this.keys[hole] === EMPTY) return false;
  this.used--;
  // Không để lại dấu "đã xoá": kéo các khoá phía sau lùi vào chỗ trống, miễn là chúng không lùi quá ngăn gốc.
  for (let slot = (hole + 1) & this.mask; this.keys[slot] !== EMPTY; slot = (slot + 1) & this.mask) {
    const home = hash(this.keys[slot]) & this.mask;
    const fromHome = (slot - home) & this.mask;
    const fromHole = (slot - hole) & this.mask;
    if (fromHome < fromHole) continue;
    this.keys[hole] = this.keys[slot];
    this.values[hole] = this.values[slot];
    hole = slot;
  }
  this.keys[hole] = EMPTY;
  return true;
}
```

::: spoiler Xem toàn bộ src/lib/tgFlatMap.ts

```ts title=src/lib/tgFlatMap.ts
/**
 * Bảng băm phẳng cho khoá là số nguyên: mọi khoá nằm liền nhau trong một mảng, đụng ngăn thì đi sang ngăn kế.
 * Theo ý tưởng FlatHashTable của TDLib (tdutils/td/utils/FlatHashTable.h). Viết lại từ đầu bằng typed array.
 *
 * Khoá: số nguyên dương tới 2^53 (0 được dành làm dấu "ngăn trống"). Giá trị: số nguyên 32 bit,
 * thường là chỉ số trỏ vào một mảng khác.
 */
const EMPTY = 0;

/** Trộn bit để các id liền nhau không nằm thành một dãy ngăn liền nhau. */
function hash(key: number) {
  let h = (key ^ (key / 0x1_0000_0000)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

const capacityFor = (count: number) => Math.max(8, 2 ** Math.ceil(Math.log2((count * 5) / 3 + 1)));

export class FlatMap {
  private keys: Float64Array;
  private values: Int32Array;
  private mask: number;
  private used = 0;

  constructor(expected = 0) {
    const capacity = capacityFor(expected);
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
    this.mask = capacity - 1;
  }

  get size() {
    return this.used;
  }
  get bytes() {
    return this.keys.byteLength + this.values.byteLength;
  }

  /** Ngăn đang giữ khoá, hoặc ngăn trống đầu tiên gặp trên đường đi. */
  private slotOf(key: number) {
    let slot = hash(key) & this.mask;
    while (this.keys[slot] !== EMPTY && this.keys[slot] !== key) slot = (slot + 1) & this.mask;
    return slot;
  }

  get(key: number): number | undefined {
    const slot = this.slotOf(key);
    return this.keys[slot] === EMPTY ? undefined : this.values[slot];
  }

  set(key: number, value: number) {
    let slot = this.slotOf(key);
    if (this.keys[slot] === EMPTY) {
      // đầy quá 3/5 thì nới: đường đi dài ra rất nhanh khi bảng gần đầy
      if (this.used * 5 >= this.mask * 3) {
        this.resize(this.keys.length * 2);
        slot = this.slotOf(key);
      }
      this.keys[slot] = key;
      this.used++;
    }
    this.values[slot] = value;
  }

  delete(key: number) {
    let hole = this.slotOf(key);
    if (this.keys[hole] === EMPTY) return false;
    this.used--;
    // Không để lại dấu "đã xoá": kéo các khoá phía sau lùi vào chỗ trống, miễn là chúng không lùi quá ngăn gốc.
    for (let slot = (hole + 1) & this.mask; this.keys[slot] !== EMPTY; slot = (slot + 1) & this.mask) {
      const home = hash(this.keys[slot]) & this.mask;
      const fromHome = (slot - home) & this.mask;
      const fromHole = (slot - hole) & this.mask;
      if (fromHome < fromHole) continue;
      this.keys[hole] = this.keys[slot];
      this.values[hole] = this.values[slot];
      hole = slot;
    }
    this.keys[hole] = EMPTY;
    return true;
  }

  private resize(capacity: number) {
    const { keys, values } = this;
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
    this.mask = capacity - 1;
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] === EMPTY) continue;
      const slot = this.slotOf(keys[i]);
      this.keys[slot] = keys[i];
      this.values[slot] = values[i];
    }
  }

  *entries(): IterableIterator<[number, number]> {
    for (let i = 0; i < this.keys.length; i++) if (this.keys[i] !== EMPTY) yield [this.keys[i], this.values[i]];
  }
}
```

:::

## Đi qua code

- **Hai mảng thay vì một.** Khoá trong `Float64Array`, giá trị trong `Int32Array`. Đường tìm chỉ chạm vào khoá, nên khoá càng nằm sát nhau càng tốt.
- **Giá trị chỉ là số 32 bit.** Muốn lưu object thì để object trong một mảng thường và lưu chỉ số của nó.
- **`slotOf` dùng chung cho tìm, thêm và xoá.** Nó trả về ngăn có khoá, hoặc ngăn trống nơi khoá đáng ra nằm.
- **`(slot - home) & mask`** là khoảng cách có tính quay vòng. TDLib viết hai vòng lặp, một cho đoạn cuối mảng và một cho phần đã quay về đầu. Phép `&` gộp chúng làm một.
- **Báo trước kích thước** khi biết: `new FlatMap(1_000_000)` bỏ được hơn chục lần nới.

**Khác bản gốc:** bản này không thu nhỏ khi vơi, và khoá 0 bị cấm vì nó là dấu "trống". TDLib cũng cấm khoá rỗng, bằng một lệnh `CHECK`.

## Edge case và cạm bẫy

- **Khoá xấu cố ý.** Ai biết hàm băm có thể chọn id cho rơi cùng ngăn. Id do server bạn cấp thì không lo. Khoá do người lạ chọn thì trộn thêm vào `hash` một số ngẫu nhiên sinh lúc khởi động.
- **Đổi bảng trong lúc đang duyệt.** Thêm phần tử có thể nới bảng, và vòng lặp chạy trên mảng cũ. Gom thay đổi lại, làm sau.
- **Chuỗi và object** không nằm được trong typed array. Cách này chỉ dành cho số.
- **Nới vẫn là một lần khựng.** Một triệu phần tử thì lần nới cuối chép nửa triệu khoá. Đó là lúc [bài 55](/blogs/telegram-hash-split) có ích.

## Dùng trong dự án

Nơi hợp: chỉ mục id sang vị trí trong bảng dữ liệu lớn, đồ thị quan hệ, kiểm trùng khi nhập file hàng trăm nghìn dòng, và dữ liệu cần gửi sang worker. Ý cuối đáng kể: hai typed array chuyển sang worker bằng `transfer` không tốn gì, còn `Map` thì bị chép từng phần tử.

Nơi không hợp: gần như mọi chỗ còn lại. Dưới vài nghìn phần tử, `Map` đủ nhanh và ai đọc cũng hiểu.

## Kiểm thử

Viết `Map` song song và làm mấy trăm nghìn việc ngẫu nhiên trên cả hai. Lỗi trong phần xoá chỉ lộ ra khi các dãy khoá chồng lên nhau, nên hãy dùng bảng nhỏ với khoá dày.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFlatMap.test.ts
import { describe, expect, it } from 'vitest';
import { FlatMap } from './tgFlatMap';

describe('FlatMap', () => {
  it('khớp với Map sau 200.000 thao tác ngẫu nhiên', () => {
    const flat = new FlatMap();
    const real = new Map<number, number>();
    for (let i = 0; i < 200_000; i++) {
      // ít khoá thì đụng ngăn và xoá nhiều, đúng chỗ dễ sai nhất
      const key = 1 + Math.floor(Math.random() * 500) * 2 ** 31;
      if (Math.random() < 0.4) expect(flat.delete(key)).toBe(real.delete(key));
      else flat.set(key, i), real.set(key, i);
      const other = 1 + Math.floor(Math.random() * 500) * 2 ** 31;
      expect(flat.get(other)).toBe(real.get(other));
    }
    expect(flat.size).toBe(real.size);
    expect(new Map(flat.entries()).size).toBe(real.size);
  });

  it('đặt chỗ trước thì không phải nới', () => {
    const map = new FlatMap(1000);
    const { bytes } = map;
    for (let id = 1; id <= 1000; id++) map.set(id, id);
    expect(map.bytes).toBe(bytes);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`absl::flat_hash_map`** của Google và `hashbrown` của Rust so 8 hoặc 16 ngăn một lúc bằng lệnh SIMD. Trong TDLib cũng có một bản như vậy ([FlatHashMapChunks.h](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/FlatHashMapChunks.h)) nhưng không được bật.
- **`Map` của V8** giữ thứ tự thêm vào. `FlatMap` thì không, đừng trông cậy vào thứ tự duyệt.
- **WebAssembly** với `hashbrown` là bước tiếp theo nếu typed array vẫn chưa đủ.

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

- **#71 Bảng băm phẳng, khoá nằm liền nhau** (bài này)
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
