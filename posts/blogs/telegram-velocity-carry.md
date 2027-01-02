---
title: 'Học từ Telegram #62: Đổi đích giữa chừng mà không khựng, và vẫn tới đúng giờ'
description: 'Bấm tab khác khi ô sáng đang trượt, CSS transition bắt đầu lại từ vận tốc 0 nên khựng. Telegram iOS mang vận tốc cũ sang đoạn mới và cho nó tắt đúng lúc tới nơi.'
date: '2027-01-01T09:14'
series: telegram
seriesOrder: 62
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-velocity-carry.png
tags: ['telegram', 'animation', 'math', 'css', 'ux']
---

Ô sáng đang trượt từ tab 1 sang tab 4. Giữa đường bạn đổi ý, bấm tab 2. Với CSS `transition`, trình duyệt lấy vị trí hiện tại rồi bắt đầu một đoạn mới, và đoạn mới luôn khởi hành từ **đứng yên**. Một vật đang chạy nhanh bỗng dừng khựng rồi lăn bánh lại. Mắt bắt được ngay, dù khó nói ra là sai ở đâu.

Lò xo giải quyết được vì nó giữ vận tốc, nhưng lò xo không có giờ tới nơi cố định, khó ăn khớp với các chuyển động khác. Telegram iOS, trong thanh tab kính lỏng mới, có được cả hai: giữ vận tốc **và** tới đúng giờ.

> [!TIP]
> **Tóm tắt**
> - Vị trí = đường cong bình thường + một phần cộng thêm từ vận tốc mang theo.
> - Phần cộng thêm có dạng `t·e^(−ωt)`: bắt đầu với độ dốc 1, rồi tự tắt, như lò xo bị đẩy một cái.
> - Chọn ω = 7 / thời lượng thì nó tắt gần hết trong đoạn. Trừ thêm một đa thức bậc ba để hết **đúng** tại điểm cuối.
> - Chỉ cần vị trí và vận tốc lúc đổi đích. Lịch sử trước đó quên được.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-velocity-carry" title="Demo tg-velocity-carry" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-velocity-carry" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgVelocityCarry.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgVelocityCarry.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Tự bấm năm lần liền** và nhìn hai thanh. Rồi nhìn biểu đồ vận tốc: đường đỏ rơi thẳng đứng về 0 mỗi lần đổi đích, đường xanh liền mạch. Kéo thời lượng lên 1600ms để thấy rõ hơn.

## Telegram làm thế nào?

Comment đầu [LiquidLensMotionPlan.swift](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/LiquidLens/Sources/LiquidLensMotionPlan.swift#L4-L14) giải thích trọn ý tưởng bằng lời: chuyển động bắt đầu khi vật đang chạy thì mang theo **hiệu** giữa vận tốc đó và vận tốc riêng của đường cong lúc khởi hành; phần này tắt như lò xo tới hạn, và hết đúng lúc kết thúc.

Chữ "hiệu" quan trọng. Nếu đường cong tự nó đã khởi hành nhanh (ease-out) thì chỉ bù phần thiếu. [init](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/LiquidLens/Sources/LiquidLensMotionPlan.swift#L34-L39) đo độ dốc đầu của đường cong bằng cách lấy hai điểm sát nhau, nên dùng được với **mọi** đường cong:

```swift
let fraction = 1.0e-4
let slope = Double(progress(fraction) - progress(0.0)) / fraction / self.duration
```

[carriedDisplacement](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/LiquidLens/Sources/LiquidLensMotionPlan.swift#L83-L97) là công thức chính:

```swift
return elapsed * exp(-decay * elapsed) - (a * elapsed * elapsed + b * elapsed * elapsed * elapsed)
```

[velocity(at:)](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/LiquidLens/Sources/LiquidLensMotionPlan.swift#L67-L81) cũng lấy hai điểm sát nhau quanh thời điểm cần. Nhờ vậy đổi đích lần thứ hai, thứ ba đều được: vận tốc đọc ra đã gồm cả phần mang theo từ lần trước.

## Cơ chế bên dưới

Cần một hàm `d(t)` thoả bốn điều kiện:

| Lúc | Vị trí | Vận tốc |
| --- | --- | --- |
| bắt đầu | 0 (không nhảy) | 1 (nhận đủ vận tốc cũ) |
| kết thúc | 0 (tới đúng chỗ) | 0 (dừng hẳn) |

`t·e^(−ωt)` thoả hai điều kiện đầu, và gần thoả hai điều kiện sau. Với ω·T = 7, cuối đoạn nó còn `T·e^(−7)`, khoảng 0,09% của T. Gần hết, chưa hết. Một đa thức `a·t² + b·t³` có giá trị và độ dốc đều bằng 0 lúc bắt đầu, nên trừ nó đi **không đụng tới hai điều kiện đầu**, và hai hệ số `a`, `b` vừa đủ để ép hai điều kiện cuối.

Đa thức bậc ba một mình (Hermite) cũng thoả cả bốn điều kiện và ngắn hơn. Khác biệt là cảm giác: Hermite trải phần dư ra cả đoạn, còn dạng mũ dồn nó vào phần đầu, giống một vật thật mất đà.

## Viết lại

```ts title=src/lib/tgVelocityCarry.ts
/**
 * Độ lệch do một đơn vị vận tốc mang theo: t·e^(−ωt), tức lò xo tới hạn bị đẩy một cái.
 * Trừ đi một đa thức bậc ba để tại đúng `duration` cả độ lệch lẫn vận tốc bằng 0.
 */
private drift(t: number) {
  const d = this.duration;
  const w = DECAY / d;
  const endValue = d * Math.exp(-DECAY);
  const endSlope = Math.exp(-DECAY) * (1 - DECAY);
  const a = (3 * endValue - endSlope * d) / d ** 2;
  const b = (endSlope - (2 * endValue) / d) / d ** 2;
  return t * Math.exp(-w * t) - (a * t ** 2 + b * t ** 3);
}

position(now: number) {
  const t = now - this.startedAt;
  if (t <= 0) return this.from;
  if (t >= this.duration) return this.to;
  return this.from + (this.to - this.from) * this.easing(t / this.duration) + this.carried * this.drift(t);
}

/** Đổi đích ngay lúc này. Đoạn cũ bỏ đi, chỉ vị trí và vận tốc đi tiếp. */
retarget(to: number, now: number, duration = this.duration) {
  return new Glide(this.position(now), to, now, duration, this.velocity(now), this.easing);
}
```

::: spoiler Xem toàn bộ src/lib/tgVelocityCarry.ts

```ts title=src/lib/tgVelocityCarry.ts
/**
 * Đổi đích khi đang chạy dở mà không khựng: đoạn mới mang theo vận tốc của đoạn cũ, vẫn tới nơi đúng giờ.
 * Theo ý tưởng LiquidLensPositionSegment của Telegram iOS. Viết lại từ đầu.
 */
export type Easing = (t: number) => number;
export const easeInOut: Easing = (t) => t * t * (3 - 2 * t);

/** Lò xo tới hạn với ω = 7 / thời lượng thì phần mang theo tắt gần hết ngay trong đoạn chạy. */
const DECAY = 7;

export class Glide {
  readonly from: number;
  readonly to: number;
  readonly startedAt: number;
  readonly duration: number;
  private easing: Easing;
  /** phần vận tốc mà đường cong tự nó không có, phải cộng thêm */
  private carried: number;

  constructor(from: number, to: number, startedAt: number, duration: number, velocity = 0, easing: Easing = easeInOut) {
    this.from = from;
    this.to = to;
    this.startedAt = startedAt;
    this.duration = duration;
    this.easing = easing;
    const tiny = 1e-4;
    const ownVelocity = ((to - from) * (easing(tiny) - easing(0))) / tiny / duration;
    this.carried = velocity - ownVelocity;
  }

  /**
   * Độ lệch do một đơn vị vận tốc mang theo: t·e^(−ωt), tức lò xo tới hạn bị đẩy một cái.
   * Trừ đi một đa thức bậc ba để tại đúng `duration` cả độ lệch lẫn vận tốc bằng 0.
   */
  private drift(t: number) {
    const d = this.duration;
    const w = DECAY / d;
    const endValue = d * Math.exp(-DECAY);
    const endSlope = Math.exp(-DECAY) * (1 - DECAY);
    const a = (3 * endValue - endSlope * d) / d ** 2;
    const b = (endSlope - (2 * endValue) / d) / d ** 2;
    return t * Math.exp(-w * t) - (a * t ** 2 + b * t ** 3);
  }

  position(now: number) {
    const t = now - this.startedAt;
    if (t <= 0) return this.from;
    if (t >= this.duration) return this.to;
    return this.from + (this.to - this.from) * this.easing(t / this.duration) + this.carried * this.drift(t);
  }

  velocity(now: number) {
    if (now < this.startedAt || now >= this.startedAt + this.duration) return 0;
    const h = this.duration * 1e-4;
    return (this.position(now + h) - this.position(Math.max(this.startedAt, now - h))) / (now + h - Math.max(this.startedAt, now - h));
  }

  /** Đổi đích ngay lúc này. Đoạn cũ bỏ đi, chỉ vị trí và vận tốc đi tiếp. */
  retarget(to: number, now: number, duration = this.duration) {
    return new Glide(this.position(now), to, now, duration, this.velocity(now), this.easing);
  }
}
```

:::

## Đi qua code

- **Đối tượng không đổi sau khi tạo.** Đổi đích là tạo đoạn mới từ (vị trí, vận tốc) hiện tại. Không có "trạng thái đang chạy" nào để sai.
- **Vị trí là hàm của thời gian**, nên rớt khung không làm lệch đường đi, khác với lò xo tính từng bước.
- **Vận tốc tính bằng hai điểm lệch nhau một chút**, không cần công thức đạo hàm của đường cong. Ở đầu đoạn chỉ lấy một phía, để không đọc vị trí trước khi bắt đầu.
- **Có thể vọt quá đích một chút** khi đang chạy nhanh mà đích mới ở ngay gần. Đó là hành vi đúng của một vật có đà.

**Khác bản gốc:** một chiều thay vì hai, đường cong mặc định là `3t² − 2t³`.

## Edge case và cạm bẫy

- **Vận tốc cực lớn** (đổi đích ngay sau khi kéo mạnh tay) làm vọt xa. Chặn trần vận tốc mang theo theo quãng đường còn lại.
- **Đổi đích liên tục mỗi khung** (đích bám theo ngón tay) thì cách này không hợp; dùng lò xo hoặc bám thẳng.
- **Thuộc tính không được phép vọt** như độ mờ hay chiều rộng thì phải kẹp giá trị.
- **Chạy bằng `requestAnimationFrame`** trên luồng chính, nên kẹt luồng là khựng. Với đoạn biết trước, có thể tính sẵn 30 điểm rồi đưa cho Web Animations API với `easing: linear(...)`.

## Dùng trong dự án

Chỗ nào người dùng hay đổi ý giữa chừng: thanh tab, băng ảnh, tấm trượt từ đáy, camera chạy theo ô đang chọn trong trò chơi. Thử bằng cách bấm thật nhanh; nếu thấy khựng thì đó là chỗ cần.

Đừng dùng cho mọi chuyển động. Một menu mở 150ms không ai kịp đổi ý giữa chừng.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgVelocityCarry.test.ts
import { describe, expect, it } from 'vitest';
import { Glide } from './tgVelocityCarry';

describe('velocity carry', () => {
  it('đổi đích không làm vận tốc nhảy', () => {
    const first = new Glide(0, 300, 0, 400);
    const second = first.retarget(-100, 150);
    expect(Math.abs(second.position(150) - first.position(150))).toBeLessThan(1e-9);
    expect(Math.abs(second.velocity(150.1) - first.velocity(150))).toBeLessThan(0.02);
  });

  it('tới đúng đích, đúng giờ, và dừng êm', () => {
    const glide = new Glide(0, 300, 0, 400, 5);
    expect(Math.abs(glide.position(399.999) - 300)).toBeLessThan(0.01);
    expect(Math.abs(glide.velocity(399.9))).toBeLessThan(0.01);
    expect(glide.position(400)).toBe(300);
  });

  it('bấm dồn mười lần vẫn liền mạch', () => {
    let glide = new Glide(0, 100, 0, 300);
    for (let i = 1; i <= 10; i++) {
      const now = i * 47;
      const velocity = glide.velocity(now);
      glide = glide.retarget(i % 2 ? 0 : 100, now);
      expect(Math.abs(glide.velocity(now + 0.05) - velocity)).toBeLessThan(0.02);
    }
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS transition** khi bị đổi đích bắt đầu lại với vận tốc 0. Nó chỉ rút ngắn thời lượng khi **đảo chiều về đúng chỗ cũ**.
- **Motion** (trước là Framer Motion) và **React Spring** dùng lò xo và giữ vận tốc khi đổi đích, nhưng thời điểm dừng phụ thuộc vào độ cứng. Motion cho đặt `duration` với lò xo, gần với ý này.
- **`animation-composition: add`** của Web Animations cho phép cộng nhiều chuyển động lên nhau: cứ thêm một đoạn mới và để đoạn cũ tự tắt. Cùng mục đích, không cần tính gì, khó kiểm soát khi bấm quá nhiều lần. Đây cũng là cách Core Animation trên iOS làm từ lâu.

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
- **#62 Đổi đích giữa chừng mà không khựng** (bài này)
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
