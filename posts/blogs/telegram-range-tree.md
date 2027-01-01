---
title: 'Học từ Telegram #73: Kéo vùng chọn trên triệu điểm, tìm min max trong một phần triệu giây'
description: 'Biểu đồ phải tìm lại số lớn nhất và nhỏ nhất ở mỗi lần kéo. Telegram Android dựng sẵn một cây để hỏi khoảng nào cũng nhanh. Viết lại bằng mảng phẳng, và đọc ra vài chỗ bản gốc tính sai hoặc dựng thừa.'
date: '2027-01-01T14:28'
series: telegram
seriesOrder: 73
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-range-tree.png
tags: ['telegram', 'performance', 'data-structures', 'charts', 'algorithm']
---

Mở thống kê của một kênh Telegram, kéo khung chọn bên dưới: biểu đồ phía trên đổi theo ngón tay, và trục dọc co giãn để đường luôn vừa khít. Muốn vậy, **mỗi khung hình** phải biết số lớn nhất và nhỏ nhất trong đoạn đang xem.

Quét một lượt là xong, nếu đoạn đó ngắn. Với một triệu điểm, tôi đo một lần quét mất gần 1 ms, mà biểu đồ có thể có mười đường. Cây ở cuối bài trả lời trong khoảng 1,4 **micro** giây.

> [!TIP]
> **Tóm tắt**
> - Dựng một lần một cây: mỗi nút giữ min và max của hai con. Khoảng bất kỳ là ghép của vài nút.
> - Cả cây nằm gọn trong một mảng dài 2n, không object, không đệ quy.
> - Cũng cây đó giải quyết luôn việc vẽ: mỗi cột điểm ảnh chỉ cần một vạch từ min tới max.
> - Dưới vài nghìn điểm thì quét thẳng đã dư nhanh.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-range-tree" title="Demo tg-range-tree" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-range-tree" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgRangeTree.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgRangeTree.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo hai thanh trượt. Bỏ tích **Dùng cây** rồi kéo lại và nhìn hai con số: trên máy tôi đo, tìm min max từ dưới 1 micro giây lên 1,7 ms, và vẽ đường từ 2,5 ms lên 50 ms. Chỗ thấy khựng là việc vẽ.

## Telegram làm thế nào?

[SegmentTree.java](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/messenger/SegmentTree.java#L8-L37) là cây đoạn kinh điển: mỗi nút giữ `max`, `min` của một đoạn, hai con chia đôi đoạn đó. Dưới 30 phần tử thì nó không dựng cây mà quét.

[BaseChartView](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Charts/BaseChartView.java#L1152-L1175) hỏi cây của từng đường khi khung chọn đổi:

```java
long lineMax = lines.get(j).line.segmentTree.rMaxQ(startXIndex, endXIndex);
```

### Ba chỗ đọc kỹ mới thấy

Đây là phần tôi thích nhất khi đọc code thật.

1. **Dựng cây thừa.** [ChartData](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Charts/data/ChartData.java#L48-L78) gọi `measure()` ở **trong** vòng lặp qua các cột, mà `measure()` lại [dựng cây cho mọi đường đã có](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Charts/data/ChartData.java#L139-L144). Biểu đồ 10 đường thì dựng 1 + 2 + … + 10 = 55 cây để dùng 10.
2. **Giá trị "không có gì" quá nhỏ.** Khi đoạn của nút không giao với đoạn đang hỏi, [rMinQ](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/messenger/SegmentTree.java#L88-L108) trả `Integer.MAX_VALUE`, trong khi dữ liệu là `long`. Nếu mọi giá trị đều trên 2,1 tỉ thì min ra sai. Tương tự, `rMaxQ` trả 0, nên dữ liệu toàn số âm sẽ có max là 0.
3. **Phần cập nhật không ai dùng.** Lớp này có `pendingVal`, `propagate` và `change`, nhưng không có hàm công khai nào để sửa dữ liệu. Chúng chỉ thêm việc cho mỗi bước đi.

Không cái nào làm người dùng khổ: lượt xem của kênh là số dương, và thống kê theo ngày chỉ có vài trăm điểm. Nhưng cả ba đều là thứ rất dễ chép theo.

## Cơ chế bên dưới

Cây không cần object. Đặt lá ở nửa sau của mảng dài 2n, cha của nút `k` là `k >> 1`:

```
chỉ số:   1   2   3   4   5   6   7
          └ gốc       └── lá: giá trị gốc
mảng 4 phần tử [5, 2, 9, 4]:
max       9   5   9   5   2   9   4
```

Hỏi một khoảng là kẹp dần từ hai đầu lên. Mép trái đang là con **phải** thì cha của nó thò ra ngoài khoảng, nên lấy riêng nó rồi bước sang. Mép phải ngược lại. Mỗi tầng chạm nhiều nhất hai nút, nên một triệu điểm là khoảng 40 lần đọc.

Đo bằng Node 22, Xeon 2,1 GHz:

| số điểm | dựng cây | quét cả khoảng | hỏi cây |
| --- | --- | --- | --- |
| 365 | 0,17 ms | 0,0006 ms | 0,0003 ms |
| 20.000 | | 0,015 ms | 0,00035 ms |
| 1.000.000 | 21 ms | 0,95 ms | 0,0014 ms |

Dòng đầu đáng để ý. **Một năm dữ liệu theo ngày thì cây chẳng để làm gì**: quét mất chưa tới một micro giây, và phải hỏi hơn 500 lần mới bù được công dựng. Ngưỡng 30 của Telegram là quá thấp, chỉ là nó không gây hại.

## Viết lại

```ts title=src/lib/tgRangeTree.ts
/** Khoảng [from, to), đóng đầu mở cuối. Khoảng rỗng trả [Infinity, -Infinity]. */
range(from: number, to: number): [min: number, max: number] {
  let low = Infinity;
  let high = -Infinity;
  let left = Math.max(0, from) + this.n;
  let right = Math.min(this.n, to) + this.n;
  for (; left < right; left >>= 1, right >>= 1) {
    // mép trái là con phải: cha của nó thò ra ngoài khoảng, nên lấy riêng nó rồi bước sang
    if (left & 1) {
      low = Math.min(low, this.min[left]);
      high = Math.max(high, this.max[left++]);
    }
    if (right & 1) {
      low = Math.min(low, this.min[--right]);
      high = Math.max(high, this.max[right]);
    }
  }
  return [low, high];
}

/** Gộp mọi điểm rơi vào cùng một cột điểm ảnh thành một vạch min..max. */
columns(from: number, to: number, width: number) {
  const out = new Float64Array(width * 2);
  for (let x = 0; x < width; x++) {
    const start = from + Math.floor(((to - from) * x) / width);
    const end = Math.max(start + 1, from + Math.floor(((to - from) * (x + 1)) / width));
    const [low, high] = this.range(start, end);
    out[x * 2] = low;
    out[x * 2 + 1] = high;
  }
  return out;
}
```

::: spoiler Xem toàn bộ src/lib/tgRangeTree.ts

```ts title=src/lib/tgRangeTree.ts
/**
 * Lớn nhất và nhỏ nhất trong một khoảng bất kỳ của mảng, O(log n) mỗi lần hỏi. Theo ý tưởng SegmentTree mà
 * Telegram Android dùng cho biểu đồ thống kê kênh. Viết lại từ đầu: không đệ quy, không object cho từng nút.
 *
 * Mảng dài 2n: lá i nằm ở n + i, nút k là cha của 2k và 2k + 1.
 */
export class RangeTree {
  private max: Float64Array;
  private min: Float64Array;
  private n: number;

  constructor(values: ArrayLike<number>) {
    const n = (this.n = values.length);
    this.max = new Float64Array(2 * n);
    this.min = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) this.max[n + i] = this.min[n + i] = values[i];
    for (let k = n - 1; k > 0; k--) this.pull(k);
  }

  private pull(k: number) {
    this.max[k] = Math.max(this.max[2 * k], this.max[2 * k + 1]);
    this.min[k] = Math.min(this.min[2 * k], this.min[2 * k + 1]);
  }

  /** Khoảng [from, to), đóng đầu mở cuối. Khoảng rỗng trả [Infinity, -Infinity]. */
  range(from: number, to: number): [min: number, max: number] {
    let low = Infinity;
    let high = -Infinity;
    let left = Math.max(0, from) + this.n;
    let right = Math.min(this.n, to) + this.n;
    for (; left < right; left >>= 1, right >>= 1) {
      // mép trái là con phải: cha của nó thò ra ngoài khoảng, nên lấy riêng nó rồi bước sang
      if (left & 1) {
        low = Math.min(low, this.min[left]);
        high = Math.max(high, this.max[left++]);
      }
      if (right & 1) {
        low = Math.min(low, this.min[--right]);
        high = Math.max(high, this.max[right]);
      }
    }
    return [low, high];
  }

  /** Thêm điểm mới vào chỗ có sẵn (biểu đồ realtime): chỉ sửa các nút cha. */
  update(index: number, value: number) {
    let k = index + this.n;
    this.max[k] = this.min[k] = value;
    for (k >>= 1; k > 0; k >>= 1) this.pull(k);
  }

  /** Gộp mọi điểm rơi vào cùng một cột điểm ảnh thành một vạch min..max. */
  columns(from: number, to: number, width: number) {
    const out = new Float64Array(width * 2);
    for (let x = 0; x < width; x++) {
      const start = from + Math.floor(((to - from) * x) / width);
      const end = Math.max(start + 1, from + Math.floor(((to - from) * (x + 1)) / width));
      const [low, high] = this.range(start, end);
      out[x * 2] = low;
      out[x * 2 + 1] = high;
    }
    return out;
  }
}

export function scanRange(values: ArrayLike<number>, from: number, to: number): [min: number, max: number] {
  let low = Infinity;
  let high = -Infinity;
  for (let i = from; i < to; i++) {
    const v = values[i];
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return [low, high];
}
```

:::

## Đi qua code

- **Khoảng rỗng trả `[Infinity, -Infinity]`.** Đó là phần tử trung tính đúng nghĩa: gộp với gì cũng ra chính cái đó, và không nhầm được với dữ liệu thật.
- **n không cần là luỹ thừa của 2.** Khi đó vài nút trong cây gộp những lá chẳng liền nhau, nhưng thuật toán kẹp hai đầu không bao giờ chạm vào các nút đó.
- **`columns`** là phần đổi cảm giác dùng. Màn hình rộng 800 điểm, mỗi điểm đại diện 1.250 giá trị. Vẽ một vạch từ min tới max cho mỗi cột thì hình ra **gần như trùng khít** với việc nối một triệu đoạn thẳng, kể cả các đỉnh nhọn. Tính 800 cột mất 0,17 ms.
- **`update`** sửa một lá rồi đi lên gốc, cho biểu đồ thời gian thực có số điểm cố định.

**Khác bản gốc:** không đệ quy, không object, có cập nhật thật, và khoảng đóng đầu mở cuối theo thói quen của JavaScript.

## Edge case và cạm bẫy

- **Dữ liệu có `NaN`.** `Math.max(NaN, 5)` là `NaN` và lan lên tận gốc. Thay chỗ thiếu bằng `-Infinity` ở cây max và `Infinity` ở cây min.
- **Thêm điểm vào cuối.** Mảng dài 2n có sẵn kích thước, thêm là phải dựng lại. Cấp dư gấp đôi rồi dựng lại mỗi khi đầy.
- **Trục dọc nhảy liên tục.** Kéo qua một đỉnh nhọn thì max đổi đột ngột. Telegram cho trục chạy mượt tới giá trị mới, và làm tròn lên mốc đẹp.
- **Hai trục, nhiều đường:** mỗi đường một cây, rồi lấy max của các max. Đừng trộn chung một cây.

## Dùng trong dự án

Cùng cây này dùng được cho **bất cứ phép gộp nào có tính kết hợp**: tổng, ước chung, "có phần tử nào lỗi không", vị trí của giá trị lớn nhất. Ví dụ: sóng âm thanh phóng to thu nhỏ được, log có triệu dòng với thanh đánh dấu lỗi bên cạnh, giá cổ phiếu.

Dùng thư viện biểu đồ thì hỏi xem nó có bước "giảm mẫu min max" không. Nhiều thư viện có và chỉ cần bật.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgRangeTree.test.ts
import { describe, expect, it } from 'vitest';
import { RangeTree, scanRange } from './tgRangeTree';

describe('RangeTree', () => {
  it('khớp với quét thẳng, ở mọi độ dài kể cả không phải luỹ thừa của 2', () => {
    for (let n = 1; n < 40; n++) {
      const values = Array.from({ length: n }, () => Math.round(Math.random() * 200 - 100));
      const tree = new RangeTree(values);
      for (let from = 0; from < n; from++) for (let to = from + 1; to <= n; to++) expect(tree.range(from, to)).toEqual(scanRange(values, from, to));
    }
  });

  it('sửa một điểm', () => {
    const tree = new RangeTree([1, 2, 3, 4, 5]);
    tree.update(1, 99);
    expect(tree.range(0, 5)).toEqual([1, 99]);
    expect(tree.range(2, 5)).toEqual([3, 5]);
  });

  it('cột điểm ảnh không bỏ sót đỉnh nhọn', () => {
    const values = new Float64Array(100_000);
    values[77_777] = 9;
    const columns = new RangeTree(values).columns(0, values.length, 800);
    expect(Math.max(...columns)).toBe(9);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Bảng thưa** (sparse table) trả lời trong O(1) nhưng tốn n log n bộ nhớ và không sửa được.
- **Giảm mẫu LTTB** chọn điểm trông đẹp, nhưng có thể bỏ mất đỉnh. Min max thì không bao giờ.
- **[Facebook #63](/blogs/facebook-fenwick-weighted-random)** là cây tổng cùng cách xếp mảng, dùng để rút thăm theo trọng số.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#73 Kéo vùng chọn trên triệu điểm** (bài này)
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
