---
title: 'Học từ Telegram #80: Cuộn thẳng tới chín năm trước mà không tải phần ở giữa'
description: 'Thư viện 120.000 ảnh, người dùng kéo thanh cuộn một phát tới năm 2016. Cuộn vô hạn phải tải 1.334 trang. Telegram iOS xin trước một bộ khung thưa rồi chỉ lấp đúng chỗ dừng lại.'
date: '2027-01-01T14:42'
series: telegram
seriesOrder: 80
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-sparse-list.png
tags: ['telegram', 'performance', 'virtualization', 'pagination', 'ux']
---

Cuộn vô hạn có một lời hứa ngầm: muốn xem ảnh cũ thì phải đi qua mọi ảnh mới. Với 200 ảnh thì được. Với mười năm ảnh gia đình thì không ai đủ kiên nhẫn.

Mở phần ảnh của một chat trên Telegram và nắm lấy thanh cuộn: kéo một phát xuống đáy, nhãn bên cạnh chạy qua từng tháng, dừng lại là ảnh hiện ra. App không hề tải phần ở giữa.

> [!TIP]
> **Tóm tắt**
> - Lúc mở, chỉ xin **tổng số** và một ít **cột mốc** (vị trí bao nhiêu thì là ngày nào). Vài KB cho cả chục năm.
> - Biết tổng số thì thanh cuộn đúng chiều dài ngay từ đầu. Ô vuông đều nhau nên vị trí của ô bất kỳ là một phép nhân.
> - Chỗ nào nhìn thấy mà trống thì tải quanh chỗ đó, dư ra hai bên.
> - **Mỗi lúc một yêu cầu.** Xong thì hỏi lại xem người dùng *đang* ở đâu, không phải *đã* ở đâu.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-sparse-list" title="Demo tg-sparse-list" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-sparse-list" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSparseList.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSparseList.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm nút cuối cùng để nhảy thẳng về 2016, rồi quay lại giữa. So hai con số: yêu cầu đã gửi và số yêu cầu nếu tải tuần tự tới đó. Ở đáy là 2 so với 1.334. Kéo thanh cuộn lên xuống thật nhanh: ô xám vụt qua, số yêu cầu gần như không tăng.

## Telegram làm thế nào?

### Bộ khung

[SparseMessageList](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramCore/Sources/TelegramEngine/Messages/SparseMessageList.swift#L95-L118) mở đầu bằng một lệnh gọi riêng: `messages.getSearchResultsPositions`, tối đa 1.000 vị trí. Server trả tổng số và một danh sách thưa: tin có id này nằm ở vị trí kia, vào ngày nọ.

[SparseMessageListLayout](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramCore/Sources/TelegramEngine/Messages/SparseMessageListLayout.swift#L114-L141) biến nó thành một dãy gồm hai loại phần tử: **mỏ neo** (một tin đã biết id và ngày) và **khoảng trống** (`range(count: 312)`). 120.000 ảnh chỉ tốn khoảng 2.000 phần tử trong bộ nhớ.

### Hình học thuần tuý

[SparseItemGrid](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/SparseItemGrid/Sources/SparseItemGrid.swift#L574-L600) tính khung của ô thứ `index` chỉ từ số hàng và số cột, không hỏi dữ liệu:

```swift
let row = index / self.itemsPerRow
let column = index % self.itemsPerRow
```

Ngược lại cũng vậy: từ vùng đang thấy suy ra ô đầu và ô cuối. Ô chưa tải vẫn có chỗ của nó, nên tải xong không có gì nhảy.

### Lấp chỗ trống

[updateHoleToLoad](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/SparseItemGrid/Sources/SparseItemGrid.swift#L1751-L1785) đi qua các ô đang thấy, gặp ô trống đầu tiên thì tìm mỏ neo gần nhất và xin tải quanh đó.

[maybeLoadHoleAnchor](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/SparseItemGrid/Sources/SparseItemGrid.swift#L2154-L2174) là chỗ tôi thích nhất:

```swift
if self.isLoadingHole {
    return
}
...
strongSelf.isLoadingHole = false
if let currentViewport = strongSelf.currentViewport {
    currentViewport.updateHoleToLoad()
}
```

Đang tải thì **không xếp hàng**, chỉ bỏ qua. Tải xong thì xem lại từ đầu, với vùng nhìn thấy lúc đó. Kéo thanh cuộn qua mười năm tạo ra hàng trăm lần "cần tải", nhưng chỉ vài yêu cầu thật sự đi ra.

Phía dữ liệu, [loadHole](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramCore/Sources/TelegramEngine/Messages/SparseMessageList.swift#L247-L345) nới khoảng trống ra hai bên tới khoảng 90 tin rồi mới xin.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A[vùng đang thấy] --> B{đang tải?}
  B -->|có| Z[bỏ qua]
  B -->|không| C{có ô trống?}
  C -->|không| Z
  C -->|có| D[nới ra hai bên tới 90 ô]
  D --> E[tải] --> A
```

Mũi tên cuối quay về **vùng đang thấy**, không phải vùng lúc bắt đầu. Nhờ đó hệ thống luôn đuổi theo người dùng và không bao giờ nợ quá một yêu cầu.

Nhãn ngày khi chưa có dữ liệu là nội suy: ô 60.000 nằm giữa mốc 59.800 và 60.100 thì ngày cũng nằm giữa. Sai vài ngày, nhưng nhãn chỉ hiện tháng.

## Viết lại

```ts title=src/lib/tgSparseList.ts
/**
 * Gọi mỗi khi vùng nhìn thấy đổi. Một lúc chỉ có một yêu cầu. Yêu cầu xong thì hỏi lại vùng nhìn thấy
 * LÚC ĐÓ, nên kéo thanh cuộn vèo qua mười năm không sinh ra một hàng đợi dài.
 */
async need(visible: () => [from: number, to: number]): Promise<void> {
  if (this.loading) return;
  const [from, to] = visible();
  let hole = Math.max(0, from);
  while (hole < to && this.items.has(hole)) hole++;
  if (hole >= Math.min(to, this.count)) return;
  // tải dư ra hai bên chỗ trống, dừng khi chạm phần đã có
  let start = hole;
  let end = hole + 1;
  while (end - start < this.page && (start > 0 || end < this.count)) {
    const left = start > 0 && !this.items.has(start - 1);
    const right = end < this.count && !this.items.has(end);
    if (!left && !right) break;
    if (right) end++;
    if (left && end - start < this.page) start--;
  }
  this.loading = [start, end];
  this.stats.requests++;
  try {
    const items = await this.load(start, end);
    items.forEach((item, i) => this.items.set(start + i, item));
    this.stats.loaded += items.length;
  } finally {
    this.loading = undefined;
  }
  this.onChange();
  return this.need(visible);
}

/** Ngày của một ô bất kỳ: của chính nó nếu đã tải, không thì nội suy giữa hai cột mốc gần nhất. */
dateAt(index: number) {
  const item = this.items.get(index);
  if (item) return item.date;
  let low = 0;
  let high = this.landmarks.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (this.landmarks[middle].index <= index) low = middle;
    else high = middle - 1;
  }
  const before = this.landmarks[low];
  const after = this.landmarks[low + 1];
  if (!after || index <= before.index) return before.date;
  return before.date + ((after.date - before.date) * (index - before.index)) / (after.index - before.index);
}

/** Lưới ô vuông đều nhau: vị trí của ô thứ một triệu cũng chỉ là một phép nhân. */
export function visibleRange(scrollTop: number, height: number, cell: number, columns: number, count: number): [number, number] {
  const first = Math.max(0, Math.floor(scrollTop / cell)) * columns;
  const last = Math.ceil((scrollTop + height) / cell) * columns;
  return [Math.min(first, count), Math.min(last, count)];
}
```

::: spoiler Xem toàn bộ src/lib/tgSparseList.ts

```ts title=src/lib/tgSparseList.ts
/**
 * Danh sách rất dài mà chỉ biết vài cột mốc: cuộn tới đâu tải chỗ đó, không tải phần ở giữa. Theo ý tưởng
 * SparseMessageList và SparseItemGrid của Telegram iOS. Viết lại từ đầu.
 */
export interface Landmark {
  index: number;
  /** mốc thời gian, để ghi nhãn cho thanh cuộn khi chưa có dữ liệu */
  date: number;
}

export class SparseList<T extends { date: number }> {
  private items = new Map<number, T>();
  private landmarks: Landmark[];
  private loading: [from: number, to: number] | undefined;
  private load: (from: number, to: number) => Promise<T[]>;
  private page: number;
  readonly count: number;
  onChange: () => void = () => {};
  stats = { requests: 0, loaded: 0 };

  /** landmarks: xếp theo index tăng dần, server trả một lần lúc mở */
  constructor(count: number, landmarks: Landmark[], load: (from: number, to: number) => Promise<T[]>, page = 90) {
    this.count = count;
    this.landmarks = landmarks;
    this.load = load;
    this.page = page;
  }

  at(index: number) {
    return this.items.get(index);
  }

  /** Ngày của một ô bất kỳ: của chính nó nếu đã tải, không thì nội suy giữa hai cột mốc gần nhất. */
  dateAt(index: number) {
    const item = this.items.get(index);
    if (item) return item.date;
    let low = 0;
    let high = this.landmarks.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.landmarks[middle].index <= index) low = middle;
      else high = middle - 1;
    }
    const before = this.landmarks[low];
    const after = this.landmarks[low + 1];
    if (!after || index <= before.index) return before.date;
    return before.date + ((after.date - before.date) * (index - before.index)) / (after.index - before.index);
  }

  /**
   * Gọi mỗi khi vùng nhìn thấy đổi. Một lúc chỉ có một yêu cầu. Yêu cầu xong thì hỏi lại vùng nhìn thấy
   * LÚC ĐÓ, nên kéo thanh cuộn vèo qua mười năm không sinh ra một hàng đợi dài.
   */
  async need(visible: () => [from: number, to: number]): Promise<void> {
    if (this.loading) return;
    const [from, to] = visible();
    let hole = Math.max(0, from);
    while (hole < to && this.items.has(hole)) hole++;
    if (hole >= Math.min(to, this.count)) return;
    // tải dư ra hai bên chỗ trống, dừng khi chạm phần đã có
    let start = hole;
    let end = hole + 1;
    while (end - start < this.page && (start > 0 || end < this.count)) {
      const left = start > 0 && !this.items.has(start - 1);
      const right = end < this.count && !this.items.has(end);
      if (!left && !right) break;
      if (right) end++;
      if (left && end - start < this.page) start--;
    }
    this.loading = [start, end];
    this.stats.requests++;
    try {
      const items = await this.load(start, end);
      items.forEach((item, i) => this.items.set(start + i, item));
      this.stats.loaded += items.length;
    } finally {
      this.loading = undefined;
    }
    this.onChange();
    return this.need(visible);
  }
}

/** Lưới ô vuông đều nhau: vị trí của ô thứ một triệu cũng chỉ là một phép nhân. */
export function visibleRange(scrollTop: number, height: number, cell: number, columns: number, count: number): [number, number] {
  const first = Math.max(0, Math.floor(scrollTop / cell)) * columns;
  const last = Math.ceil((scrollTop + height) / cell) * columns;
  return [Math.min(first, count), Math.min(last, count)];
}
```

:::

## Đi qua code

- **`need` nhận một hàm, không nhận hai con số.** Truyền số thì sau khi chờ mạng, số đã cũ. Hàm được gọi lại ở mỗi vòng.
- **Nới ra hai bên nhưng dừng khi chạm phần đã có.** Khoảng trống 20 ô thì chỉ xin 20 ô.
- **Phần tử nằm trong `Map` theo vị trí.** Mảng 120.000 ô với phần lớn rỗng cũng chạy được, nhưng `Map` nói đúng ý hơn.
- **`finally` mở khoá.** Mạng lỗi mà quên bước này thì không bao giờ tải nữa.
- **`visibleRange` tính theo hàng.** Ô ở mép thấy một nửa vẫn phải tính.

**Khác bản gốc:** Telegram neo bằng **id của tin**, tôi neo bằng vị trí. Của họ chịu được việc có tin mới chen vào đầu, của tôi thì không. Xem ngay dưới đây.

## Edge case và cạm bẫy

- **Danh sách đổi trong lúc xem.** Thêm một ảnh ở đầu thì mọi vị trí lệch một. Trang xin theo vị trí sẽ trùng hoặc hụt một ảnh ở mép. Cách chữa: xin "90 ảnh quanh id X" thay vì "ảnh từ 4.500 tới 4.590", và khi có ảnh mới thì dời khoá.
- **Chiều cao tối đa của trình duyệt.** Một phần tử cao quá khoảng 33 triệu điểm trong Chrome, hay khoảng 17 triệu trong Firefox, sẽ bị cắt. 120.000 ảnh 6 cột thì còn xa. Với hàng triệu dòng phải co toạ độ.
- **Ô cao thấp khác nhau** thì không dùng phép nhân được nữa. Cần ước lượng rồi sửa dần, như [bài 38](/blogs/telegram-first-screen-estimate).
- **Giữ mãi mọi thứ đã tải.** Kéo qua lại cả buổi thì `Map` cứ lớn. Thả những trang ở xa, như [bài 81](/blogs/telegram-heavy-parts).
- **Nhảy tới giữa rồi cuộn chậm** thì mỗi lần cạn mới xin tiếp sẽ thấy ô xám. Nới vùng "nhìn thấy" ra thêm một màn hình là hết.

## Dùng trong dự án

Cần ba thứ từ server: tổng số, cột mốc, và một API xin được khoảng bất kỳ. Cột mốc là một câu `GROUP BY` theo tháng, chạy một lần rồi cache. Google Photos, Apple Photos và các trang nhật ký giao dịch dài đều làm theo kiểu này.

API phân trang kiểu "con trỏ tiếp theo" thì **không** làm được, vì không thể xin trang 1.000 mà chưa qua trang 999. Nếu đang thiết kế API cho danh sách dài, hãy cho phép xin quanh một mốc thời gian ngay từ đầu.

## Kiểm thử

Mạng giả do test điều khiển: gọi `need` mười lần khi yêu cầu đầu chưa xong, rồi kiểm rằng chỉ có một yêu cầu đi ra và yêu cầu thứ hai dùng vùng mới nhất.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgSparseList.test.ts
import { describe, expect, it } from 'vitest';
import { SparseList, visibleRange } from './tgSparseList';

const load = async (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ date: from + i }));

describe('SparseList', () => {
  it('nhảy tới giữa chỉ tải quanh đó', async () => {
    const list = new SparseList(100_000, [{ index: 0, date: 0 }, { index: 100_000, date: 100_000 }], load);
    await list.need(() => [50_000, 50_030]);
    expect(list.stats).toEqual({ requests: 1, loaded: 90 });
    expect(list.at(50_015)!.date).toBe(50_015);
    expect(list.at(10)).toBe(undefined);
  });

  it('kéo qua nhiều chỗ trong lúc đang tải: chỉ chỗ dừng lại được tải tiếp', async () => {
    const list = new SparseList(100_000, [{ index: 0, date: 0 }], load);
    let top = 0;
    const visible = (): [number, number] => [top, top + 30];
    const done = list.need(visible);
    for (top of [20_000, 40_000, 60_000, 80_000]) void list.need(visible);
    await done;
    expect(list.stats.requests).toBe(2);
    expect(list.at(80_000) !== undefined).toBe(true);
  });

  it('ngày của ô chưa tải được nội suy từ hai cột mốc', () => {
    const list = new SparseList(300, [{ index: 0, date: 1000 }, { index: 100, date: 500 }, { index: 200, date: 100 }], load);
    expect(list.dateAt(50)).toBe(750);
    expect(list.dateAt(150)).toBe(300);
    expect(list.dateAt(299)).toBe(100);
  });

  it('ô nhìn thấy tính bằng phép nhân', () => {
    expect(visibleRange(1_000_000, 500, 100, 4, 1_000_000)).toEqual([40_000, 40_020]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **TanStack Virtual và react-window** lo phần hình học. Phần "tải chỗ nào, lúc nào" vẫn là của bạn, và `SparseList` ghép được với chúng.
- **`useInfiniteQuery`** sinh ra cho tải tuần tự. Với kiểu nhảy cóc, dùng `useQueries` với khoá là số trang thì hợp hơn.
- **[Bài 2](/blogs/telegram-message-history-islands)** giải cùng bài toán cho lịch sử chat, nơi không biết tổng số và các đảo dữ liệu phải nối lại với nhau.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- **#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa** (bài này)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
