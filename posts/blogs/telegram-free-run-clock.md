---
title: 'Học từ Telegram #28: Animation trong worker mà không nhắn tin từng khung'
description: 'Telegram Web K cho worker tự giữ nhịp, còn luồng chính tính ra khung hiện tại từ một mốc thời gian chung. Vì sao chia lấy dư lại làm khung trôi dần.'
date: '2027-01-01T08:06'
series: telegram
seriesOrder: 28
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-free-run.png
tags: ['telegram', 'web-worker', 'animation', 'performance', 'time']
---

Một worker đang chạy animation. Luồng chính thỉnh thoảng cần biết nó đang ở khung nào: để dừng đúng chỗ, để đồng bộ âm thanh, để hai sticker giống nhau chạy cùng nhịp. Cách hiển nhiên là worker báo về sau mỗi khung. Với 100 sticker 60fps, đó là 6.000 tin nhắn mỗi giây, mỗi tin một task trên luồng chính, chỉ để cập nhật những con số mà hầu như không ai đọc.

Telegram Web K làm khác: worker **tự giữ nhịp và không báo gì**. Ai cần biết khung hiện tại thì **tính ra**, từ một mốc thời gian chung. Tên trong code là "free run".

> [!TIP]
> **Tóm tắt**
> - Lúc bắt đầu, cả hai bên cùng ghi một mốc: khung nào, lúc mấy giờ. Sau đó không ai gửi gì cho ai.
> - Luồng chính tính khung từ mốc: số nhịp đã qua = thời gian trôi chia khoảng cách nhịp.
> - Phép tính phải **lặp lại đúng luật sang vòng của worker**. Dùng chia lấy dư là lệch dần khi bước nhảy không chia hết độ dài.
> - Con số tính ra chỉ là ước lượng. Khi thật sự cần đúng (tạm dừng) thì hỏi worker, và câu trả lời của nó thắng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-free-run" title="Demo tg-free-run" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-free-run" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFreeRunClock.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFreeRunClock.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Vòng tròn do worker vẽ. Nhìn ô "tin nhắn đã nhận": đứng ở 0 trong khi luồng chính vẫn biết khung hiện tại. Bấm **Hỏi worker để kiểm tra** vài lần, hai con số khớp nhau (thỉnh thoảng lệch một nhịp vì `setTimeout` gọi muộn vài mili giây). Ô "chia lấy dư" là cách tính ngây thơ, sai ngay sau vòng đầu. Bấm **Làm worker khựng 300ms** rồi hỏi lại: lần này lệch thật, và mốc được đặt lại.

## Telegram làm thế nào?

### Khi nào được chạy tự do

[`lottiePlayer.ts, canFreeRun`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/lottiePlayer.ts#L551-L557) liệt kê điều kiện: canvas đã giao cho worker, khung đầu đã vẽ, lặp vô hạn hoặc chạy một lần (không phải "lặp 3 lần"), và **không ai bên ngoài đang nghe sự kiện từng khung**.

Điều kiện cuối rất khéo. `addEventListener('enterFrame', …)` được viết đè: có người đăng ký nghe thì player tự rời chế độ tự do và quay về kiểu báo từng khung. Người dùng API không cần biết có hai chế độ.

### Tính khung từ mốc

Trong [`estimateFreeRunFrame`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/lottiePlayer.ts#L588-L608) có một comment nói thẳng cái bẫy:

```ts
// mirror the worker's lap arithmetic exactly (advance by skipDelta, snap to the opposite bound when exceeding):
// a plain modulo drifts when skipDelta doesn't divide the range
```

Ví dụ đoạn 0 tới 10, mỗi nhịp nhảy 3: worker đi 0, 3, 6, 9, rồi 12 vượt quá nên về 0. Một vòng là 4 nhịp. Chia lấy dư cho 11 thì nhịp thứ tư ra 1, nhịp thứ tám ra 2, và cứ thế lệch thêm.

### Đồng hồ phía worker

[`tlottie.worker.ts, armFreeRun`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/tlottie.worker.ts#L389-L398) hẹn giờ theo mốc dồn, không theo "bây giờ cộng interval":

```ts
freeRun.frThen = Math.max(now, freeRun.frThen + freeRun.frInterval);
freeRun.timeout = setTimeout(this.freeRunTick, freeRun.frThen - now);
```

`setTimeout` luôn gọi muộn vài mili giây. Cộng dồn mốc thì sai số lần trước được lần sau bù lại. Nhưng `Math.max(now, …)` có nghĩa: nếu worker trễ quá một nhịp thì nó **bỏ** phần trễ chứ không chạy bù. Đúng lúc đó ước lượng của luồng chính đi trước thực tế. Vì vậy khi tạm dừng, [`downgradeFreeRun`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/lottiePlayer.ts#L632-L657) dùng con số ước lượng ngay cho giao diện, rồi hỏi worker và sửa lại nếu trong lúc đó chưa ai đổi khung.

## Cơ chế bên dưới: dùng chung công thức thay vì dùng chung trạng thái

Đây là một ý rất cũ trong lập trình game mạng: hai máy không gửi vị trí cho nhau liên tục, mà gửi **điều kiện ban đầu** rồi cùng chạy một công thức.

```mermaid
sequenceDiagram
  participant M as Luồng chính
  participant W as Worker
  M->>W: play(khung 0, mốc T, bước 3)
  Note over W: tự hẹn giờ, tự vẽ
  Note over M: cần khung? tính từ T
  M->>W: pause
  W->>M: khung thật là 42
  Note over M: 42 thắng con số tự tính
```

Hai bên phải thoả hai điều: cùng một đồng hồ, và cùng một luật. `Date.now()` hợp hơn `performance.now()` ở đây, vì gốc thời gian của `performance.now()` trong worker là lúc worker được tạo, khác với của trang. (`performance.timeOrigin + performance.now()` cũng dùng được.)

## Viết lại

Luật một nhịp, worker dùng trực tiếp hàm này:

```ts title=src/lib/tgFreeRunClock.ts
/** Một nhịp của đồng hồ. Worker dùng đúng hàm này: luật sang vòng phải giống hệt ở hai bên. */
export function nextFrame(frame: number, { minFrame, maxFrame, step, direction, loop }: Playback) {
  const next = frame + step * direction;
  if (next > maxFrame) return loop ? minFrame : maxFrame;
  if (next < minFrame) return loop ? maxFrame : minFrame;
  return next;
}
```

Và công thức nhảy thẳng tới khung ở thời điểm bất kỳ:

```ts title=src/lib/tgFreeRunClock.ts
/**
 * Khung ở thời điểm `now`, tính thẳng từ mốc chứ không lặp từng nhịp.
 * Không dùng `(frame + ticks) % length`: khi `step` không chia hết độ dài, mỗi vòng thật ngắn hơn
 * số khung, và phép chia lấy dư sẽ lệch dần.
 */
export function estimateFrame(epoch: Epoch, now: number, playback: Playback) {
  const { minFrame, maxFrame, step, direction, loop, intervalMs } = playback;
  const ticks = Math.max(0, Math.floor((now - epoch.time) / intervalMs));
  const forwards = direction === 1;
  const room = forwards ? maxFrame - epoch.frame : epoch.frame - minFrame;
  const ticksToWrap = Math.floor(room / step) + 1;
  if (ticks < ticksToWrap) return epoch.frame + ticks * step * direction;
  if (!loop) return forwards ? maxFrame : minFrame;

  const ticksPerLap = Math.floor((maxFrame - minFrame) / step) + 1;
  const offset = ((ticks - ticksToWrap) % ticksPerLap) * step;
  return forwards ? minFrame + offset : maxFrame - offset;
}
```

::: spoiler Xem toàn bộ src/lib/tgFreeRunClock.ts

```ts title=src/lib/tgFreeRunClock.ts
/**
 * Worker tự giữ nhịp, luồng chính tự suy ra đang ở khung nào. Theo ý tưởng "free run" trong player Lottie của
 * Telegram Web K (lib/lottie/lottiePlayer.ts, tlottie.worker.ts). Viết lại từ đầu, không dùng code gốc.
 */
export interface Playback {
  minFrame: number;
  maxFrame: number;
  /** mỗi nhịp nhảy mấy khung (bỏ bớt khung để hạ fps) */
  step: number;
  direction: 1 | -1;
  loop: boolean;
  intervalMs: number;
}

export interface Epoch {
  frame: number;
  time: number;
}

/** Một nhịp của đồng hồ. Worker dùng đúng hàm này: luật sang vòng phải giống hệt ở hai bên. */
export function nextFrame(frame: number, { minFrame, maxFrame, step, direction, loop }: Playback) {
  const next = frame + step * direction;
  if (next > maxFrame) return loop ? minFrame : maxFrame;
  if (next < minFrame) return loop ? maxFrame : minFrame;
  return next;
}

/**
 * Khung ở thời điểm `now`, tính thẳng từ mốc chứ không lặp từng nhịp.
 * Không dùng `(frame + ticks) % length`: khi `step` không chia hết độ dài, mỗi vòng thật ngắn hơn
 * số khung, và phép chia lấy dư sẽ lệch dần.
 */
export function estimateFrame(epoch: Epoch, now: number, playback: Playback) {
  const { minFrame, maxFrame, step, direction, loop, intervalMs } = playback;
  const ticks = Math.max(0, Math.floor((now - epoch.time) / intervalMs));
  const forwards = direction === 1;
  const room = forwards ? maxFrame - epoch.frame : epoch.frame - minFrame;
  const ticksToWrap = Math.floor(room / step) + 1;
  if (ticks < ticksToWrap) return epoch.frame + ticks * step * direction;
  if (!loop) return forwards ? maxFrame : minFrame;

  const ticksPerLap = Math.floor((maxFrame - minFrame) / step) + 1;
  const offset = ((ticks - ticksToWrap) % ticksPerLap) * step;
  return forwards ? minFrame + offset : maxFrame - offset;
}

/** Cách tính ngây thơ, để so sánh trong demo và test. */
export function estimateFrameNaive(epoch: Epoch, now: number, { minFrame, maxFrame, step, intervalMs }: Playback) {
  const ticks = Math.floor((now - epoch.time) / intervalMs);
  return minFrame + ((epoch.frame - minFrame + ticks * step) % (maxFrame - minFrame + 1));
}
```

:::

## Đi qua code

- **`ticksToWrap`** xử lý riêng vòng đầu, vì animation có thể bắt đầu từ giữa đoạn.
- **Mốc là lúc bấm chạy, không phải lúc worker nhận được lệnh.** Bản demo đầu tiên của bài này lấy `Date.now()` ở phía worker làm mốc. Worker khởi động mất hơn 100ms, nên hai bên lệch nhau ba nhịp mãi mãi, dù công thức đúng. Hãy gửi kèm mốc trong tin nhắn `play`, và để worker tự nhảy tới khung đúng lúc đó.
- **`ticksPerLap`** là số nhịp thật của một vòng, tính theo bước nhảy, không phải theo số khung.
- **Một hàm `nextFrame` dùng ở cả hai phía** là cách chắc nhất để hai bên không lệch luật. Test bên dưới chạy song song hai cách tính trong 200 nhịp, với mọi bước nhảy từ 1 tới 4, hai chiều, có lặp và không lặp.

**Khác bản gốc:** hai bên import chung một hàm, thay vì viết cùng một luật hai lần ở hai file.

## Edge case và cạm bẫy

- **Đồng hồ hệ thống bị chỉnh** trong lúc chạy thì `Date.now()` nhảy. Với sticker không sao; với trò chơi có điểm thì dùng `performance.timeOrigin + performance.now()`.
- **Tab ẩn:** timer trong trang bị làm chậm, timer trong worker thường không. Hai bên vẫn khớp vì luồng chính chỉ tính khi cần.
- **Đổi tốc độ giữa chừng** thì phải chốt khung hiện tại và lập mốc mới, rồi báo worker. Sửa `intervalMs` mà giữ mốc cũ thì khung nhảy.

## Dùng trong dự án

Ván 1v1 có đồng hồ đếm ngược, thanh năng lượng hồi dần hay chướng ngại vật di chuyển đều hợp với mẫu này. Server gửi một lần "bắt đầu lúc T, tốc độ V", hai máy tự tính, và chỉ gửi lại khi có thay đổi. Thêm một việc: ước lượng độ lệch đồng hồ giữa máy người chơi và server, vì `Date.now()` của hai máy không giống nhau.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFreeRunClock.test.ts
import { describe, expect, it } from 'vitest';
import { estimateFrame, estimateFrameNaive, nextFrame, type Playback } from './tgFreeRunClock';

const base: Playback = { minFrame: 0, maxFrame: 10, step: 1, direction: 1, loop: true, intervalMs: 33 };

describe('free run clock', () => {
  it('khớp từng nhịp với đồng hồ của worker, mọi bước nhảy và cả hai chiều', () => {
    for (const step of [1, 2, 3, 4]) {
      for (const direction of [1, -1] as const) {
        for (const loop of [true, false]) {
          const playback = { ...base, step, direction, loop };
          let real = 5;
          for (let tick = 0; tick <= 200; tick++) {
            expect(estimateFrame({ frame: 5, time: 0 }, tick * 33 + 1, playback)).toBe(real);
            real = nextFrame(real, playback);
          }
        }
      }
    }
  });

  it('chia lấy dư thì lệch khi bước nhảy không chia hết', () => {
    const playback = { ...base, step: 3 };
    const epoch = { frame: 0, time: 0 };
    // vòng thật: 0, 3, 6, 9, 0, 3...
    expect(estimateFrame(epoch, 4 * 33 + 1, playback)).toBe(0);
    expect(estimateFrameNaive(epoch, 4 * 33 + 1, playback)).toBe(1);
  });

  it('không lặp thì dừng ở khung cuối', () => {
    expect(estimateFrame({ frame: 0, time: 0 }, 1e9, { ...base, loop: false })).toBe(10);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Web Animations API** làm đúng việc này cho CSS: animation chạy trên compositor, còn `animation.currentTime` là con số được tính khi bạn hỏi.
- **Kiểu "đồng bộ từng khung"** (lockstep) trong game đối kháng chặt hơn: hai máy chỉ sang khung mới khi đã có thao tác của cả hai. Chính xác tuyệt đối, đổi lại là nhạy với độ trễ.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#28 Đồng hồ chung thay cho tin nhắn từng khung** (bài này)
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
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
