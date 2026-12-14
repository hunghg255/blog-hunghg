---
title: 'Học từ Facebook #111: Hot Like, giữ nút để like to dần và một cuộc đua lúc thả tay'
description: 'Nút like của Messenger: giữ càng lâu like càng to, rung mạnh dần, quá 3 giây thì nổ. Một tin nhắn xem trước được chèn lạc quan vào khung chat, kích cỡ tính từ thời điểm bấm, ba âm thanh tổng hợp. Đọc kỹ thì thấy một cuộc đua giữa hẹn giờ nổ và lúc thả tay: tab bận thì giữ 3,2 giây lại gửi like nhỏ.'
date: '2026-12-13T10:10'
series: facebook
seriesOrder: 111
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-hot-like.png
tags: ['facebook', 'sticker', 'interaction', 'animation', 'messenger']
---

Ai dùng Messenger cũng biết trò này: bấm vào nút 👍 cạnh ô nhập là gửi một like nhỏ, nhưng **giữ** nút thì một ngón cái hiện lên trong khung chat, phình to dần và rung ngày càng mạnh. Thả tay trước 1 giây là like nhỏ, trước 2 giây là vừa, trước 3 giây là to. Giữ quá 3 giây thì nó nổ "bụp" và không gửi gì. Facebook gọi nó là **Hot Like**.

Đây là một tương tác nhỏ nhưng có đủ thứ đáng học: một bộ điều khiển nhấn giữ với ba lối ra (thả, nổ, rời nút), tin nhắn xem trước chèn lạc quan vào danh sách tin, animation tính từ một mốc thời gian duy nhất, âm thanh theo kích cỡ. Và đọc kỹ thì có một lỗi đua (race) nhỏ: nếu trình duyệt bận đúng lúc giây thứ 3, người dùng giữ quá lâu vẫn gửi được một like **nhỏ**.

> [!TIP]
> **Tóm tắt**
> - Ba ngưỡng: dưới 1.000 ms là nhỏ, dưới 2.000 ms là vừa, dưới 3.000 ms là to. `mousedown` ghi `since = Date.now()` và hẹn giờ 3.000 ms để nổ. `mouseleave` cũng nổ. `mouseup` gửi sticker theo `Date.now() − since`.
> - Ngay khi bấm, một **tin nhắn xem trước** (`is_like_preview`) được chèn vào khung chat như tin của chính mình. Nó phình từ 0 tới 80 px trong 3 giây và rung ±2°, ±4°, ±10° theo từng giây. Thả tay thì có cú "bật" 1,2× → 0,9× → 1× rồi mới gửi.
> - Cuộc đua: hẹn giờ nổ là `setTimeout`, có thể chạy **muộn** khi main thread bận. Thả tay ở 3.200 ms trước khi hẹn giờ kịp chạy thì kích cỡ tính ra là "quá 3 giây", mà hàm chọn sticker trả về giá trị mặc định là **nhỏ**. Kết quả: giữ lâu nhất lại được like nhỏ nhất.
> - Bản viết lại: bộ điều khiển thuần, không phụ thuộc DOM, kết quả `'pop'` được trả về tường minh khi quá ngưỡng, dùng Pointer Events (chuột, cảm ứng, bút) với `pointercancel`, và góc rung tính trực tiếp từ thời gian thay vì xếp sẵn một hàng đợi animation.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/hot-like" title="Demo hot-like" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/hot-like" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/hotLike.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/hotLike.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Ba module chia việc: nút (`MessengerHotLikeButton.react`), tin xem trước (`MessengerHotLikePreview.react`) và tiện ích (`MessengerHotLikeUtils`, `HotLikeSound`). Chúng nói chuyện với nhau qua một event emitter có bốn sự kiện: `START`, `STOP`, `POP`, `FINISH_ANIMATION`.

### Nút: `MessengerHotLikeButton.react` (bundle `117.js`)

Viết lại cho dễ đọc:

```js
onMouseDown() {
  this.since = Date.now();
  emitter.emit(START, { thread, since: this.since });      // chèn tin xem trước
  this.timeout = setTimeout(() => emitter.emit(POP), 3000); // giữ quá 3 giây: nổ
}
onMouseLeave() {
  if (!this.since) return;
  this.since = 0;
  clearTimeout(this.timeout);
  emitter.emit(POP);
}
onMouseUp() {
  if (!this.since) return;
  clearTimeout(this.timeout);
  emitter.emit(STOP); // tin xem trước tự tính kích cỡ, chạy cú "bật", rồi báo FINISH_ANIMATION
}
onKeyDown(e) {
  if (e.keyCode === RETURN) sendSticker(SMALL_ID); // bàn phím: gửi ngay like nhỏ
}
```

Khi nhận `FINISH_ANIMATION`, nút mới gọi `sendSticker` với sticker ID tương ứng. Có một chi tiết thú vị: module tin xem trước được tải lười. Nếu người dùng bấm khi nó chưa tải xong, nút dùng `setIntervalAcrossTransitions` mỗi 100 ms để chờ, và interval này không được dọn khi component bị gỡ.

### Tin xem trước: `MessengerHotLikePreview.react` (bundle `85.js`)

Khi `START`, một tin nhắn giả được chèn vào danh sách tin của cuộc trò chuyện với cờ `is_like_preview` và `like_preview_since`. Nó hiện như một tin của chính mình, ở cuối khung chat, đúng chỗ tin thật sẽ xuất hiện. Đây là kiểu **cập nhật lạc quan** (optimistic UI): người dùng thấy kết quả trước khi có gì được gửi đi.

Animation lúc giữ:

```js
// phình: 0 → 80px, tuyến tính trong 3 giây
animate(size, { to: 80, duration: 3000 });
// rung: xếp sẵn ba giây nghiêng trái phải ngay lúc bắt đầu
queueShake({ angle: 2,  period: 150, duration: 1000 });
queueShake({ angle: 4,  period: 100, duration: 1000 });
queueShake({ angle: 10, period: 75,  duration: 1000 });
```

Khi `STOP`:

```js
const held = Date.now() - since;
const stickerID = getStickerIDForTime(held);
// cú "bật": 1,2× rồi 0,9× rồi về 1×, kèm xoay nhẹ; xong thì emit FINISH_ANIMATION
```

Khi `POP`: thu nhỏ về 0 rồi gỡ tin xem trước.

### `getStickerIDForTime` và âm thanh

```js
function getStickerIDForTime(ms) {
  let id = SMALL_ID;
  if (ms < 1000) id = SMALL_ID;
  else if (ms < 2000) id = MEDIUM_ID;
  else if (ms < 3000) id = LARGE_ID;
  return id;
}
```

`HotLikeSound` có ba bộ âm thanh: tiếng "lớn dần" khi giữ, tiếng "bụp" khi nổ, tiếng "tách" khi thả, mỗi bộ theo kích cỡ.

## Bên trong: một mốc thời gian, nhiều thứ suy ra từ nó

Toàn bộ trạng thái của một lần giữ là **một số**: `since`. Kích cỡ khi thả, độ to của bóng xem trước, biên độ rung, âm thanh, tất cả đều là hàm của `now − since`. Đây là cách làm đúng cho tương tác theo thời gian: không cần đếm tick, không sợ lệch giữa các bộ phận, bộ phận nào cũng tự tính ra cùng một giai đoạn.

Có ba lối ra khỏi trạng thái "đang giữ", và mỗi lối phải đưa `since` về 0 đúng một lần:

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Holding: mousedown, since = now, hẹn giờ 3s
  Holding --> Sent: mouseup trước 3s, gửi theo kích cỡ
  Holding --> Popped: hẹn giờ 3s chạy
  Holding --> Popped: mouseleave
  Sent --> Idle
  Popped --> Idle
```

Lỗi nằm ở chỗ hai lối ra "thả tay" và "hẹn giờ" có thể đến **gần như cùng lúc**, và thứ tự của chúng không phải lúc nào cũng như ta nghĩ.

### Cuộc đua lúc giây thứ 3

`setTimeout(fn, 3000)` không có nghĩa "đúng 3 giây sau". Nó có nghĩa "sớm nhất là 3 giây sau, khi main thread rảnh". Giả sử đúng lúc giây thứ 2,6 tab bận 1,2 giây (một tin nhắn lớn đến, React render một cuộc trò chuyện dài, GC). Người dùng thả tay ở giây 3,2. Trình duyệt xử lý các sự kiện đang chờ theo thứ tự đến: `mouseup` đến trước khi hẹn giờ kịp chạy. Hàm `onMouseUp` thấy `since` khác 0, phát `STOP`, tin xem trước tính `held = 3200`, và:

```js
getStickerIDForTime(3200) // không nhánh nào khớp, trả về giá trị khởi tạo: SMALL_ID
```

Người dùng giữ lâu nhất, đáng lẽ phải thấy nổ, lại gửi đi một like nhỏ. Lỗi này hiếm (cần tab bận đúng lúc), nhưng thật, và demo cho bạn bật một "khoảng bận 1,2 giây ở giây 2,6" để tái hiện.

Còn một khe nhỏ khác (đây là suy luận từ code, tôi chưa đo được trên Messenger thật): khi hẹn giờ phát `POP`, nút không đặt `since` về 0. Nếu người dùng thả tay trong khoảng ~100 ms của animation nổ, `onMouseUp` vẫn thấy `since` khác 0 và phát `STOP`, với kết quả như trên.

## Viết lại

::: spoiler `src/lib/hotLike.ts`: kích cỡ, kết quả tường minh và bộ điều khiển

```ts title=src/lib/hotLike.ts
export const SIZE_TIMES = { small: 1000, medium: 2000, large: 3000 } as const;

/** Như bản gốc: quá 3s vẫn trả "small" (giá trị khởi tạo). */
export function sizeForHold(ms: number): HotLikeSize {
  if (ms < SIZE_TIMES.small) return 'small';
  if (ms < SIZE_TIMES.medium) return 'medium';
  if (ms < SIZE_TIMES.large) return 'large';
  return 'small';
}

/** Bản viết lại: quá ngưỡng thì nói rõ là "pop". */
export function outcomeForHold(ms: number): HotLikeSize | 'pop' {
  return ms >= SIZE_TIMES.large ? 'pop' : sizeForHold(ms);
}

export function createHoldController(cb: HoldCallbacks) {
  const now = cb.now ?? (() => Date.now());
  let since = 0;
  let timer: unknown = null;

  const finish = () => {
    if (timer != null) clearTimer(timer);
    timer = null;
    const ms = now() - since;
    since = 0; // mọi lối ra đều đi qua đây: không lối nào quên đặt lại
    return ms;
  };

  return {
    down() {
      if (since) return;
      since = now();
      timer = setTimer(() => since && cb.onPop?.('timeout', finish()), SIZE_TIMES.large);
      cb.onStart?.(since);
    },
    up() {
      if (!since) return; // hẹn giờ đã nổ: thả tay không làm gì
      const ms = finish();
      const o = outcomeForHold(ms);
      if (o !== 'pop') cb.onRelease?.(o, ms);
      else cb.onPop?.('timeout', ms); // hẹn giờ trễ: vẫn là nổ, không phải like nhỏ
    },
    leave() { if (since) cb.onPop?.('leave', finish()); },
    cancel() { if (since) cb.onPop?.('cancel', finish()); },
    keyboard() { if (!since) cb.onRelease?.('small', 0); },
    dispose() { if (timer != null) clearTimer(timer); timer = null; since = 0; },
  };
}
```

:::

::: spoiler Góc rung tính từ thời gian

```ts title=src/lib/hotLike.ts
export function shakeAmplitude(ms: number): number {
  if (ms < SIZE_TIMES.small) return 2;
  if (ms < SIZE_TIMES.medium) return 4;
  return 10;
}

export function shakeAngle(ms: number): number {
  const period = ms < SIZE_TIMES.small ? 150 : ms < SIZE_TIMES.medium ? 100 : 75;
  const step = Math.floor(ms / period);
  return (step % 2 ? -1 : 1) * shakeAmplitude(ms);
}

export function previewSize(ms: number, max = 80, duration = SIZE_TIMES.large): number {
  return Math.min(max, (Math.max(0, ms) / duration) * max);
}
```

:::

Âm thanh trong demo được tổng hợp bằng WebAudio (`createHotLikeSounds`): một oscillator lên cao dần khi giữ, một tiếng nhiễu ngắn khi nổ, một tiếng "tách" cao độ theo kích cỡ. Không cần file âm thanh.

## Đi qua code

1. **`finish()` là lối ra duy nhất.** Thả tay, nổ do hẹn giờ, rời nút, bị hệ thống huỷ: tất cả gọi `finish()`, hàm này huỷ hẹn giờ và đặt `since = 0`. Sau đó mọi sự kiện khác thấy `since === 0` và không làm gì. Đây là cách đóng khe "hẹn giờ nổ nhưng không đặt lại `since`".
2. **`up()` tự kiểm thời gian.** Dù hẹn giờ chưa chạy, nếu đã giữ ≥ 3.000 ms thì kết quả vẫn là nổ. Không dựa vào việc hẹn giờ chạy đúng lúc.
3. **`lateRelease`** chỉ có để demo so sánh: chọn `'legacy'` để thấy hành vi gốc (giữ 3,2 giây gửi like nhỏ).
4. **Hàm thuần cho animation.** `previewSize`, `shakeAngle` nhận thời gian đã giữ và trả về số. Component chỉ cần một vòng `requestAnimationFrame` đọc `controller.elapsed()` và gán `transform`. Không có hàng đợi animation nào phải huỷ khi người dùng thả tay sớm.
5. **Có thể test bằng đồng hồ giả.** `now`, `setTimer`, `clearTimer` được truyền vào, test điều khiển được thời gian từng mili giây.

Trong demo, nút like nhận Pointer Events (`pointerdown`, `pointerup`, `pointerleave`, `pointercancel`), nên dùng được cả trên điện thoại; không gọi `setPointerCapture` để `pointerleave` vẫn đến khi ngón tay trượt ra khỏi nút. Enter hoặc Space gửi like nhỏ như bản gốc. Tuỳ chọn "Tab bận 1,2 giây ở giây 2,6" chặn main thread bằng một vòng lặp bận, và ô chọn "khi thả tay muộn" chuyển giữa bản sửa và bản gốc.

## Tại sao không làm cách khác?

**Đếm tick thay vì lưu mốc thời gian.** Một `setInterval` 100 ms tăng biến `held` sẽ lệch ngay khi tab bận: 10 tick không còn là 1 giây. Lưu mốc và trừ thời gian luôn đúng.

**Chỉ dựa vào hẹn giờ để nổ.** Đó chính là bản gốc. Hẹn giờ là cách tốt để nổ **khi người dùng không làm gì**, nhưng khi người dùng thả tay, ta có thời gian thật trong tay, nên phải kiểm lại.

**Xếp sẵn hàng đợi animation.** Bản gốc xếp ba giây rung ngay lúc bấm. Thả tay sớm thì phải huỷ phần còn lại; quên huỷ hay huỷ không sạch là bóng xem trước rung tiếp sau khi đã bật. Hàm thuần theo thời gian không có trạng thái để quên.

**`mousedown/mouseup` thay vì Pointer Events.** Trên cảm ứng, trình duyệt có thể huỷ thao tác giữa chừng (người dùng bắt đầu cuộn) mà không có `mouseup`; chỉ có `pointercancel` mới báo được. Không xử lý thì bóng xem trước treo trong khung chat.

**Gửi ngay khi bấm, rồi "nâng cấp" kích cỡ.** Sẽ phải gửi hai tin hoặc sửa tin đã gửi. Giữ ở client cho tới khi thả tay, rồi mới gửi một lần, đơn giản hơn nhiều.

## Edge case và cạm bẫy

- **Rời nút khi đang giữ** thì nổ, như bản gốc. Với Pointer Events và `setPointerCapture`, `pointerleave` không còn đến khi ngón tay trượt ra; muốn giữ hành vi "trượt ra là huỷ" thì tự kiểm tọa độ trong `pointermove`.
- **Menu chuột phải, chạm lâu trên điện thoại:** giữ lâu trên di động mở menu ngữ cảnh hoặc chọn chữ. Thêm `contextmenu` → `preventDefault`, `user-select: none`, `touch-action: none` trên nút.
- **Hai ngón cùng bấm:** `down()` bỏ qua nếu đã đang giữ.
- **Gỡ component giữa chừng:** gọi `dispose()` để huỷ hẹn giờ. Bản gốc có một interval chờ module xem trước không được dọn; trong React, mọi timer tạo trong effect phải được dọn trong cleanup.
- **Tab ẩn khi đang giữ:** người dùng đổi tab bằng phím tắt khi vẫn giữ chuột. Nên coi `visibilitychange` sang ẩn là `cancel`.
- **`Date.now()` có thể nhảy** khi đồng hồ hệ thống được chỉnh. `performance.now()` đơn điệu, an toàn hơn để đo khoảng thời gian.
- **Âm thanh:** `AudioContext` chỉ được tạo hoặc resume sau một thao tác của người dùng; tạo nó trong `pointerdown` là đúng chỗ.
- **Bàn phím:** bản gốc chỉ cho gửi like nhỏ bằng Enter. Có thể làm tương tự giữ phím Space (keydown lặp lại nên cần bỏ qua `e.repeat`), để người dùng bàn phím cũng có like to.

## Dùng trong dự án

```tsx
import { createHoldController } from './hotLike';

function HoldButton({ onSend }: { onSend: (size: 'small' | 'medium' | 'large') => void }) {
  const [ctl] = useState(() =>
    createHoldController({
      now: () => performance.now(),
      onRelease: (size) => onSend(size),
      onPop: (reason) => console.debug('pop', reason),
    }),
  );
  useEffect(() => () => ctl.dispose(), [ctl]);
  return (
    <button
      style={{ touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => e.button === 0 && ctl.down()}
      onPointerUp={() => ctl.up()}
      onPointerLeave={() => ctl.leave()}
      onPointerCancel={() => ctl.cancel()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && ctl.keyboard()}
    >
      👍
    </button>
  );
}
```

Mẫu "một mốc thời gian, một hàm điều khiển có các lối ra rõ ràng" dùng được cho mọi tương tác nhấn giữ: giữ để ghi âm, giữ để xoá, giữ để xác nhận thao tác nguy hiểm.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { createHoldController } from './hotLike';

function setup(lateRelease?: () => 'pop' | 'legacy') {
  let t = 0;
  const timers: Array<{ at: number; fn: () => void }> = [];
  const onRelease = vi.fn();
  const onPop = vi.fn();
  const ctl = createHoldController({
    now: () => t,
    setTimer: (fn, ms) => timers.push({ at: t + ms, fn }),
    clearTimer: () => timers.splice(0),
    onRelease,
    onPop,
    lateRelease,
  });
  const advance = (ms: number, runTimers = true) => {
    t += ms;
    if (runTimers) timers.filter((x) => x.at <= t).forEach((x) => x.fn());
  };
  return { ctl, advance, onRelease, onPop };
}

describe('Hot Like', () => {
  it('thả ở 1,5s gửi like vừa', () => {
    const s = setup();
    s.ctl.down(); s.advance(1500); s.ctl.up();
    expect(s.onRelease).toHaveBeenCalledWith('medium', 1500);
  });

  it('hẹn giờ nổ rồi thì thả tay không gửi gì', () => {
    const s = setup();
    s.ctl.down(); s.advance(3000); s.ctl.up();
    expect(s.onPop).toHaveBeenCalledWith('timeout', 3000);
    expect(s.onRelease).not.toHaveBeenCalled();
  });

  it('hẹn giờ trễ (tab bận): bản sửa vẫn nổ, bản gốc gửi like nhỏ', () => {
    const fixed = setup();
    fixed.ctl.down(); fixed.advance(3200, false); fixed.ctl.up();
    expect(fixed.onPop).toHaveBeenCalledWith('timeout', 3200);

    const legacy = setup(() => 'legacy');
    legacy.ctl.down(); legacy.advance(3200, false); legacy.ctl.up();
    expect(legacy.onRelease).toHaveBeenCalledWith('small', 3200);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Pointer Events** (`pointerdown/up/cancel`, `setPointerCapture`): một API cho chuột, cảm ứng và bút; `pointercancel` là thứ `mouse*` không có.
- **`use-long-press`, `react-aria` `useLongPress`**: hook nhấn giữ có ngưỡng và huỷ khi di chuyển; `react-aria` còn lo bàn phím và trình đọc màn hình. Chúng cho một ngưỡng; nhiều nấc như Hot Like thì vẫn phải tự tính từ mốc thời gian.
- **Web Animations API**: cú "bật" 1,2× → 0,9× → 1× là một `el.animate()` ba keyframe, có Promise `finished` để biết lúc gửi, thay cho sự kiện `FINISH_ANIMATION` tự chế.
- **`navigator.vibrate`**: trên Android có thể rung máy nhẹ theo từng nấc để người dùng cảm được kích cỡ; iOS Safari không hỗ trợ.
- **Optimistic UI** (React 19 `useOptimistic`): tin xem trước là một trạng thái lạc quan; `useOptimistic` lo việc gỡ nó khi tin thật đến hoặc khi thao tác bị huỷ.

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- **#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay** (bài này)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




