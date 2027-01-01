---
title: 'Học từ Telegram #70: Cache sticker động bằng phần chênh lệch, và so với khung nào mới đúng'
description: '60 khung hình của một sticker là 6 MB điểm ảnh. Telegram iOS chỉ lưu phần khác so với khung trước, làm tròn rồi nén. Cái khó là so với khung nào, vì chọn nhầm thì hình bẩn dần.'
date: '2027-01-01T14:22'
series: telegram
seriesOrder: 70
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-frame-delta.png
tags: ['telegram', 'performance', 'animation', 'compression', 'canvas']
---

Sticker động của Telegram là file vector. Dựng mỗi khung nghĩa là tính lại đường cong rồi tô màu, và một màn hình có thể có hàng chục cái. [Bài 12](/blogs/telegram-lottie-player) kể web dựng chúng trong worker. Cách khác là dựng **một lần**, cất điểm ảnh, rồi phát lại như video.

Nhưng điểm ảnh thì to. Một sticker 160×160, 60 khung, bốn kênh là 6,1 MB. Nén từng khung như ảnh thì còn 767 KB. Trong khi đó, từ khung này sang khung sau phần lớn hình đứng yên.

> [!TIP]
> **Tóm tắt**
> - Lưu **phần chênh lệch** so với khung trước. Chỗ nào đứng yên thì ra 0, và dãy số 0 nén rất tốt.
> - Làm tròn phần chênh lệch để nhỏ hơn nữa, chịu mất một chút chi tiết.
> - Khi đã làm tròn, phải so với **khung mà máy đọc sẽ dựng được**, không phải khung gốc. Sai chỗ này thì lỗi dồn từ khung này sang khung khác.
> - Muốn nhảy tới giữa thì cần khung đầy đủ chen vào, hoặc chấp nhận dựng từ đầu.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-frame-delta" title="Demo tg-frame-delta" loading="lazy" style="height: 620px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-frame-delta" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFrameDelta.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFrameDelta.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Nén** rồi nhìn ba ảnh. Ảnh giữa và ảnh phải cùng mức làm tròn, chỉ khác khung đem ra so. Kéo làm tròn lên 16 rồi nén lại: ảnh phải để lại vệt bẩn phía sau hình đang chạy, ảnh giữa thì không.

## Telegram làm thế nào?

Telegram iOS có cả một bộ nén video nhỏ tự viết, tên là [DCTAnimationCacheImpl](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DCTAnimationCacheImpl/Sources/DCTAnimationCacheImpl.swift#L176-L180), và [AccountContext](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Sources/AccountContext.swift#L393-L397) dùng nó làm cache chính thức cho hình động.

Một khung đi qua các bước quen thuộc của chuẩn video: đổi sang độ sáng và màu (YUVA), giảm phân giải màu, biến đổi DCT, làm tròn, rồi nén cả dòng bằng [LZFSE](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DCTAnimationCacheImpl/Sources/DCTAnimationCacheImpl.swift#L9) của Apple. Ba mức chất lượng là hằng số: 70 cho độ sáng, 88 cho màu và 22 cho phần chênh lệch. Phần chênh lệch chịu làm tròn mạnh hơn hẳn.

Đoạn đáng đọc nhất là [chỗ chọn giữa khung đầy đủ và khung chênh lệch](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DCTAnimationCacheImpl/Sources/DCTAnimationCacheImpl.swift#L377-L396):

```swift
//previous + delta = current
//delta = current - previous
yuvaSurface.toCoefficients(target: differenceCoefficients)
differenceCoefficients.subtract(other: previousFrameCoefficients)
differenceCoefficients.dct4x4(dctData: dctData, target: dctCoefficients)

//previous + delta = current
dctCoefficients.idct4x4Add(dctData: dctData, target: previousFrameCoefficients)
```

Dòng cuối là mấu chốt. Sau khi nén phần chênh lệch, bộ nén **giải nén lại chính nó** và cộng vào `previousFrameCoefficients`. Khung tiếp theo sẽ được so với kết quả đó, không phải với khung gốc. [Phía đọc](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DCTAnimationCacheImpl/Sources/DCTAnimationCacheImpl.swift#L666-L674) làm đúng phép cộng ấy, nên hai bên luôn giữ cùng một hình.

Một chi tiết nhỏ: trên máy không phải arm64, [mọi khung đều là khung đầy đủ](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DCTAnimationCacheImpl/Sources/DCTAnimationCacheImpl.swift#L362-L366). Bản chênh lệch chỉ dành cho chip mà họ thật sự giao hàng.

Android chọn ngược lại. [BitmapsCache](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/messenger/utils/BitmapsCache.java#L295-L305) nén từng khung riêng lẻ và lưu kèm bảng vị trí. File to hơn, đổi lại nhảy tới khung nào cũng được và [nhiều luồng](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/messenger/utils/BitmapsCache.java#L51) nén song song được, vì không khung nào phụ thuộc khung nào.

## Cơ chế bên dưới

Giả sử một điểm ảnh tối dần, mỗi khung tăng 3, và ta làm tròn về bội của 8.

| khung | giá trị gốc | so với khung gốc: lưu, dựng ra | so với khung dựng được: lưu, dựng ra |
| --- | --- | --- | --- |
| 1 | 3 | 0, ra 0 | 0, ra 0 |
| 2 | 6 | 0, ra 0 | 1, ra 8 |
| 3 | 9 | 0, ra 0 | 0, ra 8 |
| 4 | 12 | 0, ra 0 | 1, ra 16 |
| 20 | 60 | 0, **ra 0** | ra 56 hoặc 64 |

So với khung gốc thì bước nào cũng thấy "chỉ khác 3, làm tròn là 0", và sai số cộng mãi. So với khung dựng được thì phần đã bỏ qua vẫn nằm trong hiệu lần sau, nên sai số không bao giờ quá nửa bước làm tròn.

Đo với một sticker giả lập 160×160, 60 khung, nén bằng `deflate`, trên Node 22:

| cách | kích thước | sai lớn nhất mỗi kênh |
| --- | --- | --- |
| điểm ảnh thô | 6.144 KB | 0 |
| nén từng khung | 767 KB | 0 |
| chênh lệch, bội 4, đúng cách | 187 KB | 2 |
| chênh lệch, bội 8, đúng cách | 154 KB | 4 |
| chênh lệch, bội 16, đúng cách | 124 KB | 8 |
| chênh lệch, bội 8, so nhầm khung | 122 KB | **118** |

Cách sai cho file nhỏ hơn 20%, và đó là cái bẫy: nhìn vào kích thước thì nó thắng. Dựng lại một khung mất khoảng 0,25 ms. Hình trong demo có nhiều màu chuyển hơn nên kích thước khác bảng này, nhưng thứ tự thì giống.

## Viết lại

```ts title=src/lib/tgFrameDelta.ts
/** Trả một mảng int8 cho cả dãy khung, chưa nén. */
export function encodeDeltas(frames: Uint8ClampedArray[], { step, closedLoop }: Options) {
  const size = frames[0].length;
  const out = new Int8Array(size * frames.length);
  const previous = new Int16Array(size); // bắt đầu từ khung đen trong suốt
  frames.forEach((frame, f) => {
    for (let i = 0; i < size; i++) {
      const level = Math.max(-128, Math.min(127, Math.round((frame[i] - previous[i]) / step)));
      out[f * size + i] = level;
      previous[i] = closedLoop ? clamp(previous[i] + level * step) : frame[i];
    }
  });
  return out;
}

/** Tiến một khung. Hết dãy thì quay về đầu. */
next() {
  const { pixels, levels, step } = this;
  if (this.index === this.count) this.index = 0;
  if (this.index === 0) pixels.fill(0);
  const base = this.index++ * pixels.length;
  // phần lớn là 0 (không đổi): bỏ qua cho nhanh
  for (let i = 0; i < pixels.length; i++) {
    const level = levels[base + i];
    if (level !== 0) pixels[i] += level * step;
  }
  return pixels;
}
```

::: spoiler Xem toàn bộ src/lib/tgFrameDelta.ts

```ts title=src/lib/tgFrameDelta.ts
/**
 * Cache khung hình của sticker động: lưu phần khác so với khung trước, đã làm tròn, rồi nén cả dãy.
 * Theo ý tưởng DCTAnimationCacheImpl của Telegram iOS, bỏ phần DCT. Viết lại từ đầu, định dạng riêng.
 */
export interface Options {
  /** làm tròn phần chênh lệch về bội số của step (từ 2 trở lên, để vừa int8): lớn thì nhỏ file, sai tối đa step / 2 */
  step: number;
  /** true: so với khung mà máy đọc sẽ dựng được. false: so với khung gốc, sai số dồn dần. */
  closedLoop: boolean;
}

/** Trả một mảng int8 cho cả dãy khung, chưa nén. */
export function encodeDeltas(frames: Uint8ClampedArray[], { step, closedLoop }: Options) {
  const size = frames[0].length;
  const out = new Int8Array(size * frames.length);
  const previous = new Int16Array(size); // bắt đầu từ khung đen trong suốt
  frames.forEach((frame, f) => {
    for (let i = 0; i < size; i++) {
      const level = Math.max(-128, Math.min(127, Math.round((frame[i] - previous[i]) / step)));
      out[f * size + i] = level;
      previous[i] = closedLoop ? clamp(previous[i] + level * step) : frame[i];
    }
  });
  return out;
}

const clamp = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

/** Dựng lại lần lượt từng khung trên cùng một vùng nhớ. */
export class DeltaPlayer {
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  private levels: Int8Array;
  private step: number;
  private index = 0;
  readonly count: number;

  constructor(levels: Int8Array, frameSize: number, step: number) {
    this.levels = levels;
    this.step = step;
    this.count = levels.length / frameSize;
    this.pixels = new Uint8ClampedArray(frameSize);
  }

  rewind() {
    this.index = 0;
  }

  /** Tiến một khung. Hết dãy thì quay về đầu. */
  next() {
    const { pixels, levels, step } = this;
    if (this.index === this.count) this.index = 0;
    if (this.index === 0) pixels.fill(0);
    const base = this.index++ * pixels.length;
    // phần lớn là 0 (không đổi): bỏ qua cho nhanh
    for (let i = 0; i < pixels.length; i++) {
      const level = levels[base + i];
      if (level !== 0) pixels[i] += level * step;
    }
    return pixels;
  }
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
export const deflate = (bytes: Uint8Array<ArrayBuffer>) => pipe(bytes, new CompressionStream('deflate-raw'));
export const inflate = (bytes: Uint8Array<ArrayBuffer>) => pipe(bytes, new DecompressionStream('deflate-raw'));

/** Sai lệch lớn nhất trên một kênh giữa hai khung. */
export function maxError(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  return worst;
}
```

:::

## Đi qua code

- **Một dòng quyết định tất cả:** `previous[i] = closedLoop ? clamp(previous[i] + level * step) : frame[i]`.
- **`clamp` phải giống hệt phía đọc.** Phía đọc ghi vào `Uint8ClampedArray`, tự kẹp về 0 đến 255. Bộ nén quên kẹp thì hai bên lệch nhau từ khung đó trở đi.
- **Bước nhỏ nhất là 2.** Chênh lệch có thể từ -255 tới 255, mà `int8` chỉ chứa -128 tới 127. Chia đôi thì vừa.
- **Nén cả dãy, không nén từng khung.** `deflate` thấy được những khoảng 0 kéo dài qua nhiều khung.
- **Phát lại trên một vùng nhớ.** 60 khung nhưng chỉ tốn 100 KB cho khung đang hiện, cộng với dãy chênh lệch.

**Khác bản gốc:** bản này bỏ DCT, làm tròn thẳng trên điểm ảnh. Với sticker màu phẳng thì vẫn ổn. Ảnh chụp thì nên dùng video thật.

## Edge case và cạm bẫy

- **Nhảy tới khung 40** phải dựng 40 khung. Sticker chạy vòng từ đầu nên không sao. Cần tua thì chen một khung đầy đủ mỗi 30 khung.
- **Giải nén cả dãy tốn RAM.** Bản này giải nén một lần rồi giữ 6 MB số `int8`. Muốn tiết kiệm thì giải nén dần bằng `DecompressionStream`, như iOS làm với LZFSE.
- **Màu chuyển mượt lộ vệt.** Bước 16 trên nền chuyển màu sẽ thấy rõ từng dải.
- **Hình rung toàn khung** (ảnh chụp có nhiễu) thì phần chênh lệch không còn số 0 nào, và cách này thua cả nén từng khung.

## Dùng trong dự án

Bạn hiếm khi cần tự nén hình động: WebM và AVIF động làm tốt hơn. Nhưng bài học về vòng lặp kín thì gặp ở mọi chỗ gửi chênh lệch đã làm tròn: toạ độ con trỏ trong app cộng tác, giá trị cảm biến, vị trí xe trên bản đồ. Hễ bạn gửi "khác bao nhiêu so với lần trước" và có làm tròn, hãy so với giá trị **bên nhận đang có**.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFrameDelta.test.ts
import { describe, expect, it } from 'vitest';
import { deflate, DeltaPlayer, encodeDeltas, inflate, maxError } from './tgFrameDelta';

// mỗi khung sáng lên 3 mức: nhỏ hơn nửa bước làm tròn
const frames = Array.from({ length: 40 }, (_, f) => new Uint8ClampedArray(64).fill(f * 3));

const worst = (closedLoop: boolean) => {
  const player = new DeltaPlayer(encodeDeltas(frames, { step: 8, closedLoop }), 64, 8);
  return Math.max(...frames.map((frame) => maxError(player.next(), frame)));
};

describe('hiệu giữa hai khung', () => {
  it('so với khung sẽ dựng được: sai không quá nửa bước', () => {
    expect(worst(true)).toBe(4);
  });
  it('so với khung gốc: mỗi lần làm tròn mất 3 mức, và mất luôn', () => {
    expect(worst(false)).toBe(39 * 3);
  });
  it('nén rồi giải nén ra đúng byte cũ', async () => {
    const levels = encodeDeltas(frames, { step: 8, closedLoop: true });
    const packed = await deflate(new Uint8Array(levels.buffer));
    expect(packed.length).toBeLessThan(200);
    expect(new Int8Array((await inflate(packed)).buffer)).toEqual(levels);
  });
});
```

:::

## So với thư viện và chuẩn web

- **WebCodecs** cho bạn bộ mã hoá video thật của máy, có cả kênh alpha ở một số định dạng. Hợp khi khung hình lớn.
- **APNG và WebP động** cũng lưu phần khác nhau, nhưng theo hình chữ nhật: chỉ ghi ô bao quanh vùng đổi.
- **[Bài 29](/blogs/telegram-wasm-heap-recycle)** nói về phía dựng vector của cùng sticker này trên web.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#70 Cache sticker động bằng phần chênh lệch** (bài này)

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
