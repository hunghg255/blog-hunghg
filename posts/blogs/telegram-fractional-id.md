---
title: 'Học từ Telegram #52: ID chừa chỗ cho tin đang gửi'
description: 'Tin chưa gửi cần một id để xếp vào danh sách, mà id server thì chưa có. TDLib dịch id server sang trái 20 bit, để giữa hai tin liền nhau luôn còn 131 nghìn chỗ trống.'
date: '2027-01-01T08:54'
series: telegram
seriesOrder: 52
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-fractional-id.png
tags: ['telegram', 'data-structures', 'ordering', 'optimistic-ui', 'bits']
---

Tin nhắn xếp theo id do server cấp: 101, 102, 103. Bạn vừa bấm gửi. Tin của bạn phải nằm dưới tin 103 ngay lập tức, nhưng chưa có id. Cách hay gặp là cho nó id âm hoặc một chuỗi tạm, rồi thêm trường `isPending`, rồi sửa hàm so sánh để xét trường đó, rồi sửa mọi chỗ tìm kiếm nhị phân, rồi gặp thêm "dòng thông báo cục bộ" cũng không có id server.

TDLib chỉ cần **một con số**. Mọi tin, đã gửi hay chưa, của server hay của riêng máy này, đều có id kiểu số nguyên 64 bit, và so lớn nhỏ bình thường là ra thứ tự đúng. Bí quyết là chừa chỗ.

> [!TIP]
> **Tóm tắt**
> - Id trong app = id server dịch trái 20 bit. Giữa 103 và 104 có hơn một triệu số trống.
> - Ba bit thấp nhất nói **loại**: server, chưa gửi, cục bộ.
> - Sắp xếp, tìm nhị phân, phân trang chỉ làm việc với một số, không có ngoại lệ nào.
> - JavaScript vẫn làm được: 31 + 20 = 51 bit, vừa trong 53 bit an toàn. Nhưng phải nhân chia, không được dùng `<<`.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-fractional-id" title="Demo tg-fractional-id" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-fractional-id" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgMessageId.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgMessageId.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Gửi tin** hai lần, thêm một **dòng cục bộ**, rồi cho **người kia nhắn**: tin server mới tự đứng dưới tất cả. Bấm **Server nhận tin đang gửi** để thấy tin đổi id và chuyển chỗ. Chạm vào một dòng để xem bit của nó: xanh là id server, vàng là thứ tự cục bộ, đỏ là loại.

## Telegram làm thế nào?

### Bố cục bit

Comment trong [MessageId.h](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageId.h#L37-L47) vẽ sẵn:

```cpp
// ordinary message ID layout
// |-------31--------|---17---|1|--2-|
// |server_message_id|local_id|0|type|
```

Tin server có 20 bit cuối bằng 0. Tin chưa gửi có loại 1, tin cục bộ có loại 2. Hỏi "tin này của ai" là đọc hai bit, không cần tra bảng nào.

### Lấy chỗ kế tiếp

[get_next_message_id](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageId.cpp#L200-L210) tìm id nhỏ nhất thuộc loại cần và lớn hơn id đang có:

```cpp
case MessageType::YetUnsent:
  return MessageId(((id + TYPE_MASK + 1 - TYPE_YET_UNSENT) & ~TYPE_MASK) + TYPE_YET_UNSENT);
```

Làm tròn lên bội của 8 rồi cộng loại. Vì bước nhảy là 8, mỗi khoảng giữa hai tin server chứa được 2¹⁷ = 131.072 tin.

### Bit thứ ba để dành cho một thế giới khác

Tin **hẹn giờ** dùng bố cục riêng: đầu là thời điểm gửi chứ không phải id, và bit thứ ba bằng 1. Cùng kiểu `MessageId`, cùng phép so sánh, nhưng xếp theo giờ hẹn. Tin được tài trợ có 31 bit đầu toàn số 1, nên luôn nằm cuối cùng mà không cần câu `if` nào.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A["tin 103<br/>108003328"] --> B["đang gửi<br/>108003329"]
  B --> C["cục bộ<br/>108003330"]
  C --> D["đang gửi<br/>108003337"]
  D --> E["tin 104<br/>109051904"]
```

Nhét thêm thông tin vào id để **thứ tự của số trùng với thứ tự cần hiển thị** là một mẹo lâu đời: id của Twitter (Snowflake) đặt thời gian ở đầu cũng vì vậy. Lợi lớn nhất nằm ở chỗ khác: cơ sở dữ liệu, chỉ mục, câu hỏi "50 tin trước id này" dùng được nguyên, không biết rằng trong đó có tin chưa gửi.

Khi server xác nhận, tin **đổi id**: xoá id cũ, chèn lại với id server. Danh sách xếp theo id nên nó tự về đúng chỗ, kể cả khi trong lúc chờ đã có hai tin khác chen vào trước.

## Viết lại

```ts title=src/lib/tgMessageId.ts
// 31 + 20 = 51 bit, vẫn vừa số nguyên an toàn 53 bit của JavaScript. Nhưng << và & chỉ làm việc với 32 bit,
// nên ở đây dùng phép nhân, chia lấy dư thay cho phép bit.
export const fromServer = (serverId: number) => serverId * SERVER_STEP;

export const serverIdOf = (id: number) => Math.floor(id / SERVER_STEP);

export const kindOf = (id: number) => (id % SERVER_STEP === 0 ? Kind.Server : ((id % 4) as Kind));

/** ID nhỏ nhất thuộc loại `kind` và lớn hơn `id`. */
export function nextAfter(id: number, kind: Kind) {
  if (kind === Kind.Server) return (serverIdOf(id) + 1) * SERVER_STEP;
  const next = Math.floor((id + SLOT - kind) / SLOT) * SLOT + kind;
  if (serverIdOf(next) !== serverIdOf(id)) throw new Error('Hết chỗ giữa hai tin server');
  return next;
}
```

::: spoiler Xem toàn bộ src/lib/tgMessageId.ts

```ts title=src/lib/tgMessageId.ts
/**
 * ID tin nhắn có chỗ chừa: giữa hai tin server liền nhau còn 131.072 chỗ cho tin chưa gửi và tin cục bộ.
 * Theo cách xếp bit của MessageId trong TDLib (td/telegram/MessageId.h). Viết lại từ đầu cho số của JavaScript.
 *
 *   | 31 bit: id server | 17 bit: thứ tự cục bộ | 0 | 2 bit: loại |
 */
const SERVER_STEP = 2 ** 20;
const SLOT = 8;
export const Kind = { Server: 0, Unsent: 1, Local: 2 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

// 31 + 20 = 51 bit, vẫn vừa số nguyên an toàn 53 bit của JavaScript. Nhưng << và & chỉ làm việc với 32 bit,
// nên ở đây dùng phép nhân, chia lấy dư thay cho phép bit.
export const fromServer = (serverId: number) => serverId * SERVER_STEP;
export const serverIdOf = (id: number) => Math.floor(id / SERVER_STEP);
export const kindOf = (id: number) => (id % SERVER_STEP === 0 ? Kind.Server : ((id % 4) as Kind));

/** ID nhỏ nhất thuộc loại `kind` và lớn hơn `id`. */
export function nextAfter(id: number, kind: Kind) {
  if (kind === Kind.Server) return (serverIdOf(id) + 1) * SERVER_STEP;
  const next = Math.floor((id + SLOT - kind) / SLOT) * SLOT + kind;
  if (serverIdOf(next) !== serverIdOf(id)) throw new Error('Hết chỗ giữa hai tin server');
  return next;
}

/** Danh sách luôn xếp theo id, nên chèn là tìm nhị phân, không cần trường "vị trí" nào khác. */
export function insertSorted(ids: number[], id: number) {
  let low = 0;
  let high = ids.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ids[middle] < id) low = middle + 1;
    else high = middle;
  }
  if (ids[low] !== id) ids.splice(low, 0, id);
  return low;
}
```

:::

## Đi qua code

- **Không có `<<` hay `&`.** Toán tử bit của JavaScript cắt số về 32 bit trước khi tính. `103 << 20` còn đúng, `5000 << 20` đã sai. Lỗi này qua được mọi test dùng id nhỏ.
- **`kindOf` xét `% SERVER_STEP === 0` trước**, vì tin server là 20 bit cuối bằng 0, không chỉ hai bit cuối.
- **Hết chỗ thì báo lỗi.** 131 nghìn tin cục bộ liên tiếp không có tin server nào chen giữa là chuyện không xảy ra khi chat; có xảy ra thì là lỗi vòng lặp, nên biết sớm.

**Khác bản gốc:** TDLib dùng số nguyên 64 bit và phép bit thật. Bản này bỏ tin hẹn giờ.

## Edge case và cạm bẫy

- **Id đổi khi gửi xong** nên React mount lại dòng đó nếu dùng id làm `key`, và hiệu ứng nhấp nháy. Giữ một `key` ổn định riêng, xem [bài 1](/blogs/telegram-optimistic-send).
- **Trả lời một tin chưa gửi** thì tham chiếu phải cập nhật theo khi id đổi.
- **Id server vượt 31 bit** là hết chỗ trong 53 bit. Id kiểu UUID hay Snowflake 64 bit thì phải dùng cách khác, ví dụ cặp (id, thứ tự) hoặc khoá phân số dạng chuỗi.
- **Đừng gửi id trong app lên server.** Đổi về bằng `serverIdOf` ở đúng một lớp.

## Dùng trong dự án

Mọi danh sách có phần tử lạc quan đều hợp: bình luận, việc cần làm, dòng trong bảng tính. Nếu id server là số tự tăng, nhân nó với một triệu ngay ở lớp API, và cả phần còn lại của app không cần biết "đang chờ" là gì khi sắp xếp.

Danh sách cho người dùng **kéo thả** thì không có thứ tự tự nhiên nào để nhúng; lúc đó dùng chỉ số phân số (fractional indexing).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgMessageId.test.ts
import { describe, expect, it } from 'vitest';
import { Kind, fromServer, insertSorted, kindOf, nextAfter, serverIdOf } from './tgMessageId';

describe('message id', () => {
  it('tin chưa gửi nằm giữa hai tin server', () => {
    const a = nextAfter(fromServer(100), Kind.Unsent);
    const b = nextAfter(a, Kind.Unsent);
    const c = nextAfter(b, Kind.Local);
    const order = [fromServer(100), a, b, c, fromServer(101)];
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect([a, b, c].map(kindOf)).toEqual([Kind.Unsent, Kind.Unsent, Kind.Local]);
    expect(serverIdOf(c)).toBe(100);
  });

  it('id server lớn nhất vẫn là số nguyên an toàn', () => {
    expect(Number.isSafeInteger(fromServer(2 ** 31 - 1))).toBe(true);
  });

  it('hết chỗ thì báo lỗi thay vì lấn sang tin server kế tiếp', () => {
    let id = fromServer(5);
    let count = 0;
    expect(() => {
      for (;;) {
        id = nextAfter(id, Kind.Unsent);
        count++;
      }
    }).toThrow('Hết chỗ');
    expect(count).toBe(2 ** 17);
  });

  it('chèn đúng chỗ, không chèn trùng', () => {
    const ids = [fromServer(1), fromServer(3)];
    insertSorted(ids, fromServer(2));
    insertSorted(ids, fromServer(2));
    expect(ids.map(serverIdOf)).toEqual([1, 2, 3]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Web A** chọn cách đơn giản hơn: cộng phần lẻ vào id, [lastMessageId + counter / 1e6](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/api/gramjs/apiBuilders/messages.ts#L99). Vẫn là "chừa chỗ giữa hai số nguyên", dễ đọc hơn, và hỏi loại thì kiểm `Number.isInteger`. Cái giá là số thực: phần lẻ không chính xác tuyệt đối khi id lớn.
- **`fractional-indexing`** trên npm tạo khoá dạng chuỗi, chen vào giữa bao nhiêu lần cũng được.
- **CRDT** (Yjs, Automerge) cần id duy nhất giữa nhiều máy cùng chen, chuyện mà cách này không giải quyết.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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

- **#52 ID chừa chỗ cho tin đang gửi** (bài này)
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
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
