---
title: 'Học từ Facebook #191: Thanh tua video kéo được, reducer giữ object cũ và vị trí kéo chờ seek xong'
description: 'Thanh tua của trình phát video facebook.com kéo bằng chuột, có tooltip giờ khi rê, phím mũi tên tua 5 giây và không giật về chỗ cũ sau khi thả. VideoPlayerPointerDrag giữ trạng thái kéo trong một reducer trả lại đúng object cũ khi không có gì đổi, ghi "hiệu ứng cuối" để effect phát callback, và cache hình chữ nhật của thanh bằng ResizeObserver. VideoPlayerScrubber giữ tỉ lệ vừa kéo cho tới khi currentTime đổi. Bài này đọc hai module đó và viết lại bằng Pointer Events.'
date: '2026-12-14T08:30'
series: facebook
seriesOrder: 191
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-video-scrubber-drag.png
tags: ['facebook', 'video', 'react', 'pointer-events', 'a11y']
---

Thanh tua video là một thanh trượt có ba nguồn dữ liệu đánh nhau. Video báo `currentTime` vài lần mỗi giây. Người dùng kéo chuột, `mousemove` bắn hàng chục lần mỗi giây. Lệnh seek gửi đi thì mất một lúc video mới thật sự nhảy tới. Nếu thanh chỉ vẽ theo `currentTime`, ngay sau khi thả chuột nó giật về chỗ cũ rồi mới nhảy tới chỗ mới. Nếu mỗi `mousemove` là một lần render React, thanh tua trở thành thứ tốn CPU nhất trên trang.

`VideoPlayerPointerDrag` và `VideoPlayerScrubber.react` nằm trong bundle trình phát video của facebook.com (`15.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)). Series đã có nhiều bài về video, như [#57](/blogs/facebook-video-command-queue) về hàng đợi lệnh và [#113](/blogs/facebook-video-autoplay-rules) về quy tắc tự phát. Bài này nói về thanh tua.

> [!TIP]
> **Tóm tắt**
> - Trạng thái kéo là một reducer thuần. Nếu trạng thái mới giống hệt (cùng toạ độ, cùng hiệu ứng), reducer trả lại **đúng object cũ**, React bỏ qua lần render.
> - Mỗi lần đổi ghi một `lastEffect` (`start`, `move`, `end`, `cancel`). Một `useEffect` đọc nó và gọi callback tương ứng, callback được giữ trong ref để không phải đăng ký lại.
> - Listener `mousemove`, `mouseup`, `blur`, `mouseleave` chỉ gắn lên `window` khi bấm chuột xuống, gỡ khi thả. Rời cửa sổ hoặc mất focus thì huỷ kéo.
> - Hình chữ nhật của thanh được cache, cập nhật khi `ResizeObserver` báo, và đo lại lúc bắt đầu kéo và lúc rê chuột. Tỉ lệ được kẹp vào `[0, 1]`.
> - Thả chuột xong, thanh tiếp tục hiện tỉ lệ vừa kéo cho tới khi `currentTime` đổi, nên không giật về chỗ cũ trong lúc chờ seek.
> - Phím ← → tua 5 giây (10 giây khi phát trực tiếp), Home và End về đầu và cuối. Đích được kẹp trong `[0, duration − 0.01]`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/scrubber-drag" title="Demo scrubber-drag" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/scrubber-drag" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/scrubber.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/scrubber.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Video trong demo là giả: thời gian chạy theo đồng hồ, và mỗi lệnh seek mất 600 ms mới có hiệu lực. Kéo thanh rồi thả. Bật "giữ vị trí kéo khi chờ seek" thì thanh đứng yên ở chỗ thả; tắt đi thì thanh giật về chỗ cũ suốt 600 ms. Rê chuột để thấy tooltip giờ. Bấm vào thanh rồi dùng phím mũi tên. Ô "Số lần render" tăng chậm hơn nhiều so với số lần `pointermove`, và ô "Lần đo thanh" chỉ tăng khi bắt đầu kéo hoặc rê vào.

## Facebook làm thế nào?

### Reducer trả lại object cũ

```js
// (rút gọn)
function reduce(state, action) {
  var next = state;
  switch (action.type) {
    case 'start':
      next = { ...state, clientX: action.clientX, clientY: action.clientY, dragState: 'dragging',
               lastEffect: state.dragState === 'idle' ? 'start' : state.lastEffect };
      break;
    case 'move':
      if (state.dragState !== 'dragging') break;
      next = { clientX: action.clientX, clientY: action.clientY, dragState: 'dragging', lastEffect: 'move' };
      break;
    case 'end':    /* tương tự, dragState: 'idle', lastEffect: 'end' */
    case 'cancel': /* giữ toạ độ cũ, lastEffect: 'cancel' */
  }
  return next.dragState !== state.dragState || next.lastEffect !== state.lastEffect ||
         next.clientX !== state.clientX || next.clientY !== state.clientY
    ? next
    : state;
}
```

Dòng cuối là điểm chính. `setState` với đúng object hiện tại thì React không render lại. `mousemove` khi không kéo, hay hai sự kiện liền nhau cùng toạ độ, đều thành không làm gì.

Trạng thái thật nằm trong closure của một object tạo một lần (`useStable`), không nằm trong React: mỗi sự kiện chạy reducer trên biến đó rồi gọi `setState(state)` để React biết.

### Gắn listener lên window khi bấm xuống

```js
// (rút gọn)
onMouseDown: function (e) {
  isMSIE() || e.preventDefault();
  dispatch({ type: 'start', clientX: e.clientX, clientY: e.clientY });
  if (!detach) {
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onCancel);
    window.addEventListener('mouseleave', onCancel);
    detach = function () { /* gỡ cả bốn, detach = null */ };
  }
},
```

Gắn lên `window` để kéo ra ngoài thanh (thậm chí ra ngoài video) vẫn nhận được. `preventDefault` chặn bôi đen chữ khi kéo; bỏ qua trên IE (tên `MSIE` trong user agent), tôi đoán vì một lỗi cũ của IE. `blur` xảy ra khi người dùng Alt+Tab giữa chừng: không có `mouseup` nào sẽ tới, nên phải huỷ.

### Hiệu ứng cuối và callback trong ref

```js
// (rút gọn)
function useDragCallbacks(state, { onDragStart, onDragMove, onDragEnd, onDragCancel }) {
  var startRef = useRef(onDragStart) /* ... ba ref nữa */;
  useEffect(function () { startRef.current = onDragStart; /* ... */ }, [onDragStart, onDragMove, onDragEnd, onDragCancel]);
  useEffect(function () {
    switch (state.lastEffect) {
      case 'start': startRef.current(state); return;
      case 'move':  moveRef.current(state); return;
      case 'end':   endRef.current(state); return;
      case 'cancel': cancelRef.current(state); return;
    }
  }, [state]);
}
```

Effect chạy khi object trạng thái đổi, và nhờ reducer, object chỉ đổi khi thật sự có gì mới. Callback đọc từ ref nên component cha truyền hàm mới mỗi lần render cũng không làm effect chạy lại.

### Cache hình chữ nhật

```js
// (rút gọn)
function usePointerDragResizeObserver() {
  var rectRef = useRef(null), elRef = useRef(null);
  var refCallback = useResizeObserver(function (_, el) { rectRef.current = el.getBoundingClientRect(); elRef.current = el; });
  var invalidate = useStable(() => () => { rectRef.current = elRef.current ? elRef.current.getBoundingClientRect() : null; });
  return { invalidateRootRect: invalidate, rootRectRef: rectRef, rootSizeRefCallback: refCallback };
}

function computePointerOffsetRatio(e, rect) {
  if (rect == null) return null;
  var x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
  return { ratioX: rect.width > 0 ? x / rect.width : 0, /* ratioY tương tự */ };
}
```

`getBoundingClientRect` ép trình duyệt tính layout. Gọi nó trong mỗi `mousemove` là một lần layout mỗi sự kiện nếu có gì đó vừa đổi DOM. `ResizeObserver` cập nhật khi kích thước đổi, nhưng không biết khi trang cuộn (vị trí `left` đổi khi cuộn ngang, `top` khi cuộn dọc). Vì vậy `onDragStart` và rê chuột gọi `invalidateRootRect()` để đo lại một lần.

### Giữ vị trí kéo

```js
// (rút gọn) trong VideoPlayerScrubber
var currentTime = gk ? useCurrentTimeThrottled(200) : useCurrentTime();
var prevTime = usePrevious(currentTime);
var [scrubRatio, setScrubRatio] = useState(0);
var [pendingSeek, setPendingSeek] = useState(false);

useEffect(function () { currentTime !== prevTime && setPendingSeek(false); }, [currentTime, prevTime]);

usePointerDrag({
  onDragStart: (s) => { invalidateRootRect(); setScrubRatio(ratio(s)); controller.scrubBegin(); },
  onDragMove:  (s) => setScrubRatio(ratio(s)),
  onDragEnd:   (s) => { setScrubRatio(ratio(s)); setPendingSeek(true); controller.scrubEnd(ratio(s) * duration); },
  onDragCancel: () => controller.scrubEnd(null),
});
// thanh hiện scrubRatio khi đang kéo hoặc pendingSeek, ngược lại hiện currentTime / duration
```

`currentTime` được điều tiết còn 200 ms một lần (sau một cờ gatekeeper), vì thanh tua không cần cập nhật 60 lần mỗi giây. Tôi đoán `scrubBegin` tạm dừng phát trong lúc kéo; tên gọi gợi ý vậy nhưng tôi không đọc phần controller.

### Phím

```js
// (rút gọn) cấu hình phím, kèm mô tả cho bảng phím tắt
[
  { command: { key: RIGHT }, description: isLive ? 'Tua nhanh 10 giây' : 'Tua nhanh 5 giây',
    handler: () => { if (isLive) liveRewindForward(); else { var t = controller.getPlayheadPosition() + 5; t >= duration ? controller.seek(duration - 0.01) : controller.seek(t); } } },
  { command: { key: LEFT }, /* đối xứng, kẹp ở 0 */ },
  { command: { key: HOME }, description: 'Phát từ đầu', handler: () => (isLive ? liveRewindStart() : controller.seek(0)) },
  { command: { key: END }, description: 'Tua đến cuối', handler: () => (isLive ? liveRewindLive() : controller.seek(duration - 0.01)) },
]
```

Mỗi phím đi kèm một câu mô tả, vì cấu hình này được đưa cho `CometComponentWithKeyCommands`, thành phần quản lý phím tắt chung (tôi đoán mô tả dùng cho bảng liệt kê phím tắt). Với phát trực tiếp, phím mũi tên gọi các hàm tua lại của luồng trực tiếp, mô tả ghi 10 giây.

Seek đúng `duration` làm nhiều trình duyệt bắn sự kiện `ended`, có thể làm trình phát chuyển sang màn "xem tiếp" thay vì đứng ở khung cuối. Trừ đi 0,01 giây tránh chuyện đó.

## Bên trong: vì sao "chờ currentTime đổi" là đủ

Sau khi thả chuột có ba khoảng thời gian:

1. lệnh seek đã gửi, video chưa nhảy: `currentTime` vẫn là giá trị cũ (và nếu đang tạm dừng thì đứng yên);
2. video nhảy tới vị trí mới: `currentTime` đổi thành gần đích;
3. video phát tiếp từ đó.

Thanh cần hiện đích ở khoảng 1 và `currentTime` từ khoảng 2. Ranh giới là lần đầu `currentTime` đổi. Không cần biết seek xong chưa (sự kiện `seeked`) hay so sánh với đích, vì `currentTime` không đổi trong khoảng 1 nếu video đứng yên. Đó là lý do quan trọng của việc tạm dừng trong lúc tua: nếu video vẫn phát trong khi chờ, `currentTime` tăng ở khoảng 1 và thanh sẽ giật về chỗ cũ ở lần cập nhật đầu tiên. Demo tạm dừng thời gian giả khi bắt đầu kéo cho tới khi seek có hiệu lực, để mô phỏng đúng điều kiện này.

Về số lần render: một lần kéo 1 giây bắn khoảng 60 tới 120 `pointermove`. Bản viết lại làm tròn tỉ lệ về 0,001 trước khi dispatch, nên các sự kiện dịch dưới 1/1000 chiều rộng thanh không đổi trạng thái và không render. Bản gốc so toạ độ pixel nguyên, cùng ý.

## Viết lại

::: spoiler `src/lib/scrubber.ts`: reducer kéo, tỉ lệ theo hình chữ nhật cache, phím tua, giữ vị trí khi chờ seek

```ts
/**
 * Viết lại ý tưởng của `VideoPlayerPointerDrag` + `VideoPlayerScrubber.react` (facebook.com):
 * thanh tua video kéo được bằng chuột, chạm và bàn phím.
 * - Trạng thái kéo là một reducer trả lại ĐÚNG object cũ khi không có gì đổi, nên
 *   mousemove dày đặc không gây render thừa;
 * - mỗi lần đổi ghi một "hiệu ứng cuối" (start / move / end / cancel), component
 *   phát callback từ đó thay vì gọi thẳng trong handler;
 * - toạ độ chuột đổi thành tỉ lệ [0, 1] theo hình chữ nhật của thanh, hình chữ nhật được
 *   cache và chỉ đo lại khi bắt đầu kéo, khi rê chuột vào, hoặc khi kích thước đổi;
 * - thả chuột xong, thanh vẫn hiện vị trí vừa kéo cho tới khi video báo currentTime mới
 *   (không thì thanh giật về chỗ cũ trong lúc video đang seek);
 * - phím: ← → lùi/tới 5 giây (10 giây với phát trực tiếp), Home/End, kẹp trong [0, duration − 0.01].
 * Khác bản gốc: dùng Pointer Events + setPointerCapture thay cho gắn mousemove/mouseup lên window.
 */

export type DragEffect = 'none' | 'start' | 'move' | 'end' | 'cancel';

export interface DragState {
  dragging: boolean;
  ratio: number | null;
  lastEffect: DragEffect;
  /** Đếm số lần đổi để effect phát callback đúng một lần cho mỗi thay đổi. */
  version: number;
}

export type DragAction =
  | { type: 'down'; ratio: number }
  | { type: 'move'; ratio: number }
  | { type: 'up'; ratio?: number }
  | { type: 'cancel' };

export const initialDrag: DragState = { dragging: false, ratio: null, lastEffect: 'none', version: 0 };

export function dragReducer(s: DragState, a: DragAction): DragState {
  switch (a.type) {
    case 'down':
      return { dragging: true, ratio: a.ratio, lastEffect: 'start', version: s.version + 1 };
    case 'move':
      // không kéo, hoặc tỉ lệ y hệt: trả lại object cũ, React bỏ qua render
      if (!s.dragging || s.ratio === a.ratio) return s;
      return { ...s, ratio: a.ratio, lastEffect: 'move', version: s.version + 1 };
    case 'up':
      if (!s.dragging) return s;
      return { dragging: false, ratio: a.ratio ?? s.ratio, lastEffect: 'end', version: s.version + 1 };
    case 'cancel':
      if (!s.dragging) return s;
      return { dragging: false, ratio: null, lastEffect: 'cancel', version: s.version + 1 };
  }
}

export interface RectLike {
  left: number;
  width: number;
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Toạ độ x của con trỏ thành tỉ lệ trên thanh; thanh rộng 0 trả 0 thay vì NaN. */
export function pointerRatio(clientX: number, rect: RectLike, rtl = false): number {
  if (rect.width <= 0) return 0;
  const r = clamp((clientX - rect.left) / rect.width, 0, 1);
  return rtl ? 1 - r : r;
}

/** Cache hình chữ nhật: đo một lần, đánh dấu cũ khi cần, đo lại ở lần đọc kế tiếp. */
export function createRectCache(measure: () => RectLike) {
  let rect: RectLike | null = null;
  let measures = 0;
  return {
    get(): RectLike {
      if (!rect) {
        rect = measure();
        measures++;
      }
      return rect;
    },
    invalidate() {
      rect = null;
    },
    get measures() {
      return measures;
    },
  };
}

export interface SeekKeyOptions {
  currentTime: number;
  duration: number;
  live?: boolean;
}

/** Thời điểm mới cho một phím, hoặc null nếu phím không thuộc thanh tua. */
export function keyToTime(key: string, o: SeekKeyOptions): number | null {
  const step = o.live ? 10 : 5;
  const max = Math.max(0, o.duration - 0.01); // seek đúng duration làm nhiều trình duyệt báo "ended"
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(o.currentTime + step, 0, max);
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(o.currentTime - step, 0, max);
    case 'Home':
      return 0;
    case 'End':
      return max;
    default:
      return null;
  }
}

/**
 * Tỉ lệ thanh nên hiện. Khi đang kéo: tỉ lệ kéo. Khi vừa thả và đang chờ seek: vẫn giữ tỉ lệ kéo
 * cho tới khi currentTime khác với giá trị lúc thả (video đã nhảy tới chỗ mới).
 */
export interface DisplayInput {
  drag: DragState;
  currentTime: number;
  duration: number;
  /** currentTime ghi lại đúng lúc thả chuột, null nếu không chờ seek. */
  timeAtRelease: number | null;
}

export function displayRatio(i: DisplayInput): number {
  const playing = i.duration > 0 ? clamp(i.currentTime / i.duration, 0, 1) : 0;
  if (i.drag.dragging && i.drag.ratio !== null) return i.drag.ratio;
  if (i.timeAtRelease !== null && i.currentTime === i.timeAtRelease && i.drag.ratio !== null) return i.drag.ratio;
  return playing;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Thuộc tính ARIA cho phần tử role="slider". */
export function sliderAria(currentTime: number, duration: number) {
  return {
    role: 'slider' as const,
    'aria-valuemin': 0,
    'aria-valuemax': Math.round(duration),
    'aria-valuenow': Math.round(currentTime),
    'aria-valuetext': `${formatTime(currentTime)} / ${formatTime(duration)}`,
  };
}
```

:::

## Đi qua code

- `dragReducer` không lưu toạ độ, chỉ lưu tỉ lệ. `move` khi không kéo hoặc cùng tỉ lệ trả lại `s` nguyên vẹn.
- `version` tăng mỗi lần đổi. Effect phụ thuộc `drag.version` thay vì cả object, để chắc chắn chạy đúng một lần cho mỗi thay đổi. Bản gốc phụ thuộc object, cùng kết quả vì reducer chỉ tạo object mới khi có thay đổi.
- `pointerRatio` kẹp vào `[0, 1]`, trả 0 khi thanh rộng 0 (thanh bị ẩn), và đảo cho giao diện viết từ phải sang trái.
- `createRectCache` là bản không gắn React của `usePointerDragResizeObserver`: `get` đo khi chưa có, `invalidate` xoá để lần `get` sau đo lại, `measures` để demo đếm.
- `keyToTime` thêm ↑ ↓ theo mẫu slider của ARIA; bản gốc chỉ có ← → Home End.
- `displayRatio` gom logic hiển thị vào một hàm thuần: đang kéo thì tỉ lệ kéo; vừa thả và `currentTime` vẫn bằng giá trị lúc thả thì tỉ lệ kéo; còn lại là `currentTime / duration`.
- `sliderAria` cho `role="slider"` các thuộc tính `aria-valuenow`, `aria-valuemax` và `aria-valuetext` dạng "1:05 / 2:00", để trình đọc màn hình đọc giờ thay vì đọc số giây.
- Demo dùng `setPointerCapture` thay cho gắn listener lên `window`: sau khi bắt, mọi `pointermove` và `pointerup` của con trỏ đó tới phần tử dù chuột ở đâu, và `lostpointercapture` thay cho `blur`.

## Tại sao không làm cách khác?

**`<input type="range">`.** Có sẵn bàn phím và ARIA. Khó tạo kiểu nhất quán giữa các trình duyệt, không có tooltip giờ khi rê, không tô được phần đã tải, và vẫn phải tự giải quyết chuyện giật về chỗ cũ khi chờ seek.

**Render mỗi `mousemove`.** Đơn giản, chậm khi cây component lớn. Reducer trả object cũ và làm tròn tỉ lệ cắt phần lớn render thừa mà không cần `requestAnimationFrame` riêng.

**Gọi callback ngay trong handler.** Được, nhưng handler nằm ngoài React (listener trên `window`) và có thể chạy với state cũ. Ghi hiệu ứng cuối rồi để effect gọi giữ mọi thứ trong luồng render của React.

**Seek liên tục trong lúc kéo.** Cho xem khung hình ngay khi kéo, nhưng mỗi seek là một yêu cầu tải đoạn mới. Facebook seek khi thả; muốn xem trước khi kéo thì dùng ảnh thumbnail theo thời gian ([#128](/blogs/facebook-video-thumbnails)).

## Edge case và cạm bẫy

- **Thanh bị cuộn.** `ResizeObserver` không báo khi vị trí đổi do cuộn. Đo lại khi bắt đầu kéo, như bản gốc. Nếu trang có thể cuộn **trong lúc** kéo (cuộn bằng bánh xe khi đang giữ chuột), cần đo lại trong `scroll`.
- **Kéo bị huỷ.** Mất focus, mở menu chuột phải, hay trình duyệt lấy lại con trỏ (`pointercancel` trên màn cảm ứng khi người dùng cuộn trang) thì không có `up`. Phải có nhánh huỷ, và nhánh đó không seek.
- **Cảm ứng.** Không có `touch-action: none`, trình duyệt di động coi kéo ngang là cuộn trang và bắn `pointercancel`. Đặt `touch-action` trên thanh.
- **Thời lượng chưa biết.** Trước `loadedmetadata`, `duration` là `NaN`. `displayRatio` trả 0 khi `duration ≤ 0`; `NaN` không qua được phép so sánh đó, nên kiểm tra `Number.isFinite` trước khi tính, như bản gốc làm ở tooltip.
- **Phát trực tiếp.** `duration` là `Infinity` hoặc tăng dần. Bản gốc trừ mốc đầu có thể tua lại (`seekableStartTime`) khỏi cả `duration` và `currentTime` để thanh chỉ biểu diễn phần tua được.
- **Seek tới đúng cuối.** Kẹp ở `duration − 0.01` cho cả phím End lẫn kéo hết thanh.

## Dùng trong dự án

```tsx
import { useEffect, useReducer, useRef, useState } from 'react';
import { createRectCache, displayRatio, dragReducer, initialDrag, keyToTime, pointerRatio, sliderAria } from './scrubber';

export function Scrubber({ video }: { video: HTMLVideoElement }) {
  const [drag, dispatch] = useReducer(dragReducer, initialDrag);
  const [time, setTime] = useState(0);
  const [releasedAt, setReleasedAt] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [rect] = useState(() => createRectCache(() => bar.current!.getBoundingClientRect()));

  useEffect(() => {
    const on = () => setTime(video.currentTime);
    video.addEventListener('timeupdate', on);
    return () => video.removeEventListener('timeupdate', on);
  }, [video]);

  useEffect(() => {
    if (drag.lastEffect === 'start') video.pause();
    if (drag.lastEffect === 'end' && drag.ratio !== null) {
      setReleasedAt(video.currentTime);
      video.currentTime = Math.min(video.duration - 0.01, drag.ratio * video.duration);
      void video.play();
    }
  }, [drag.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const ratio = displayRatio({ drag, currentTime: time, duration: video.duration || 0, timeAtRelease: releasedAt });
  return (
    <div
      ref={bar}
      tabIndex={0}
      {...sliderAria(time, video.duration || 0)}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        rect.invalidate();
        e.currentTarget.setPointerCapture(e.pointerId);
        dispatch({ type: 'down', ratio: pointerRatio(e.clientX, rect.get()) });
      }}
      onPointerMove={(e) => dispatch({ type: 'move', ratio: Math.round(pointerRatio(e.clientX, rect.get()) * 1000) / 1000 })}
      onPointerUp={(e) => dispatch({ type: 'up', ratio: pointerRatio(e.clientX, rect.get()) })}
      onPointerCancel={() => dispatch({ type: 'cancel' })}
      onKeyDown={(e) => {
        const t = keyToTime(e.key, { currentTime: video.currentTime, duration: video.duration });
        if (t !== null) (e.preventDefault(), (video.currentTime = t));
      }}
    >
      <div style={{ width: `${ratio * 100}%` }} />
    </div>
  );
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createRectCache, displayRatio, dragReducer, formatTime, initialDrag, keyToTime, pointerRatio } from './scrubber';

describe('scrubber', () => {
  it('reducer trả lại object cũ khi không có gì đổi', () => {
    expect(dragReducer(initialDrag, { type: 'move', ratio: 0.3 })).toBe(initialDrag);
    const down = dragReducer(initialDrag, { type: 'down', ratio: 0.3 });
    expect(down.lastEffect).toBe('start');
    expect(dragReducer(down, { type: 'move', ratio: 0.3 })).toBe(down);
    const up = dragReducer(down, { type: 'up' });
    expect(up.lastEffect).toBe('end');
    expect(up.ratio).toBe(0.3);
    expect(dragReducer(up, { type: 'cancel' })).toBe(up);
  });

  it('tỉ lệ được kẹp và an toàn khi thanh rộng 0', () => {
    expect(pointerRatio(150, { left: 100, width: 200 })).toBe(0.25);
    expect(pointerRatio(0, { left: 100, width: 200 })).toBe(0);
    expect(pointerRatio(5, { left: 0, width: 0 })).toBe(0);
  });

  it('phím tua có kẹp hai đầu', () => {
    expect(keyToTime('ArrowRight', { currentTime: 58, duration: 60 })).toBe(59.99);
    expect(keyToTime('ArrowLeft', { currentTime: 3, duration: 60 })).toBe(0);
    expect(keyToTime('ArrowRight', { currentTime: 10, duration: 60, live: true })).toBe(20);
    expect(keyToTime('x', { currentTime: 3, duration: 60 })).toBeNull();
  });

  it('giữ tỉ lệ kéo cho tới khi currentTime đổi', () => {
    const up = dragReducer(dragReducer(initialDrag, { type: 'down', ratio: 0.3 }), { type: 'up' });
    expect(displayRatio({ drag: up, currentTime: 10, duration: 100, timeAtRelease: 10 })).toBe(0.3);
    expect(displayRatio({ drag: up, currentTime: 30, duration: 100, timeAtRelease: 10 })).toBe(0.3);
    expect(displayRatio({ drag: up, currentTime: 31, duration: 100, timeAtRelease: null })).toBe(0.31);
  });

  it('cache hình chữ nhật chỉ đo lại sau invalidate', () => {
    const cache = createRectCache(() => ({ left: 0, width: 10 }));
    cache.get();
    cache.get();
    cache.invalidate();
    cache.get();
    expect(cache.measures).toBe(2);
    expect(formatTime(3725)).toBe('1:02:05');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Pointer Events và `setPointerCapture`.** Thay cho bộ `mousedown` + listener trên `window`, gộp chuột, bút và cảm ứng. Có trên mọi trình duyệt hiện nay.
- **WAI-ARIA slider pattern.** Quy định `role="slider"`, các thuộc tính `aria-value*` và phím ← → ↑ ↓ Home End PageUp PageDown.
- **media-chrome, Video.js, Plyr.** Các thư viện trình phát có thanh tua riêng; Video.js có `SeekBar` cũng tạm dừng khi kéo và phát lại khi thả.
- **`requestVideoFrameCallback`.** Khi cần cập nhật theo đúng khung hình video thay vì `timeupdate` (vài lần mỗi giây).
- Trong series: [#57 hàng đợi lệnh cho video](/blogs/facebook-video-command-queue), [#128 ảnh thumbnail theo thời gian](/blogs/facebook-video-thumbnails), [#113 quy tắc tự phát video](/blogs/facebook-video-autoplay-rules), [#46 lịch chọn khoảng ngày đi phím đủ bộ](/blogs/facebook-range-calendar-a11y).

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
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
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
- **#191 Thanh tua video kéo được** (bài này)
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




