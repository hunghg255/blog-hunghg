---
title: 'Học từ Telegram #64: Gộp các lớp hoà trộn thành một ảnh lúc đứng yên'
description: 'Nền chat của Telegram là hai lớp trộn kiểu soft-light, và trình duyệt trộn lại cả màn hình ở mỗi khung hình cuộn. Web K đợi hai giây yên rồi chụp kết quả thành một ảnh. Phần hay là lúc nào không nên làm.'
date: '2027-01-01T14:10'
series: telegram
seriesOrder: 64
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-bake-layers.png
tags: ['telegram', 'performance', 'canvas', 'css', 'compositing']
---

`mix-blend-mode`, `backdrop-filter`, `filter: blur()`. Viết một dòng, đẹp ngay. Giá của nó không hiện ở chỗ viết: các lớp này không được trộn một lần rồi để đó. Có gì phía trên chuyển động là trình duyệt **trộn lại từ đầu**, cho cả vùng, ở mỗi khung hình.

Nền chat của Telegram là trường hợp xấu nhất: phủ kín màn hình, nằm dưới một danh sách cuộn suốt ngày, và gồm một lớp màu loang cộng một lớp hoạ tiết trộn kiểu `soft-light`. Nền thì đứng yên. Chỉ tin nhắn trôi.

> [!TIP]
> **Tóm tắt**
> - Khi các lớp đứng yên, vẽ kết quả đã trộn vào **một canvas đục** rồi ẩn các lớp thật.
> - Gắn canvas và ẩn lớp trong **cùng một nhịp**, mắt không thấy gì đổi.
> - Có gì chuyển động thì trả lại lớp thật **ngay**, và chỉ gộp lại sau một khoảng yên đủ dài.
> - Đặt trần bộ nhớ: ảnh phủ màn hình tốn `rộng × cao × 4` byte.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-bake-layers" title="Demo tg-bake-layers" loading="lazy" style="height: 740px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-bake-layers" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgBakeLayers.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgBakeLayers.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo bằng CPU** để so một lần trộn với một lần chép ảnh. Ô trạng thái cho biết đang dùng lớp thật hay ảnh gộp. Bấm **Xoay nền** thì nó quay về lớp thật ngay lập tức, rồi yên một giây thì gộp lại. Nhìn kỹ lúc chuyển: nền không nháy.

## Telegram làm thế nào?

[cachePattern.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/bubbles/cachePattern.ts#L9-L11) của Web K nói lý do ngay dòng đầu: Chromium làm lại lượt soft-light cỡ cả màn hình ở mỗi khung hình cuộn.

[draw](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/bubbles/cachePattern.ts#L34-L55) dựng lại đúng thứ mà CSS đang hiện:

```ts
ctx.drawImage(gradient, box.x, box.y - height / 4, box.width, box.height);
ctx.globalAlpha = Math.min(1, opacity);
ctx.globalCompositeOperation = 'soft-light';
ctx.drawImage(pattern, 0, 0);
pattern.after(canvas);
gradient.style.visibility = pattern.style.visibility = 'hidden';
```

Canvas mở với `alpha: false`. Ảnh đục thì bên dưới không cần vẽ gì nữa, và trình duyệt biết điều đó.

### Khi nào thì thôi

Nửa còn lại của file là các lý do để **không** dùng ảnh gộp:

- Quá 32 MB (chừng 8 triệu điểm ảnh) thì giữ lớp thật.
- Nền đang chuyển động: mỗi lần gửi tin, màu loang xoay một nhịp. Trả lớp thật ngay, hẹn hai giây.
- Cửa sổ đổi kích thước: bỏ ngay, hẹn 150 ms.
- Canvas mất ngữ cảnh vẽ vì máy ngủ hay GPU khởi động lại.

### Con số hai giây

[Chú thích ở đó](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/bubbles/cachePattern.ts#L67-L69) đáng để học hơn cả đoạn code. Họ đã thử gộp lại nhanh giữa hai lần gửi tin, và đo được **tốn thêm 21% CPU** so với để yên lớp thật, với nhịp gửi một tin mỗi 1,5 giây. Dựng cache cũng mất công. Cache bị bỏ trước khi kịp dùng là lỗ.

Đó là số của họ, trên bộ ghép hình chạy bằng CPU ở màn hình 2×. Tôi không lặp lại phép đo đó.

## Cơ chế bên dưới

Khi cuộn, trình duyệt cố không vẽ lại: nó chỉ dời các lớp đã vẽ rồi ghép chúng. `mix-blend-mode` phá điều này một phần. Kết quả trộn phụ thuộc thứ nằm dưới, nên bước ghép phải đọc lại điểm ảnh phía dưới, trộn vào một vùng đệm riêng, rồi ghi ra. Cỡ cả màn hình, 60 lần mỗi giây.

Nút **Đo bằng CPU** tách riêng phần đó ra, cho một khung 1600×900, Chromium trên máy ảo:

| | một khung |
| --- | --- |
| trộn hai lớp `soft-light` | 4,8 ms |
| chép một ảnh đã trộn | 0,5 ms |

4,8 ms là gần một phần ba ngân sách của khung hình 60 Hz. Có GPU thì con số nhỏ hơn nhiều, nhưng GPU của điện thoại rẻ tiền cũng có giới hạn.

Nói thẳng một điều: trong Chromium trên máy ảo, cuộn demo đạt 60 khung/giây ở **cả hai** chế độ. Máy còn dư sức thì bạn không thấy khác. Cái được là bớt tải: pin, quạt, và phần dư để làm việc khác. Trên máy yếu, phần bớt đó mới thành khung hình mượt hơn. Tôi chưa đo trên điện thoại thật.

## Viết lại

```ts title=src/lib/tgBakeLayers.ts
const live = () => {
  if (!canvas.isConnected) return;
  for (const layer of layers) layer.style.visibility = '';
  canvas.remove();
  canvas.width = canvas.height = 0; // trả bộ nhớ ngay, không đợi dọn rác
  onSwitch?.(false);
};

const bake = () => {
  const width = Math.round(last.clientWidth * devicePixelRatio);
  const height = Math.round(last.clientHeight * devicePixelRatio);
  if (!width || !height || width * height * 4 > maxBytes) return;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  paint(ctx, width, height);
  // gắn ảnh và ẩn lớp thật trong cùng một nhịp, nên không có khung hình nào trống
  last.after(canvas);
  for (const layer of layers) layer.style.visibility = 'hidden';
  onSwitch?.(true);
};

/** Gọi ở MỌI lần nội dung hoặc kích thước của lớp đổi. */
const changed = () => {
  cancel();
  live();
  timer = window.setTimeout(() => {
    if ('requestIdleCallback' in window) idle = requestIdleCallback(bake);
    else bake(); // Safari
  }, quietMs);
};
```

::: spoiler Xem toàn bộ src/lib/tgBakeLayers.ts

```ts title=src/lib/tgBakeLayers.ts
/**
 * Gộp các lớp hoà trộn đắt tiền thành một ảnh khi chúng đứng yên, và trả lại lớp thật ngay khi có gì chuyển động.
 * Theo ý tưởng cachePattern.ts của Telegram Web K. Viết lại từ đầu.
 */
export interface BakeOptions {
  /** các lớp thật, sẽ bị ẩn khi có ảnh gộp */
  layers: HTMLElement[];
  /** vẽ kết quả hoà trộn vào canvas */
  paint(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  /** phải yên bao lâu mới gộp */
  quietMs?: number;
  /** trên mức này thì thôi, giữ lớp thật: mỗi điểm ảnh tốn 4 byte */
  maxBytes?: number;
  onSwitch?(baked: boolean): void;
}

export function bakeWhenStill({ layers, paint, quietMs = 2000, maxBytes = 32 * 1024 * 1024, onSwitch }: BakeOptions) {
  const last = layers[layers.length - 1];
  const canvas = document.createElement('canvas');
  canvas.className = 'baked-layer';
  let timer = 0;
  let idle = 0;

  const live = () => {
    if (!canvas.isConnected) return;
    for (const layer of layers) layer.style.visibility = '';
    canvas.remove();
    canvas.width = canvas.height = 0; // trả bộ nhớ ngay, không đợi dọn rác
    onSwitch?.(false);
  };

  const bake = () => {
    const width = Math.round(last.clientWidth * devicePixelRatio);
    const height = Math.round(last.clientHeight * devicePixelRatio);
    if (!width || !height || width * height * 4 > maxBytes) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    paint(ctx, width, height);
    // gắn ảnh và ẩn lớp thật trong cùng một nhịp, nên không có khung hình nào trống
    last.after(canvas);
    for (const layer of layers) layer.style.visibility = 'hidden';
    onSwitch?.(true);
  };

  const cancel = () => {
    clearTimeout(timer);
    if ('cancelIdleCallback' in window) cancelIdleCallback(idle);
  };
  /** Gọi ở MỌI lần nội dung hoặc kích thước của lớp đổi. */
  const changed = () => {
    cancel();
    live();
    timer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) idle = requestIdleCallback(bake);
      else bake(); // Safari
    }, quietMs);
  };

  changed();
  return {
    changed,
    dispose() {
      cancel();
      live();
    },
  };
}
```

:::

## Đi qua code

- **Thứ tự trong `bake`:** vẽ xong, gắn canvas, rồi mới ẩn lớp. Cả ba trong một lượt JavaScript nên trình duyệt chỉ vẽ ra kết quả cuối.
- **`visibility: hidden` chứ không phải `display: none`.** Kích thước lớp vẫn còn để đo, và hiện lại không phải tính bố cục.
- **`canvas.width = 0`** trả bộ nhớ ngay. Bỏ canvas khỏi trang thì nó vẫn còn đó cho tới lần dọn rác.
- **`requestIdleCallback`** sau khi đã hết giờ chờ. Gộp là việc không gấp, đừng tranh với thao tác của người dùng.
- **`last.after(canvas)`** đặt ảnh đúng vị trí của lớp cuối, nên mọi thứ nằm trên vẫn nằm trên.

**Khác bản gốc:** không theo dõi việc mất ngữ cảnh canvas và không tự nghe `resize`; nơi gọi phải báo qua `changed()`.

## Edge case và cạm bẫy

- **Vẽ lại sai một chút là thấy.** `object-fit`, độ mờ, độ phân giải màn hình: `paint` phải cho ra đúng hình mà CSS cho ra. Chụp hai trạng thái rồi chồng lên nhau để kiểm.
- **`soft-light` của canvas và CSS cùng một công thức** theo chuẩn, nhưng màu có thể lệch nhẹ nếu trang dùng hệ màu rộng.
- **Đổi chủ đề sáng tối** cũng là một thay đổi. Quên gọi `changed()` là nền cũ nằm lại.
- **Ảnh từ tên miền khác** không có CORS vẫn vẽ được lên canvas (chỉ không đọc ra được), nên kỹ thuật này vẫn chạy.

## Dùng trong dự án

Ứng viên tốt có đủ ba điều: hoà trộn đắt, phủ diện rộng, và **đứng yên phần lớn thời gian** trong khi thứ khác chuyển động bên trên. Nền trang với vài vầng sáng mờ `filter: blur(80px)` là ví dụ hay gặp nhất, và thường tốt hơn nữa là xuất hẳn thành một file ảnh từ đầu.

Chỉ nên gộp lúc chạy khi kết quả phụ thuộc vào thứ người dùng chọn. Và bật mục *Paint flashing* cùng *Layer borders* trong DevTools trước khi viết dòng nào.

## Kiểm thử

Phần này phụ thuộc trình duyệt, nên tôi kiểm bằng mắt trên demo: chụp hai trạng thái, cuộn trong lúc chuyển, đổi nền giữa lúc đang đợi. Logic chờ thì có thể thử riêng với đồng hồ giả.

## So với thư viện và chuẩn web

- **`will-change: transform`** tách lớp ra riêng nhưng không tránh được việc trộn lại. Dùng bừa còn tốn thêm bộ nhớ.
- **`isolation: isolate`** giới hạn phạm vi trộn, tức là trộn với ít thứ hơn. Nên có dù bạn gộp hay không.
- **[Bài 39](/blogs/telegram-freeform-gradient)** nói về chính lớp màu loang đó, vẽ trên canvas 50×50 rồi phóng to.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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

- **#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên** (bài này)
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
