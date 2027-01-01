---
title: 'Học từ Telegram #68: Vẽ bóng đổ một lần rồi kéo giãn mãi mãi'
description: 'Mỗi bong bóng chat có bo góc, đuôi và bóng đổ. Telegram Android vẽ đúng một bong bóng nhỏ cho mỗi kiểu rồi kéo giãn phần giữa. Viết lại cho canvas, kèm chỗ nó không nhanh như tôi tưởng.'
date: '2027-01-01T14:18'
series: telegram
seriesOrder: 68
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-nine-slice.png
tags: ['telegram', 'performance', 'canvas', 'rendering', 'graphics']
---

Bóng đổ mềm là phép làm mờ, và làm mờ thì đắt. Một màn hình chat có vài chục bong bóng, mỗi cái một kích thước. Vẽ trên canvas với `shadowBlur` nghĩa là làm mờ vài chục lần cho mỗi khung hình.

Nhưng nhìn kỹ thì các bong bóng giống nhau gần hết. Bốn góc y hệt. Cạnh trên là một dải lặp lại. Chỉ phần giữa là dài ngắn khác nhau. Vậy vẽ **một** cái thôi, rồi cắt ra.

> [!TIP]
> **Tóm tắt**
> - Vẽ khung nhỏ nhất có thể, kèm bóng, vào một ảnh. Làm đúng một lần.
> - Cắt thành 3×3 mảnh. Bốn góc chép nguyên, bốn cạnh kéo giãn **một chiều**, mảnh giữa kéo cả hai.
> - Bao nhiêu kiểu thì bấy nhiêu ảnh, không phụ thuộc số khung hay kích thước.
> - Với khung bo góc trơn, trình duyệt có thể đã tự tối ưu. Kỹ thuật này đáng nhất khi hình **có chi tiết riêng**, như cái đuôi.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-nine-slice" title="Demo tg-nine-slice" loading="lazy" style="height: 660px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-nine-slice" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgNineSlice.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgNineSlice.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bật tắt ô **Dùng ảnh chín mảnh** trong lúc bong bóng trôi: hình phải y hệt. Rồi bấm **Đo 200 bong bóng**.

## Telegram làm thế nào?

[getBackgroundDrawable](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/ActionBar/MessageDrawable.java#L353-L445) trong Telegram Android bắt đầu bằng hai con số:

```java
if (isTopNear && isBottomNear) { idx = 3; }
else if (isTopNear) { idx = 2; } …
if (isSelected && botButtonsBottom) { idx2 = 3; } …
```

Một tin đứng giữa nhóm có góc vuông hơn tin đầu nhóm. Tin đang được chọn có màu khác. 4 kiểu góc × 4 trạng thái là 16 ảnh, và [chỉ vẽ lại](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/ActionBar/MessageDrawable.java#L393-L395) khi bán kính, màu hay kiểu bóng đổi.

Mỗi ảnh chỉ 50×40 dp. Họ vẽ bong bóng có bóng vào đó, rồi gói thành `NinePatchDrawable`, chừa hai điểm ảnh chính giữa để kéo:

```java
backgroundDrawable[idx2][idx] = new NinePatchDrawable(bitmap,
  getByteBuffer(w / 2 - 1, w / 2 + 1, h / 2 - 1, h / 2 + 1, color).array(), …);
```

Từ đó, tin dài 2.000 chữ và tin "ok" dùng chung một ảnh.

Có chỗ kỹ thuật này **không** dùng được: bong bóng tô loang màu, vì màu phụ thuộc vị trí trên màn hình. Khi đó điều kiện `gradientShader == null` loại ra, và họ vẽ thẳng.

## Cơ chế bên dưới

```
┌────┬──────────┬────┐
│ A  │    ↔     │ B  │   góc:  chép 1:1
├────┼──────────┼────┤   ↔ ↕:  kéo một chiều
│ ↕  │    ⤢     │ ↕  │   ⤢:    kéo hai chiều (màu đặc)
├────┼──────────┼────┤
│ C  │    ↔     │ D  │
└────┴──────────┴────┘
```

Kéo giãn không làm mờ hình vì dải được kéo **đồng nhất theo đúng chiều kéo**. Cạnh trên của bóng đổ đổi theo chiều dọc, giữ nguyên theo chiều ngang.

Đo 200 bong bóng, canvas vẽ bằng CPU trong Chromium trên máy ảo:

| | thời gian |
| --- | --- |
| `shadowBlur` cho mỗi cái | 33,1 ms |
| ảnh chín mảnh | 20,9 ms |

Chỉ nhanh hơn khoảng 1,6 lần, kém xa con số tôi đoán lúc bắt đầu. Lý do tôi nghĩ tới: theo tôi biết, thư viện đồ hoạ Skia bên trong Chromium **đã** làm đúng mẹo này cho khung bo góc trơn. Bản đầu của demo không có đuôi, và chênh lệch ở đó cũng chỉ 1,4 lần. Hai canvas đều phải tô ngần ấy điểm ảnh, và ở 200 bong bóng lớn thì phần tô mới là phần nặng.

Trên Android mọi thứ khác: theo tôi biết, trước Android 9, `setShadowLayer` trên canvas tăng tốc GPU chỉ có tác dụng với chữ. Muốn bóng quanh một hình thì phải vẽ vào ảnh bằng CPU, và ảnh chín mảnh gần như bắt buộc. Tôi không đo trên máy Android.

## Viết lại

```ts title=src/lib/tgNineSlice.ts
constructor(style: BoxStyle, scale = 1) {
  // bóng lan ra ngoài cỡ shadowBlur, cộng độ lệch
  this.margin = Math.ceil(style.shadowBlur + Math.abs(style.shadowOffsetY));
  // góc phải chứa hết những gì không được kéo giãn: phần bo tròn, cái đuôi, và phần bóng ăn vào trong
  this.corner = this.margin + Math.ceil(Math.max(style.radius, (style.tail ?? 0) * 1.5, style.shadowBlur) + (style.tail ?? 0));
  this.scale = scale;
  const size = this.corner * 2 + 2; // chừa đúng 2 điểm ở giữa để kéo giãn
  this.image = new OffscreenCanvas(size * scale, size * scale);
  const ctx = this.image.getContext('2d')!;
  ctx.scale(scale, scale);
  // shadowBlur không đi theo scale của canvas, nên phải nhân tay
  const scaled = { ...style, shadowBlur: style.shadowBlur * scale, shadowOffsetY: style.shadowOffsetY * scale };
  drawBox(ctx, scaled, this.margin, this.margin, size - 2 * this.margin, size - 2 * this.margin);
}

draw(ctx: Context, x: number, y: number, width: number, height: number) {
  const { image, margin, corner, scale } = this;
  const size = corner * 2 + 2;
  // [chỗ trong ảnh, dài trong ảnh, chỗ trên màn hình, dài trên màn hình] cho ba khúc của mỗi trục
  const cuts = (start: number, length: number) => {
    const from = start - margin;
    const total = length + 2 * margin;
    // khung nhỏ hơn hai góc cộng lại thì cắt bớt góc, chứ không để hai góc chồng lên nhau: bóng vẽ hai lần thành vệt đậm
    const first = Math.min(corner, Math.floor(total / 2));
    const last = Math.min(corner, total - first);
    return [
      [0, first, from, first],
      [corner, 2, from + first, total - first - last],
      [size - last, last, from + total - last, last],
    ];
  };
  for (const [sy, sh, dy, dh] of cuts(y, height)) {
    for (const [sx, sw, dx, dw] of cuts(x, width)) {
      if (dw > 0 && dh > 0) ctx.drawImage(image, sx * scale, sy * scale, sw * scale, sh * scale, dx, dy, dw, dh);
    }
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgNineSlice.ts

```ts title=src/lib/tgNineSlice.ts
/**
 * Vẽ khung bo góc có bóng đổ đúng một lần vào một ảnh nhỏ, rồi kéo giãn phần giữa cho mọi kích thước.
 * Theo ý tưởng MessageDrawable của Telegram Android, nơi bong bóng chat là một ảnh chín mảnh. Viết lại từ đầu.
 */
export interface BoxStyle {
  radius: number;
  color: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  /** bề rộng cái đuôi ở góc dưới bên trái, nằm trong khung. 0 là không có đuôi. */
  tail?: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Bong bóng chat: khung bo góc, thêm một cái đuôi cong. */
function trace(ctx: Context, { radius, tail = 0 }: BoxStyle, x: number, y: number, width: number, height: number) {
  const left = x + tail;
  const bottom = y + height;
  ctx.beginPath();
  ctx.roundRect(left, y, width - tail, height, [radius, radius, radius, tail ? 0 : radius]);
  if (!tail) return;
  ctx.moveTo(left + 1, bottom - tail * 1.5);
  ctx.lineTo(left + 1, bottom);
  ctx.lineTo(x, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - tail * 1.5);
  ctx.closePath();
}

/** Cách thẳng: mỗi khung tự làm mờ bóng của nó. */
export function drawBox(ctx: Context, style: BoxStyle, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.fillStyle = style.color;
  ctx.shadowColor = style.shadowColor;
  ctx.shadowBlur = style.shadowBlur;
  ctx.shadowOffsetY = style.shadowOffsetY;
  trace(ctx, style, x, y, width, height);
  ctx.fill();
  ctx.restore();
}

export class NineSlice {
  private image: OffscreenCanvas;
  /** phần bóng tràn ra ngoài khung, và bề dày của góc trong ảnh */
  private margin: number;
  private corner: number;
  private scale: number;

  constructor(style: BoxStyle, scale = 1) {
    // bóng lan ra ngoài cỡ shadowBlur, cộng độ lệch
    this.margin = Math.ceil(style.shadowBlur + Math.abs(style.shadowOffsetY));
    // góc phải chứa hết những gì không được kéo giãn: phần bo tròn, cái đuôi, và phần bóng ăn vào trong
    this.corner = this.margin + Math.ceil(Math.max(style.radius, (style.tail ?? 0) * 1.5, style.shadowBlur) + (style.tail ?? 0));
    this.scale = scale;
    const size = this.corner * 2 + 2; // chừa đúng 2 điểm ở giữa để kéo giãn
    this.image = new OffscreenCanvas(size * scale, size * scale);
    const ctx = this.image.getContext('2d')!;
    ctx.scale(scale, scale);
    // shadowBlur không đi theo scale của canvas, nên phải nhân tay
    const scaled = { ...style, shadowBlur: style.shadowBlur * scale, shadowOffsetY: style.shadowOffsetY * scale };
    drawBox(ctx, scaled, this.margin, this.margin, size - 2 * this.margin, size - 2 * this.margin);
  }

  draw(ctx: Context, x: number, y: number, width: number, height: number) {
    const { image, margin, corner, scale } = this;
    const size = corner * 2 + 2;
    // [chỗ trong ảnh, dài trong ảnh, chỗ trên màn hình, dài trên màn hình] cho ba khúc của mỗi trục
    const cuts = (start: number, length: number) => {
      const from = start - margin;
      const total = length + 2 * margin;
      // khung nhỏ hơn hai góc cộng lại thì cắt bớt góc, chứ không để hai góc chồng lên nhau: bóng vẽ hai lần thành vệt đậm
      const first = Math.min(corner, Math.floor(total / 2));
      const last = Math.min(corner, total - first);
      return [
        [0, first, from, first],
        [corner, 2, from + first, total - first - last],
        [size - last, last, from + total - last, last],
      ];
    };
    for (const [sy, sh, dy, dh] of cuts(y, height)) {
      for (const [sx, sw, dx, dw] of cuts(x, width)) {
        if (dw > 0 && dh > 0) ctx.drawImage(image, sx * scale, sy * scale, sw * scale, sh * scale, dx, dy, dw, dh);
      }
    }
  }
}
```

:::

## Đi qua code

- **`corner` phải chứa hết phần không kéo được**: bo góc, đuôi, và cả phần bóng ăn vào phía trong. Thiếu phần sau thì bóng ở gần góc bị kéo thành vệt.
- **`scale`** cho màn hình nét cao. Ảnh lớn gấp đôi, toạ độ đích giữ nguyên.
- **`shadowBlur` không đi theo `ctx.scale()`.** Chuẩn canvas quy định như vậy. Quên nhân tay là bóng trên màn hình 2× mỏng đi một nửa.
- **Chừa 2 điểm ở giữa, không phải 1.** Lấy mẫu có làm mượt sẽ đọc sang điểm bên cạnh. Hai điểm giống nhau thì an toàn hơn.

**Khác bản gốc:** nơi gọi tự giữ cache theo kiểu. Với React thì một `Map` với khoá là chuỗi ghép từ màu, bán kính và trạng thái là đủ.

## Edge case và cạm bẫy

- **Khung nhỏ hơn hai góc cộng lại.** Bản đầu của tôi để hai góc chồng lên nhau, và bóng bị vẽ hai lần thành một vệt đậm. Bản này cắt bớt góc. Với khung quá thấp vẫn còn một đường nối rất mờ ở giữa bóng, vì hai nửa không thật sự khớp. Đặt chiều cao tối thiểu thì hết.
- **Toạ độ lẻ.** Vẽ ở `x = 10.5` làm các mảnh được làm mượt ở mép và hiện đường nối. Làm tròn `x`, `y`, `width`, `height`.
- **Hoạ tiết ở giữa** (ca rô, loang màu) bị kéo méo. Vẽ nó ở lượt riêng.
- **Đổi chủ đề** phải dựng lại mọi ảnh. 16 ảnh nhỏ thì không đáng kể.

## Dùng trong dự án

- **Canvas và WebGL:** trình soạn sơ đồ, game, bảng trắng. Ảnh chín mảnh là cách chuẩn để vẽ khung co giãn trong game.
- **CSS có sẵn:** `border-image` với `border-image-slice` và từ khoá `fill`.

```css
.bubble {
  border: 24px solid transparent;
  border-image: url(bubble.png) 24 fill / 24px stretch;
}
```

Còn `box-shadow` bình thường trên phần tử DOM thì cứ dùng. Trình duyệt vẽ một lần rồi giữ lại, và cuộn không làm mờ lại.

## Kiểm thử

Cần canvas thật nên tôi kiểm bằng mắt trong demo, gồm cả khung thấp 34 điểm, chỗ từng lộ vệt đậm. Trong dự án, vẽ cùng một khung bằng hai cách rồi so từng điểm ảnh, cho phép lệch vài đơn vị.

## So với thư viện và chuẩn web

- **PixiJS** có `NineSliceSprite`, Phaser có `NineSlice`. Dùng chúng nếu đã ở trong đó.
- **[Bài 69](/blogs/telegram-fast-blur)** nói về chính phép làm mờ, cho lúc hình mỗi lần mỗi khác và không cache được.
- **[Bài 61](/blogs/telegram-text-background)** vẽ nền chữ bo góc lõm, trường hợp chín mảnh không đủ.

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
- **#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước** (bài này)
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
