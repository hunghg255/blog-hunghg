---
title: 'Học từ Facebook #129: Tự phát hiện video đang kẹt thay vì tin sự kiện waiting'
description: 'Sự kiện waiting và playing của thẻ video bật tắt liên tục khi mạng chập chờn, làm vòng xoay tải nhấp nháy. Trình phát của Facebook tự đo số giây đã tải phía trước playhead, dùng một máy ba trạng thái với hai ngưỡng khác nhau (0,1 giây để vào, 1 giây để thoát), và giấu sự kiện playing khỏi phần còn lại của trang cho tới khi chính nó tin là video đã chạy.'
date: '2026-12-13T22:10'
series: facebook
seriesOrder: 129
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-buffering-detector.png
tags: ['facebook', 'video', 'buffering', 'state-machine', 'media']
---

Hiện vòng xoay tải khi video kẹt nghe như việc của một dòng code: nghe `waiting` thì hiện, nghe `playing` thì ẩn. Trên mạng tốt điều đó đúng. Trên 3G chập chờn, trình duyệt có thể bắn `waiting` và `playing` xen kẽ nhau vài lần mỗi giây: tải được một mẩu, phát hết mẩu đó, lại chờ. Vòng xoay nhấp nháy, số liệu "số lần kẹt" phình lên, và mọi thứ nghe theo hai sự kiện đó (quảng cáo, phụ đề, nút tua) cũng nhấp nháy theo.

Trình phát video của Facebook (bộ "Oz") không tin hai sự kiện này. Nó có một `OzBufferingDetector` tự nhìn vào `video.buffered` và `currentTime`, rồi quyết định bằng một máy trạng thái nhỏ có **trễ** (hysteresis): vào trạng thái kẹt thì dễ, ra khỏi trạng thái kẹt thì phải tích đủ một giây video.

> [!TIP]
> **Tóm tắt**
> - **Đo, đừng nghe.** "Kẹt" được định nghĩa là số giây đã tải phía trước playhead (trong đoạn chứa playhead) nhỏ hơn hoặc bằng 0,1 giây.
> - **Ba trạng thái**: Tạm dừng, Đang chạy, Đang kẹt. Trạng thái Đang kẹt nhớ mình tới từ đâu.
> - **Hai ngưỡng**: kẹt giữa chừng phải có hơn **1 giây** mới thoát; kẹt lúc bắt đầu hay sau khi bỏ tạm dừng chỉ cần hơn **0,1 giây**. Khoảng chênh đó là thứ chặn nhấp nháy.
> - **`waiting` bị bỏ qua** theo mặc định; chỉ một cờ cấu hình mới cho nó đẩy máy sang Đang kẹt.
> - **Giấu `playing`**: một listener ở pha capture trên phần tử cha chặn sự kiện `playing` khi máy vẫn coi là kẹt, rồi phát lại đúng lúc máy chuyển sang Đang chạy.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/buffering-detector" title="Demo buffering-detector" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/buffering-detector" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/bufferingDetector.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/bufferingDetector.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Ba module trong `21.js`:

- `oz-player/utils/OzBufferingUtils`: hàm đo `hasEnoughBuffer` và `hasBufferedToOrReachedEnd`, cùng ba hằng số `BUFFER_UNDERFLOW_THRESHOLD = 0.1`, `BUFFER_OVERFLOW_THRESHOLD = 1`, `BUFFER_FUDGE_FACTOR = 0.2`.
- `oz-player/strategies/OzBufferingDetectorStates`: ba lớp trạng thái, mỗi lớp một hàm `handleEvent(event, video, endTime)` trả về trạng thái kế tiếp (có thể là chính nó).
- `oz-player/strategies/OzBufferingDetector`: gắn listener vào thẻ video, giữ trạng thái hiện tại, bắn `enterBuffering` và `leaveBuffering`.

Hàm đo rất ngắn. Viết lại cho dễ đọc:

```js
function hasEnoughBuffer(video, threshold, endTime, config) {
  if (hasBufferedToOrReachedEnd(video, endTime, config)) return true;
  const t = video.currentTime;
  let end = 0;
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= t && video.buffered.end(i) >= t) { end = video.buffered.end(i); break; }
  }
  return end - t > threshold;     // lớn hơn hẳn: đúng bằng ngưỡng vẫn là thiếu
}
```

Chỉ đoạn đã tải **chứa** playhead mới được tính. Nếu người dùng tua tới chỗ chưa tải, `end` là 0, hiệu số âm, và video bị coi là kẹt dù trình duyệt đã tải sẵn mười giây ở một chỗ khác.

`endTime` do người gọi truyền vào: bằng `duration` với video thường, bằng `Infinity` với video trực tiếp. Nhờ vậy nhánh "đã tải tới cuối" không bao giờ đúng với live: `Math.abs(end − Infinity)` luôn là vô cùng.

## Bên trong: ba trạng thái và hai ngưỡng

Mỗi trạng thái nhận một sự kiện và tự đo lại `video`:

| Đang ở | Điều kiện | Sang |
| --- | --- | --- |
| Tạm dừng | sự kiện `play`, `playing`, hoặc `video.paused` đã là false | Đang chạy nếu có hơn 0,1 giây phía trước, không thì Đang kẹt (từ Tạm dừng) |
| Đang chạy | `pause` hoặc `video.paused` | Tạm dừng |
| Đang chạy | còn 0,1 giây hoặc ít hơn (hoặc `waiting`, nếu bật cờ) | Đang kẹt (từ Đang chạy) |
| Đang kẹt | `pause` hoặc `video.paused` | Tạm dừng |
| Đang kẹt | có hơn **1 giây** nếu tới từ Đang chạy, hơn **0,1 giây** nếu không | Đang chạy |

Trạng thái ban đầu tính ngay trong constructor: video đang dừng thì Tạm dừng; đang phát mà đủ buffer thì Đang chạy; không thì Đang kẹt với nguồn gốc `null`, tức là áp ngưỡng khởi động 0,1 giây.

Các ngưỡng đọc từ cấu hình (`in_play_buffer_underflow_target`, `in_play_buffer_overflow_target`, `start_buffer_underflow_target`) với giá trị mặc định 0,1, 1 và 0,1. Đọc từ cấu hình nghĩa là Facebook có thể chỉnh chúng theo thử nghiệm mà không phải phát hành lại code.

Tại sao hai ngưỡng khác nhau? Lúc vừa bấm phát, người dùng đang nhìn màn hình đen và chờ; cho video chạy ngay khi có một chút dữ liệu là trải nghiệm tốt nhất. Còn khi video đã kẹt giữa chừng, đó là dấu hiệu mạng đang chậm hơn tốc độ phát. Nếu thoát ở 0,1 giây, video sẽ chạy 0,1 giây rồi lại kẹt. Đòi 1 giây đổi một khoảng chờ dài hơn một chút lấy ít lần kẹt hơn hẳn.

## Bên trong: tín hiệu ra

Detector không hiện vòng xoay. Nó chỉ phát hai sự kiện khi trạng thái **đổi**:

```js
if (next === prev) return next;
if (next instanceof BufferingState)
  this.emit('enterBuffering', prev instanceof PlayingState ? 'in_play' : 'start/unpause');
else if (prev instanceof BufferingState)
  this.emit('leaveBuffering');
```

Phân biệt `in_play` và `start/unpause` quan trọng cho số liệu: kẹt lúc khởi động là chuyện thời gian tải ban đầu, kẹt giữa chừng mới là "rebuffering", chỉ số mà mọi đội video theo dõi sát nhất. Phần trình phát phía trên nghe hai sự kiện này rồi dispatch hành động bắt đầu và kết thúc buffering vào store của nó.

## Bên trong: lắng nghe sự kiện nào

Detector gắn listener cho `pause`, `play`, `seeked`, `seeking`, `waiting`, và `progress`, `timeupdate` qua một hàm throttle 150 ms. `canplay` và `canplaythrough` chỉ được nghe khi bật một cờ cấu hình riêng.

Lưu ý là `waiting` vẫn được nghe. Nó chỉ không được **tin**: sự kiện nào tới cũng làm máy đo lại buffer, nên `waiting` là một lý do tốt để đo, chứ không phải bằng chứng là video kẹt. Cờ `buffer_when_waiting` (mặc định tắt) là cách bật lại hành vi cũ.

`timeupdate` bắn khoảng 4 lần mỗi giây khi video chạy, `progress` bắn khi trình duyệt tải thêm dữ liệu. Throttle 150 ms giữ máy không chạy thừa, và vì máy tự đo lại mỗi lần chạy, bỏ bớt sự kiện không làm mất thông tin.

## Bên trong: giấu sự kiện `playing`

`playing` được xử lý khác. Thay vì gắn listener lên thẻ video, detector dùng `OzDomEventCapturer`: gắn listener ở **pha capture trên phần tử cha** của video.

```js
capture(type, shouldSuppress) {
  const parent = this.video.parentNode;
  return listenCapture(parent, type, (e) => {
    if (e.target !== this.video) return;
    if (shouldSuppress(e)) { suppress(e); this.held.set(e.type, e); }
  });
}
dispatchIfSuppressed(type) {
  const e = this.held.get(type);
  if (e) this.video.dispatchEvent(e);
  this.held.delete(type);
}
```

Sự kiện DOM đi xuống từ `window` tới phần tử đích (pha capture) rồi mới tới listener trên chính phần tử đó. `playing` là sự kiện không nổi bọt, nhưng pha capture vẫn đi qua tổ tiên. Vì vậy listener capture ở phần tử cha chạy **trước** mọi listener gắn thẳng lên thẻ video, kể cả của thư viện khác.

Listener đó cho máy trạng thái xử lý sự kiện. Nếu máy vẫn ở Đang kẹt (trình duyệt nói đang phát nhưng buffer chưa đủ 1 giây) và cờ `suppress_playing_event_while_buffering` bật, sự kiện bị chặn (`preventDefault` cộng `stopPropagation`) và được cất đi. Khi máy thật sự sang Đang chạy, nó gọi `dispatchIfSuppressed('playing')` để phát lại chính đối tượng sự kiện đó lên thẻ video.

Kết quả là mọi listener `playing` khác trên trang thấy một sự kiện duy nhất, đúng lúc video thật sự chạy được, thay vì một chuỗi nhấp nháy.

## Viết lại

::: spoiler `src/lib/bufferingDetector.ts`: máy trạng thái thuần, gắn vào thẻ video, mô phỏng

```ts
/**
 * Phát hiện video đang buffer bằng máy trạng thái ba trạng thái và hai ngưỡng
 * (hysteresis), thay vì tin vào sự kiện "waiting"/"playing" của trình duyệt.
 *
 * Viết lại từ ý tưởng của OzBufferingDetector + OzBufferingDetectorStates +
 * OzBufferingUtils trong player Oz của Facebook.
 */

export type Range = readonly [start: number, end: number];

export interface MediaSnapshot {
  paused: boolean;
  ended: boolean;
  currentTime: number;
  buffered: readonly Range[];
}

export interface BufferingConfig {
  /** Lúc bắt đầu hoặc bỏ tạm dừng: cần hơn chừng này giây phía trước mới coi là chạy. */
  startUnderflow: number;
  /** Đang chạy mà còn ít hơn hoặc bằng chừng này giây thì coi là kẹt. */
  inPlayUnderflow: number;
  /** Kẹt giữa chừng thì phải tích được hơn chừng này giây mới thoát. */
  inPlayOverflow: number;
  /** Có tin sự kiện "waiting" để vào buffering không (mặc định FB: không). */
  bufferWhenWaiting: boolean;
  /** Chỉ coi là "tới cuối" khi media đã ended. */
  reachEndOnlyWhenEnded: boolean;
  /** Sai số khi so với điểm cuối, giây. */
  endFudge: number;
}

export const DEFAULT_CONFIG: BufferingConfig = {
  startUnderflow: 0.1,
  inPlayUnderflow: 0.1,
  inPlayOverflow: 1,
  bufferWhenWaiting: false,
  reachEndOnlyWhenEnded: false,
  endFudge: 0.2,
};

/** Cuối của đoạn đã tải chứa currentTime, hoặc 0 nếu không có đoạn nào chứa nó. */
export function containingRangeEnd(t: number, ranges: readonly Range[]): number {
  for (const [s, e] of ranges) if (s <= t && e >= t) return e;
  return 0;
}

export function bufferAhead(snap: MediaSnapshot): number {
  const end = containingRangeEnd(snap.currentTime, snap.buffered);
  return end === 0 ? 0 : end - snap.currentTime;
}

/**
 * Đã tải tới cuối, hoặc playhead đã ở cuối. endTime = duration với video
 * thường, Infinity với live (nên live không bao giờ "tới cuối").
 */
export function reachedEnd(snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): boolean {
  if (cfg.reachEndOnlyWhenEnded && !snap.ended) return false;
  const end = containingRangeEnd(snap.currentTime, snap.buffered);
  return Math.abs(end - endTime) <= cfg.endFudge || Math.abs(snap.currentTime - endTime) <= cfg.endFudge;
}

export function hasEnoughBuffer(snap: MediaSnapshot, threshold: number, endTime: number, cfg: BufferingConfig): boolean {
  if (reachedEnd(snap, endTime, cfg)) return true;
  // FB dùng "lớn hơn hẳn": đúng bằng ngưỡng vẫn là thiếu
  return containingRangeEnd(snap.currentTime, snap.buffered) - snap.currentTime > threshold;
}

export type DetectorState = { kind: 'paused' } | { kind: 'playing' } | { kind: 'buffering'; from: 'playing' | 'paused' | null };

export type MediaEventType = 'play' | 'playing' | 'pause' | 'waiting' | 'progress' | 'timeupdate' | 'seeking' | 'seeked' | 'canplay' | 'canplaythrough';

export function initialState(snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): DetectorState {
  if (snap.paused) return { kind: 'paused' };
  return hasEnoughBuffer(snap, cfg.inPlayUnderflow, endTime, cfg) ? { kind: 'playing' } : { kind: 'buffering', from: null };
}

/** Một bước của máy trạng thái. Trả về chính `state` nếu không đổi. */
export function transition(state: DetectorState, event: MediaEventType, snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): DetectorState {
  switch (state.kind) {
    case 'buffering': {
      if (event === 'pause' || snap.paused) return { kind: 'paused' };
      // kẹt giữa chừng thì đòi nhiều hơn (1 giây) mới thoát, tránh nhấp nháy
      const need = state.from === 'playing' ? cfg.inPlayOverflow : cfg.startUnderflow;
      return hasEnoughBuffer(snap, need, endTime, cfg) ? { kind: 'playing' } : state;
    }
    case 'paused': {
      if (event === 'play' || event === 'playing' || !snap.paused) {
        return hasEnoughBuffer(snap, cfg.startUnderflow, endTime, cfg) ? { kind: 'playing' } : { kind: 'buffering', from: 'paused' };
      }
      return state;
    }
    case 'playing': {
      if (event === 'pause' || snap.paused) return { kind: 'paused' };
      const waiting = cfg.bufferWhenWaiting && event === 'waiting';
      if (waiting || !hasEnoughBuffer(snap, cfg.inPlayUnderflow, endTime, cfg)) return { kind: 'buffering', from: 'playing' };
      return state;
    }
  }
}

export type BufferingSignal = { type: 'enter'; reason: 'in_play' | 'start/unpause' } | { type: 'leave' };

/** So hai trạng thái, ra tín hiệu vào/ra buffering (hoặc null). */
export function signalFor(prev: DetectorState, next: DetectorState): BufferingSignal | null {
  if (prev === next) return null;
  if (next.kind === 'buffering' && prev.kind !== 'buffering') return { type: 'enter', reason: prev.kind === 'playing' ? 'in_play' : 'start/unpause' };
  if (prev.kind === 'buffering' && next.kind !== 'buffering') return { type: 'leave' };
  return null;
}

/** Bộ máy thuần, không DOM: đưa sự kiện + ảnh chụp media vào, nhận tín hiệu ra. */
export function createBufferingMachine(first: MediaSnapshot, endTime: () => number, cfg: BufferingConfig = DEFAULT_CONFIG) {
  let state = initialState(first, endTime(), cfg);
  return {
    get state() {
      return state;
    },
    handle(event: MediaEventType, snap: MediaSnapshot): BufferingSignal | null {
      const next = transition(state, event, snap, endTime(), cfg);
      const sig = signalFor(state, next);
      state = next;
      return sig;
    },
  };
}

export function snapshotOf(media: HTMLMediaElement): MediaSnapshot {
  const buffered: Range[] = [];
  for (let i = 0; i < media.buffered.length; i++) buffered.push([media.buffered.start(i), media.buffered.end(i)]);
  return { paused: media.paused, ended: media.ended, currentTime: media.currentTime, buffered };
}

function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  return (...a: A) => {
    const now = Date.now();
    if (now - last >= ms) {
      last = now;
      fn(...a);
      return;
    }
    pending = a;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      last = Date.now();
      if (pending) fn(...pending);
      pending = null;
    }, ms - (now - last));
  };
}

export interface DetectorOptions {
  config?: Partial<BufferingConfig>;
  /** duration với video thường, Infinity với live */
  endTime?: () => number;
  /** Giấu sự kiện "playing" khỏi các listener khác khi máy vẫn coi là buffering. */
  suppressPlayingWhileBuffering?: boolean;
  onEnter?: (reason: 'in_play' | 'start/unpause') => void;
  onLeave?: () => void;
}

/** Gắn máy trạng thái vào một <video>/<audio> thật. Trả về hàm gỡ. */
export function attachBufferingDetector(media: HTMLMediaElement, opts: DetectorOptions = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...opts.config };
  const endTime = opts.endTime ?? (() => media.duration);
  const machine = createBufferingMachine(snapshotOf(media), endTime, cfg);
  let heldPlaying: Event | null = null;

  const run = (type: MediaEventType) => {
    const sig = machine.handle(type, snapshotOf(media));
    if (sig?.type === 'enter') opts.onEnter?.(sig.reason);
    if (sig?.type === 'leave') opts.onLeave?.();
    if (sig && machine.state.kind === 'playing' && heldPlaying) {
      // máy đã thật sự sang playing: phát lại "playing" đã giấu
      const ev = heldPlaying;
      heldPlaying = null;
      media.dispatchEvent(new Event(ev.type));
    }
    return machine.state;
  };
  const onEvent = (e: Event) => run(e.type as MediaEventType);
  const throttled = throttle(onEvent, 150);

  const cleanups: (() => void)[] = [];
  const on = (type: string, fn: (e: Event) => void) => {
    media.addEventListener(type, fn);
    cleanups.push(() => media.removeEventListener(type, fn));
  };
  on('pause', onEvent);
  on('play', onEvent);
  on('seeking', onEvent);
  on('seeked', onEvent);
  on('waiting', onEvent);
  on('progress', throttled);
  on('timeupdate', throttled);

  const parent = media.parentNode;
  if (opts.suppressPlayingWhileBuffering && parent) {
    // pha capture ở phần tử cha chạy trước listener gắn trên chính <video>,
    // kể cả với sự kiện không nổi bọt như "playing"
    const capture = (e: Event) => {
      if (e.target !== media || !e.isTrusted) return;
      if (run('playing').kind === 'buffering') {
        e.stopPropagation();
        heldPlaying = e;
      }
    };
    parent.addEventListener('playing', capture, true);
    cleanups.push(() => parent.removeEventListener('playing', capture, true));
  } else {
    on('playing', onEvent);
  }

  return {
    get state() {
      return machine.state;
    },
    destroy() {
      cleanups.forEach((c) => c());
    },
  };
}

/**
 * Mô phỏng một trình phát đơn giản để so sánh: mạng tải `downloadRate` giây
 * media mỗi giây thực, phát tiêu 1 giây/giây. "Trình duyệt" bắn waiting khi
 * hết buffer và playing khi có lại >= `resumeAt` giây.
 */
export interface SimTick {
  t: number;
  currentTime: number;
  bufferedEnd: number;
  nativeWaiting: boolean;
  detector: DetectorState['kind'];
}

export function simulate(downloadRates: number[], dt: number, duration: number, cfg: BufferingConfig = DEFAULT_CONFIG, resumeAt = 0.05) {
  let currentTime = 0;
  let bufferedEnd = 0;
  let nativeWaiting = true;
  const snap = (): MediaSnapshot => ({ paused: false, ended: currentTime >= duration, currentTime, buffered: bufferedEnd > 0 ? [[0, bufferedEnd]] : [] });
  const machine = createBufferingMachine({ ...snap(), paused: true }, () => duration, cfg);
  machine.handle('play', snap());
  const ticks: SimTick[] = [];
  let nativeToggles = 0;
  let detectorToggles = 0;
  let prevDetectorBuffering = machine.state.kind === 'buffering';
  for (let i = 0; i < downloadRates.length; i++) {
    bufferedEnd = Math.min(duration, bufferedEnd + downloadRates[i] * dt);
    let ev: MediaEventType = 'timeupdate';
    if (nativeWaiting && bufferedEnd - currentTime >= resumeAt) {
      nativeWaiting = false;
      nativeToggles++;
      ev = 'playing';
    }
    if (!nativeWaiting) {
      currentTime = Math.min(bufferedEnd, currentTime + dt);
      if (bufferedEnd - currentTime <= 1e-9 && currentTime < duration) {
        nativeWaiting = true;
        nativeToggles++;
        ev = 'waiting';
      }
    }
    machine.handle(ev, snap());
    const b = machine.state.kind === 'buffering';
    if (b !== prevDetectorBuffering) detectorToggles++;
    prevDetectorBuffering = b;
    ticks.push({ t: (i + 1) * dt, currentTime, bufferedEnd, nativeWaiting, detector: machine.state.kind });
  }
  return { ticks, nativeToggles, detectorToggles };
}
```

:::

## Đi qua code

- **`MediaSnapshot`** là bản chụp `paused`, `ended`, `currentTime`, `buffered` dưới dạng mảng. Máy trạng thái chỉ nhìn vào bản chụp, không chạm DOM, nên test và mô phỏng chạy được trong Node.
- **`transition`** là bảng ở trên viết thành một `switch`. Trạng thái Đang kẹt mang trường `from` thay cho việc giữ tham chiếu tới đối tượng trạng thái trước như bản gốc.
- **`signalFor`** so trạng thái cũ và mới để ra `enter` (kèm lý do) hoặc `leave`. Trả về `null` khi không đổi, nên lặp lại cùng một trạng thái không phát gì.
- **`attachBufferingDetector`** gắn vào thẻ thật. Khi bật `suppressPlayingWhileBuffering`, listener capture chỉ chặn sự kiện thật (`isTrusted`), để sự kiện phát lại không bị chính nó chặn lần nữa. Bản phát lại là một `Event` mới, vì một số trình duyệt không cho dispatch lại một sự kiện đã được dispatch.
- **`simulate`** dựng một trình phát giả: mạng tải một lượng media mỗi bước, "trình duyệt" bắn `waiting` khi hết buffer và `playing` khi có lại 0,05 giây. Nó đếm số lần đổi trạng thái của cả hai cách. Với mạng chỉ tải được 0,8 giây video mỗi giây, 60 giây mô phỏng (bước 0,1 giây) cho 1.200 lần bật tắt của sự kiện gốc, vì cứ có một mẩu là "trình duyệt" phát rồi lại hết. Detector đứng yên ở Đang kẹt suốt 60 giây, vì buffer không bao giờ tích được tới 1 giây: đó mới là sự thật về một mạng không theo kịp tốc độ phát.

## Tại sao không làm cách khác?

**Debounce sự kiện `waiting`.** Chỉ hiện vòng xoay nếu `waiting` kéo dài hơn 300 ms. Cách này làm vòng xoay bớt nhấp nháy nhưng không làm video bớt kẹt, và số liệu vẫn đếm theo sự kiện gốc. Detector của Facebook đổi hành vi thật: với cờ chặn `playing`, phần còn lại của trình phát chỉ biết video chạy khi đã có 1 giây dự trữ.

**Chỉ dùng `readyState`.** `HAVE_FUTURE_DATA` (3) nghĩa là có ít nhất một khung phía trước, không nói là bao nhiêu. Nó tương đương ngưỡng gần 0, không có trễ.

**Để thư viện ABR quyết định.** Các trình phát như hls.js hay Shaka có logic kẹt riêng ở tầng tải. Facebook vẫn tách detector khỏi phần tải vì nhiều thứ ngoài video (giao diện, log, quảng cáo) cần một định nghĩa "kẹt" thống nhất, và định nghĩa đó cần chỉnh được bằng cấu hình.

## Edge case và cạm bẫy

- **Tua tới chỗ chưa tải** làm máy sang Đang kẹt từ Đang chạy, nên cần hơn 1 giây mới thoát. Tức là mỗi lần tua cũng chịu ngưỡng 1 giây, chặt hơn ngưỡng khởi động. Đó có thể là điều bạn muốn, hoặc không; bản gốc không phân biệt.
- **Đoạn đã tải có khe.** `buffered` có thể là `[0, 10]` và `[10.02, 30]`. Playhead ở 9,95 chỉ thấy 0,05 giây phía trước dù sau khe là 20 giây. Trình duyệt thường nhảy qua khe nhỏ, nhưng detector vẫn có thể báo kẹt một nhịp. Bài [#94](/blogs/facebook-tagged-time-ranges-gaps) nói về cách Facebook đo và xử lý các khe này.
- **Cuối video.** Không có gì để tải thêm sau điểm cuối, nên "còn 0,1 giây phía trước" sẽ luôn đúng ở những khung cuối. Nhánh `hasBufferedToOrReachedEnd` với sai số 0,2 giây chặn trường hợp này. Cờ `reach_end_only_when_video_ended` siết lại: chỉ coi là tới cuối khi `ended` đã đúng.
- **Live.** `endTime = Infinity` tắt nhánh tới cuối. Đừng truyền `duration` của live: nó có thể là `Infinity` (thì vẫn đúng) hoặc một số đang lớn dần, tuỳ trình duyệt và cách phát.
- **Phần tử chưa có cha.** Listener capture cần `parentNode`. Bản gốc trả về một subscription rỗng nếu chưa có cha, nghĩa là cờ chặn `playing` lặng lẽ không có tác dụng. Bản viết lại rơi về nghe `playing` bình thường.
- **Chặn sự kiện của người khác.** Listener capture ở cha chặn `playing` với **mọi** listener khác, kể cả của thư viện phân tích bên thứ ba. Đó là lý do cờ này mặc định tắt.

## Dùng trong dự án

```tsx
function VideoWithSpinner({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [buffering, setBuffering] = useState(false);

  useEffect(() => {
    const video = ref.current!;
    const detector = attachBufferingDetector(video, {
      onEnter: (reason) => {
        setBuffering(true);
        if (reason === 'in_play') metrics.increment('rebuffer');
      },
      onLeave: () => setBuffering(false),
    });
    return () => detector.destroy();
  }, [src]);

  return (
    <div className="player">
      <video ref={ref} src={src} controls />
      {buffering && <Spinner />}
    </div>
  );
}
```

Chỉ đếm `in_play` vào chỉ số rebuffer. Kẹt lúc khởi động nên đo bằng thời gian từ lúc bấm phát tới lần `leave` đầu tiên, là một chỉ số khác.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as cfg, createBufferingMachine, simulate } from './bufferingDetector';

const snap = (t: number, end: number, paused = false) => ({ paused, ended: false, currentTime: t, buffered: [[0, end]] as const });

describe('buffering detector', () => {
  it('kẹt giữa chừng cần hơn 1 giây để thoát', () => {
    const m = createBufferingMachine(snap(0, 5), () => 60, cfg);
    expect(m.state.kind).toBe('playing');
    expect(m.handle('timeupdate', snap(5, 5.05))).toEqual({ type: 'enter', reason: 'in_play' });
    expect(m.handle('progress', snap(5, 5.5))).toBeNull();   // 0,5 giây: chưa đủ
    expect(m.handle('progress', snap(5, 6))).toBeNull();     // đúng 1 giây: vẫn chưa, vì so sánh là "lớn hơn"
    expect(m.handle('progress', snap(5, 6.01))).toEqual({ type: 'leave' });
  });

  it('kẹt lúc bắt đầu chỉ cần hơn 0,1 giây', () => {
    const m = createBufferingMachine(snap(0, 0, true), () => 60, cfg);
    expect(m.handle('play', snap(0, 0))).toEqual({ type: 'enter', reason: 'start/unpause' });
    expect(m.handle('progress', snap(0, 0.2))).toEqual({ type: 'leave' });
  });

  it('bỏ qua waiting theo mặc định', () => {
    const m = createBufferingMachine(snap(0, 5), () => 60, cfg);
    expect(m.handle('waiting', snap(1, 5))).toBeNull();
  });

  it('mạng chậm hơn tốc độ phát: sự kiện gốc nhấp nháy, detector đứng yên', () => {
    const rates = Array.from({ length: 600 }, () => 0.8);
    const { nativeToggles, detectorToggles } = simulate(rates, 0.1, 120);
    expect(nativeToggles).toBeGreaterThan(100);
    expect(detectorToggles).toBe(0);
  });
});
```

:::


## So với thư viện và chuẩn web

- **Sự kiện media của HTML** (`waiting`, `playing`, `stalled`, `suspend`): chuẩn chỉ nói khi nào trình duyệt bắn chúng, không hứa chúng ổn định trên mạng xấu. `stalled` nghĩa là không nhận được byte nào trong khoảng 3 giây, khác hẳn với "không đủ dữ liệu để phát".
- **hls.js** có `BUFFER_STALLED_ERROR` và logic nhảy qua khe (`nudge`) ở tầng tải; **Shaka Player** có `rebufferingGoal` (mặc định 2 giây) quyết định cần bao nhiêu buffer để tiếp tục, cùng ý tưởng với ngưỡng 1 giây ở đây.
- **Video.js** dựa vào `waiting` để hiện spinner, với một đoạn kiểm tra `timeupdate` để ẩn nó: gần với cách "nghe sự kiện" hơn.
- Các bài trước trong series về video: [#57](/blogs/facebook-video-command-queue) (hàng đợi lệnh cho thẻ video), [#59](/blogs/facebook-abr-playback-confidence) (độ tin cậy khi chọn chất lượng), [#95](/blogs/facebook-sourcebuffer-video-sync) (đồng bộ SourceBuffer).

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
- **#129 Tự phát hiện video kẹt, không tin sự kiện waiting** (bài này)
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




