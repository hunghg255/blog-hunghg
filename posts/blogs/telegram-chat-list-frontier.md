---
title: 'Học từ Telegram #53: Danh sách phân trang chỉ hiện tới chỗ chắc chắn'
description: 'Mới tải 20 chat đầu thì có chat cũ nhắn tới. Chèn nó vào đâu? TDLib giữ một mốc "đã biết hết từ đây trở lên", giấu mọi thứ bên dưới, và danh sách không bao giờ nhảy lung tung.'
date: '2027-01-01T08:56'
series: telegram
seriesOrder: 53
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-chat-list-frontier.png
tags: ['telegram', 'pagination', 'realtime', 'data-structures', 'sync']
---

Danh sách chat tải từng trang 20 cái. Trong lúc đó sự kiện realtime vẫn tới: chat số 300 vừa đổi tên. Bạn giờ **biết** chat 300, nên thêm vào store. Giao diện sắp xếp store rồi vẽ: chat 300 hiện ngay dưới chat 20, dù giữa chúng còn 279 chat chưa tải. Người dùng cuộn xuống, trang hai tải về, 20 chat chen vào **phía trên** chat 300. Danh sách giật dưới ngón tay.

Nguyên nhân là lẫn hai câu hỏi: "tôi biết những chat nào" và "tôi biết **hết** tới đâu". TDLib tách hai thứ đó bằng một con trỏ, tên là `last_server_dialog_date`.

> [!TIP]
> **Tóm tắt**
> - Giữ một **mốc**: mọi phần tử đứng trước mốc đều đã biết, không thiếu cái nào.
> - Chỉ trang tải từ server mới dời được mốc. Cập nhật realtime thì không.
> - Chỉ hiện phần trước mốc. Phần sau mốc cứ lưu, nhưng giấu.
> - Khi mốc đi qua, phần đang giấu hiện ra đúng chỗ, không chen ngang ai.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-chat-list-frontier" title="Demo tg-chat-list-frontier" loading="lazy" style="height: 660px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-chat-list-frontier" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgChatFrontier.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgChatFrontier.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Tải 5 chat nữa**, rồi **Chat cũ đổi tên**. Bên trái, chat đó hiện ngay ở cuối danh sách. Bấm tải tiếp: các chat khác chen vào trước nó, và bộ đếm tăng. Bên phải nó nằm ở dòng "đang giấu" cho tới khi mốc đi tới. Bấm **Chat cũ có tin mới** để thấy trường hợp được hiện ngay: nó nhảy lên đầu, tức là đứng trước mốc.

## Telegram làm thế nào?

### Thứ tự toàn phần

Vị trí của một chat là cặp (thời điểm tin cuối, id chat). [DialogDate](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/DialogDate.h#L20-L34) so sánh cả hai:

```cpp
bool operator<(const DialogDate &other) const {
  return order > other.order || (order == other.order && dialog_id.get() > other.dialog_id.get());
}
```

Vế sau không phải cho đẹp. Hai chat cùng thời điểm mà không phân được trước sau thì ranh giới trang không rõ: một cái có thể bị bỏ sót vĩnh viễn.

### Mốc chỉ dời theo trang

Khi một trang về, [on_get_dialogs](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.cpp#L13144-L13161) lấy phần tử cuối của trang làm mốc mới. Server nói hết rồi thì mốc nhảy tới tận cùng. Mốc **không lùi bao giờ**; nếu trang về mà mốc không tiến thì ghi lỗi, vì đó là dấu hiệu xin trang lặp vô hạn.

### Lấy danh sách thì dừng ở mốc

[get_dialogs](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.cpp#L14118-L14133) duyệt chat theo thứ tự với điều kiện:

```cpp
*folder_iterators[i] <= list.list_last_dialog_date_ && *folder_iterators[i] < best_dialog_date
```

Mọi chat sau mốc bị bỏ qua, dù đang nằm ngay trong bộ nhớ.

### Nhiều nguồn thì lấy mốc thấp nhất

Comment ở [MessagesManager.h](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.h#L1549-L1550) cho thấy danh sách gộp từ nhiều thư mục dùng `min(mốc thư mục 1, mốc thư mục 2, …)`. Chưa biết hết thư mục nào thì cả danh sách gộp chỉ chắc chắn tới chỗ đó.

Mốc còn được [lưu xuống đĩa](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.cpp#L34271-L34279). Mở app lần sau, phần trước mốc đọc thẳng từ cơ sở dữ liệu, không hỏi server.

## Cơ chế bên dưới

```mermaid
flowchart TD
  subgraph S[Phần chắc chắn: được hiện]
    A[An 1000] --> B[Bình 990] --> C[Chi 980]
  end
  C --> M([mốc])
  M --> K[khoảng chưa biết]
  K --> X[Yến 820: biết, nhưng giấu]
```

Ý này đồng dạng với *watermark* trong xử lý dòng dữ liệu: "mọi sự kiện trước thời điểm T đã tới đủ". Nó cũng là nửa còn lại của [bài 2](/blogs/telegram-message-history-islands): lịch sử tin nhắn cho phép nhiều đảo rời nhau vì người dùng nhảy tới giữa được, còn danh sách chat chỉ đọc từ đầu nên một mốc là đủ.

Có một trường hợp tưởng mâu thuẫn: chat cũ vừa có tin mới. Thời điểm của nó giờ là mới nhất, đứng trước mốc, nên được hiện ngay. Không cần xử lý riêng; đúng ra là hệ quả.

## Viết lại

```ts title=src/lib/tgChatFrontier.ts
/** Một trang từ server, xin từ đúng `cursor`. Chỉ trang server mới dời được mốc. */
addPage(page: readonly Chat[], isLast: boolean) {
  for (const chat of page) this.remember(chat);
  const last = page.at(-1);
  if (isLast) this.frontier = END;
  else if (last && isBefore(this.frontier, last)) this.frontier = { date: last.date, id: last.id };
}

/** Cập nhật realtime: biết thêm một chat, nhưng không biết gì về những chat nằm giữa. Mốc đứng yên. */
addUpdate(chat: Chat) {
  this.remember(chat);
}

visible() {
  return this.sorted().filter((chat) => !isBefore(this.frontier, chat));
}
```

::: spoiler Xem toàn bộ src/lib/tgChatFrontier.ts

```ts title=src/lib/tgChatFrontier.ts
/**
 * Danh sách tải từng trang mà có phần tử nhảy lung tung: chỉ hiện tới "mốc chắc chắn", phần sau mốc biết nhưng giấu.
 * Theo ý tưởng last_server_dialog_date của TDLib (td/telegram/MessagesManager.cpp). Viết lại từ đầu.
 */
export interface Chat {
  id: number;
  /** thời điểm tin mới nhất */
  date: number;
  title: string;
}

/** Thứ tự toàn phần: trùng thời điểm thì xét id. Thiếu vế sau là hai chat trùng giờ có thể bị bỏ sót ở ranh giới trang. */
export const isBefore = (a: Pick<Chat, 'id' | 'date'>, b: Pick<Chat, 'id' | 'date'>) => a.date > b.date || (a.date === b.date && a.id > b.id);

const START = { date: Infinity, id: Infinity };
const END = { date: -Infinity, id: -Infinity };

export class ChatList {
  private known = new Map<number, Chat>();
  /** mọi chat đứng trước hoặc đúng mốc này đều đã biết */
  private frontier: Pick<Chat, 'id' | 'date'> = START;

  /** Một trang từ server, xin từ đúng `cursor`. Chỉ trang server mới dời được mốc. */
  addPage(page: readonly Chat[], isLast: boolean) {
    for (const chat of page) this.remember(chat);
    const last = page.at(-1);
    if (isLast) this.frontier = END;
    else if (last && isBefore(this.frontier, last)) this.frontier = { date: last.date, id: last.id };
  }

  /** Cập nhật realtime: biết thêm một chat, nhưng không biết gì về những chat nằm giữa. Mốc đứng yên. */
  addUpdate(chat: Chat) {
    this.remember(chat);
  }

  get cursor() {
    return this.frontier;
  }

  get isComplete() {
    return this.frontier === END;
  }

  visible() {
    return this.sorted().filter((chat) => !isBefore(this.frontier, chat));
  }

  /** Đã biết mà chưa được phép hiện. */
  held() {
    return this.sorted().filter((chat) => isBefore(this.frontier, chat));
  }

  private remember(chat: Chat) {
    const old = this.known.get(chat.id);
    if (!old || old.date <= chat.date) this.known.set(chat.id, chat); // trang tới muộn không được đè tin mới hơn
  }

  private sorted() {
    return [...this.known.values()].sort((a, b) => (isBefore(a, b) ? -1 : 1));
  }
}
```

:::

## Đi qua code

- **Xin trang tiếp theo từ `cursor`**, tức từ mốc, không phải từ "chat cuối cùng đang biết". Lấy nhầm chat 300 làm điểm bắt đầu là mất vĩnh viễn 279 chat ở giữa.
- **`remember` so `date`** vì trang có thể tới sau một cập nhật mới hơn, và không được đè dữ liệu cũ lên.
- **`END` là hết danh sách.** Lúc đó mọi chat đã biết đều được hiện.
- **Sắp xếp lại mỗi lần** cho dễ đọc. Với vài nghìn chat, giữ mảng đã sắp và chèn nhị phân.

**Khác bản gốc:** một thư mục, không có chat ghim, không lưu xuống đĩa.

## Edge case và cạm bẫy

- **Chat trong vùng đã hiện tụt xuống dưới mốc** (xoá tin cuối, thời điểm lùi lại) thì biến khỏi danh sách cho tới khi tải tới đó. Đúng về mặt dữ liệu, hơi lạ về mặt hình ảnh.
- **Phân trang bằng số trang** (`?page=2`) không dùng được cách này: danh sách dịch đi một chỗ là trùng hoặc sót. Phải phân trang bằng con trỏ.
- **Đếm tổng** lấy từ server, đừng lấy số phần tử đang giữ.
- **Vùng đang giấu lớn dần** nếu người dùng không cuộn. Giữ cũng được vì nó là dữ liệu đúng, chỉ cần có giới hạn.

## Dùng trong dự án

Bảng tin, danh sách đơn hàng, bình luận mới nhất: bất cứ chỗ nào vừa phân trang vừa nhận realtime. Với TanStack Query, nghĩa là: cập nhật realtime chỉ **sửa** phần tử đã có trong các trang, hoặc chèn vào đầu; phần tử mới mà đứng sau phần tử cuối của trang cuối thì bỏ qua, vì trang sau sẽ mang nó về.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgChatFrontier.test.ts
import { describe, expect, it } from 'vitest';
import { ChatList, isBefore, type Chat } from './tgChatFrontier';

const server: Chat[] = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, date: 1000 - Math.floor(i / 2) * 10, title: `chat ${i + 1}` }));
const order = (chats: Chat[]) => [...chats].sort((a, b) => (isBefore(a, b) ? -1 : 1));
const page = (cursor: Pick<Chat, 'id' | 'date'>, size: number) => order(server).filter((chat) => isBefore(cursor, chat)).slice(0, size);

describe('chat list frontier', () => {
  it('chat cũ có tin mới không làm lộ lỗ hổng ở giữa', () => {
    const list = new ChatList();
    list.addPage(page(list.cursor, 10), false);
    list.addUpdate({ ...server[39], title: 'đổi tên thôi, ngày vẫn cũ' });
    expect(list.visible().length).toBe(10);
    expect(list.held().length).toBe(1);
  });

  it('kéo từng trang tới hết thì đủ, đúng thứ tự, và phần đã hiện không bị chen ngang', () => {
    const list = new ChatList();
    let shown: number[] = [];
    while (!list.isComplete) {
      const next = page(list.cursor, 7);
      list.addPage(next, next.length < 7);
      const ids = list.visible().map((chat) => chat.id);
      expect(ids.slice(0, shown.length)).toEqual(shown);
      shown = ids;
    }
    expect(shown).toEqual(order(server).map((chat) => chat.id));
  });

  it('trang tới muộn không đè bản mới hơn', () => {
    const list = new ChatList();
    list.addUpdate({ id: 1, date: 2000, title: 'mới' });
    list.addPage([{ id: 1, date: 1000, title: 'cũ' }], true);
    expect(list.visible()[0].title).toBe('mới');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Relay** lưu `endCursor` và `hasNextPage` cho từng connection: cùng ý, nhưng phần tử thêm từ subscription thì bạn tự chọn chỗ chèn.
- **TanStack Query `useInfiniteQuery`** khi tải lại sẽ tải lần lượt mọi trang từ đầu, để các con trỏ không lệch nhau.
- **Flink, Kafka Streams** gọi mốc này là watermark.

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
- **#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn** (bài này)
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
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
