---
title: 'Học từ Telegram #66: contain giúp chỗ nào, và hại chỗ nào'
description: 'Một dòng CSS khiến tin nhắn mới không kéo cả nghìn tin khác phải vẽ lại. Nhưng đo kỹ thì nó không hề làm bố cục nhanh hơn. Telegram dùng contain, content-visibility auto và hidden, mỗi thứ cho một việc.'
date: '2027-01-01T14:14'
series: telegram
seriesOrder: 66
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-css-contain.png
tags: ['telegram', 'performance', 'css', 'layout', 'rendering']
---

Chèn một tin vào đầu danh sách 3.000 tin. Không tin nào khác đổi nội dung, chỉ nhích xuống 60 điểm. Vậy mà khung hình đó mất 27 ms. Thêm `contain: layout style` vào mỗi tin: 9 ms.

Lời khuyên "thêm `contain` cho nhanh" có ở khắp nơi, và thường đi kèm lời giải thích rằng nó giúp trình duyệt khỏi tính lại bố cục. Tôi đo thử và phần bố cục **không nhanh hơn**, có lúc còn chậm hơn. Cái nhanh lên là phần **vẽ**. Hiểu nhầm chỗ này thì sẽ đặt nó vào nhầm nơi.

> [!TIP]
> **Tóm tắt**
> - `contain: layout style` trên từng dòng: dòng khác dịch chuyển thì dòng này chỉ bị **dời**, không bị vẽ lại.
> - `content-visibility: auto`: dòng ngoài màn hình bỏ qua luôn bố cục và vẽ. Thắng lớn khi **đổi bề rộng**.
> - `content-visibility: hidden`: cả một khung đang bị che thì đóng băng, giữ nguyên trạng thái.
> - Không cái nào miễn phí. Đo trên trang của bạn trước.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-css-contain" title="Demo tg-css-contain" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-css-contain" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgContain.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgContain.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo**, đợi vài giây. Ba kiểu thay đổi, ba mức cách ly, cùng 3.000 tin thật trong DOM. Chạy lại vài lần: con số nhảy, thứ tự thì gần như không.

## Telegram làm thế nào?

### contain cho từng tin

[_chatBubble.scss](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/scss/partials/_chatBubble.scss#L204-L211) của Web K có một chú thích hiếm gặp về độ chính xác. Tóm lại: một trang tin mới chèn lên trên sẽ dời mọi tin bên dưới. Có `contain` thì mỗi tin được dời ở dạng đã vẽ. Không có thì tất cả bị vẽ lại từ đầu, và điện thoại hiện nền trơn trong lúc chờ.

```scss
contain: layout style;

&.is-out {
  contain: var(--message-out-gradient-contain, layout style);
}
```

Họ ghi rõ phải có **cả hai** chữ: chỉ một trong hai thì trình duyệt không cách ly gì.

Và có ngoại lệ ngay bên dưới. Tin gửi đi có thể dùng nền loang màu chạy liền mạch qua cả màn hình, ghép từ các mảnh `position: fixed`. `contain: layout` biến bong bóng thành khung tham chiếu cho `fixed` bên trong, và mảnh nền sẽ nằm sai chỗ. Nên khi bật kiểu nền đó, [một biến CSS](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/outgoingMessageGradient.ts#L23) tắt `contain` đi.

### content-visibility cho bảng tin

Phần đọc tin tức có bài dài, và [mỗi bài](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/news/news.module.scss#L416-L423) dùng `content-visibility: auto` cùng `contain-intrinsic-size: auto <cao dự kiến>`. Chữ `auto` ở đầu nghĩa là: đã từng thấy thì nhớ chiều cao thật, chưa thấy thì dùng số dự kiến.

Có một cái bẫy họ ghi lại [ngay trên đó](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/news/news.module.scss#L379-L381): trình duyệt nhớ cả chiều cao **đã bị kéo giãn** của ô lưới. Một ô cao từng kéo cả hàng cao theo, thì các ô kia nhớ luôn chiều cao đó và hàng không co lại được nữa. Cách chữa của họ là đặt chiều cao cố định cho ô.

Web A cũng làm vậy ở [NewsFeedPost](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/middle/news/NewsFeedPost.module.scss#L269-L274).

### hidden cho thứ bị che

Trên điện thoại, mở một chat thì nó trượt lên che danh sách. [Khung bị che](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/scss/partials/_chat.scss#L681-L685) nhận `content-visibility: hidden`. DOM, vị trí cuộn và trạng thái còn nguyên, nhưng không tốn gì cho tới khi quay lại.

## Cơ chế bên dưới

Một khung hình đi qua: **style → bố cục → vẽ → ghép**. Cách ly cắt ở những chỗ khác nhau:

| | bố cục của dòng khác | vẽ lại dòng khác |
| --- | --- | --- |
| không có gì | phải xét | phải vẽ |
| `contain: layout style` | vẫn phải xét vị trí | giữ bản đã vẽ |
| `content-visibility: auto` | bỏ qua nếu ở ngoài màn hình | bỏ qua |

Kết quả trong Chromium trên máy ảo, 3.000 tin, trung vị của 9 lần. Số đầu là cả khung hình, số trong ngoặc là riêng style và bố cục, đơn vị ms:

| | không có gì | `contain` | `auto` |
| --- | --- | --- | --- |
| sửa chữ trong một tin | 14 (2,4) | 8,8 (5,6) | 6 (1,1) |
| chèn một tin lên đầu | 27,2 (1,8) | 9 (4,1) | 13 (3,8) |
| đổi bề rộng khung chat | 108 (45,8) | 97 (42,9) | 12 (3,7) |

Ba điều đáng rút ra:

1. Với `contain`, số trong ngoặc ở hai dòng đầu **tăng lên**. Trình duyệt phải giữ ranh giới cho 3.000 khối.
2. Phần thắng nằm ở hiệu của hai số: vẽ từ 25 ms xuống 5 ms khi chèn.
3. Đổi bề rộng thì mọi tin đều phải xuống dòng lại. `contain` không giúp gì đáng kể. Lần đo trước của tôi nó còn chậm hơn hẳn không có gì (81 so với 57 ms). Chỉ `auto` thắng, vì nó không tính những tin bạn không thấy.

Máy ảo này không có GPU nên phần vẽ nặng hơn máy thật. Tỉ lệ trên máy bạn sẽ khác.

## Viết lại

Kỹ thuật ở đây là một dòng CSS. Thứ đáng viết là **cái cân** để biết nó có giúp bạn không.

```ts title=src/lib/tgContain.ts
export const isolationCss: Record<Isolation, string> = {
  none: '',
  contain: 'contain: layout style;',
  auto: 'content-visibility: auto; contain-intrinsic-size: auto 52px;',
};

/** ms để trình duyệt tính lại style và bố cục, ép ngay tại chỗ. */
export function layoutCost(list: HTMLElement, change: () => void) {
  void list.offsetHeight; // việc còn nợ từ trước không được tính vào
  const start = performance.now();
  change();
  void list.offsetHeight;
  return performance.now() - start;
}
```

::: spoiler Xem toàn bộ src/lib/tgContain.ts

```ts title=src/lib/tgContain.ts
/**
 * Đo cái giá của một thay đổi nhỏ trong danh sách dài, với từng mức cách ly CSS. Không phải kỹ thuật, chỉ là cái cân.
 */
export type Isolation = 'none' | 'contain' | 'auto';

export const isolationCss: Record<Isolation, string> = {
  none: '',
  contain: 'contain: layout style;',
  auto: 'content-visibility: auto; contain-intrinsic-size: auto 52px;',
};

/** ms để trình duyệt tính lại style và bố cục, ép ngay tại chỗ. */
export function layoutCost(list: HTMLElement, change: () => void) {
  void list.offsetHeight; // việc còn nợ từ trước không được tính vào
  const start = performance.now();
  change();
  void list.offsetHeight;
  return performance.now() - start;
}

/** ms từ lúc đổi tới lúc khung hình đó được luồng chính vẽ xong (style, bố cục, paint). */
export const frameCost = (change: () => void) =>
  new Promise<number>((resolve) => {
    requestAnimationFrame(() => {
      const start = performance.now();
      change();
      // gửi ngay trong requestAnimationFrame: tác vụ này chỉ tới lượt sau khi khung hiện tại đã vẽ xong
      const channel = new MessageChannel();
      channel.port1.onmessage = () => resolve(performance.now() - start);
      channel.port2.postMessage(0);
    });
  });

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
```

:::

## Đi qua code

- **`void list.offsetHeight` trước khi bấm giờ** dọn nợ. Nếu không, bạn tính cả việc của người khác.
- **`frameCost` đo tới hết phần vẽ.** Tin nhắn qua `MessageChannel` gửi trong `requestAnimationFrame` chỉ tới lượt sau khi khung hiện tại đã vẽ xong. `setTimeout(0)` cũng gần đúng nhưng hay bị làm tròn lên.
- **Trung vị**, không phải trung bình. Một lần dọn rác kéo lệch trung bình rất xa.
- **Mỗi lần đổi phải khác lần trước.** Bản đầu của tôi đổi bề rộng về đúng giá trị cũ, và đo ra 0 ms bố cục. Trình duyệt thấy không có gì để làm.

## Edge case và cạm bẫy

- **`contain: layout` tạo khung tham chiếu mới** cho `position: fixed` và `absolute`, tạo ngữ cảnh xếp lớp, và chặn margin gộp. Menu bung ra từ trong tin nhắn có thể nằm dưới tin kế tiếp.
- **`contain: paint` cắt phần tràn ra ngoài.** Bóng đổ, đuôi bong bóng, hiệu ứng phản ứng bay lên đều mất. Telegram không dùng nó cho tin nhắn. `content-visibility: auto` thì **có** bật `paint`.
- **`contain: size` mà quên chiều cao** thì khối co về 0.
- **Thanh cuộn nhảy** với `auto` khi chiều cao dự kiến lệch nhiều so với thật. Đặt `contain-intrinsic-size` gần đúng nhất có thể.
- **Tìm trong trang và trình đọc màn hình** vẫn hoạt động với `auto`. Với `hidden` thì không.

## Dùng trong dự án

- Danh sách vài trăm mục, hay chèn ở đầu: thử `contain: layout style` cho từng mục.
- Trang dài nhiều phần: `content-visibility: auto` cho từng phần ở ngoài màn hình đầu.
- Tab và khung trượt: `content-visibility: hidden` thay cho `display: none` khi muốn quay lại thật nhanh.
- Vài nghìn mục trở lên: ảo hoá. CSS không xoá được chi phí bộ nhớ của DOM.

## Kiểm thử

Demo chính là phép thử: dán CSS của bạn vào `isolationCss` rồi chạy. Ngoài ra, bật *Rendering → Paint flashing* trong DevTools rồi chèn một mục. Cả danh sách nháy xanh nghĩa là chưa cách ly.

## So với thư viện và chuẩn web

- **Ảo hoá (TanStack Virtual…)** bỏ hẳn DOM ở xa nên tiết kiệm cả bộ nhớ, đổi lại mất tìm trong trang và phải lo chiều cao. Với danh sách vài trăm tới vài nghìn mục, tôi sẽ thử `content-visibility` trước.
- **`will-change: transform`** trên từng dòng cũng giữ bản đã vẽ, bằng cách cấp cho mỗi dòng một lớp riêng trong bộ nhớ. Vài nghìn lớp thì tệ hơn bệnh.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#66 contain: chèn một tin mà không vẽ lại cả nghìn tin** (bài này)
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
