---
title: 'Học từ Facebook #263: Đo một animation có mượt không, đếm khung, xếp lần rớt khung theo cỡ và trừ thời gian tạm dừng'
description: 'Reaction động, sticker và animation vẽ trên canvas của Facebook chạy qua engine Keyframes. Muốn biết chúng có giật trên máy người dùng không, engine gắn một bộ log nhỏ: mỗi khung vẽ được đếm, mỗi khoảng trống giữa hai khung được đổi thành số khung bị rớt và xếp vào bốn ngăn 1, 2, 4, 8, thời gian dừng bị trừ ra, và mỗi lượt chạy gửi một bản tóm tắt. Bài này đọc KeyframesPerformanceLog, cách tính số khung rớt, hai giả định 60 Hz, và viết lại có test.'
date: '2026-12-18T16:30'
series: facebook
seriesOrder: 263
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-animation-frame-drop-log.png
tags: ['facebook', 'animation', 'performance', 'requestanimationframe', 'logging']
---

[#27](/blogs/facebook-keyframes-loop-cubic-bezier) đã đọc vòng `requestAnimationFrame` chung của engine Keyframes. Bài này đọc phần đo đạc gắn vào vòng đó: làm sao biết một animation 2 giây trên một chiếc điện thoại cũ có chạy đủ 120 khung không, và nếu không thì giật kiểu gì: rớt lác đác từng khung, hay đứng hình một phát 8 khung.

"Khung/giây trung bình" không trả lời được câu hỏi thứ hai. Một animation 60 khung/giây trừ một lần đứng 150 ms vẫn ra trung bình khoảng 55, nghe ổn, nhưng người xem thấy rõ cú khựng. Vì vậy bộ log của Facebook đếm riêng các lần rớt theo cỡ.

> [!TIP]
> **Tóm tắt**
> - Bộ vẽ gọi `addFrame()` sau mỗi lần vẽ. Ở mỗi tick, khoảng `delta` từ tick trước được đổi thành số khung rớt: `round(delta / 16,67 − 1)`; lớn hơn 0 thì gọi `addFrameDrop(n)`.
> - `addFrameDrop` xếp vào bốn ngăn: 1, 2–3, 4–7, 8+ khung.
> - `start()` lần đầu ghi mốc; `pause()` ghi lúc dừng; `start()` sau đó dời mốc đi đúng khoảng đã dừng. `finish()` trừ cả khoảng dừng đang dở.
> - `finish()` gửi thời lượng, khung/giây và bốn bộ đếm, rồi đặt lại. Animation lặp thì mỗi vòng một bản tóm tắt.
> - Phiên log chỉ gửi ở lượt chạy thứ 1, 2, 4, 8…: số lượt cần đạt nhân đôi sau mỗi lần gửi.
> - Hai giả định: màn hình 60 Hz, và không vẽ được khung nào thì báo 60 khung/giây.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/frame-drop-log" title="Demo log rớt khung hình" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/frame-drop-log" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/frameDropLog.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/frameDropLog.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Một quả bóng chạy bằng `requestAnimationFrame`, mỗi khung có thể bị làm nặng thêm bằng một vòng lặp bận. Bấm "Bắt đầu", đợi vài giây rồi "Kết thúc": với "nặng 0 ms", khung/giây xấp xỉ tần số màn hình và gần như không có lần rớt nào. Chọn "nặng 20 ms": mỗi khung tốn hơn một khung 60 Hz, ngăn "Rớt 1 khung" tăng đều. "nặng 40 ms" đẩy sang ngăn 2–3, "nặng 90 ms" sang ngăn 4–7. Bấm "Tạm dừng", đợi, "Chạy tiếp", rồi "Kết thúc": thời lượng không gồm lúc dừng. Màn hình 120 Hz sẽ cho khung/giây khoảng 120 ở mức nặng 0, vì công thức tính rớt khung cố định 60 Hz (xem phần cạm bẫy).

## Facebook làm thế nào?

Bộ log, rút gọn và đổi tên:

```js
// KeyframesPerformanceLog (rút gọn, tên đặt lại)
const REFRESH = 60;
class PerfLog {
  constructor(onFinish, onState) { this.onFinish = onFinish; this.onState = onState; this.reset(); }
  onNextFrame(cb) { this.next = cb; }
  start() {
    if (this.startAt < 0 || this.pausedAt >= 0) {
      const t = performanceNow();
      if (this.startAt < 0) this.startAt = t;
      else if (this.pausedAt >= 0) { this.startAt += t - this.pausedAt; this.pausedAt = -1; }
      this.onState?.('start');
    }
  }
  pause() { if (this.pausedAt < 0 && this.startAt >= 0) { this.pausedAt = performanceNow(); this.onState?.('pause'); } }
  reset() { this.frames = 0; this.drops = { one: 0, two: 0, four: 0, eight: 0 }; this.pausedAt = -1; this.startAt = -1; }
  addFrame() { this.frames += 1; if (this.next) { this.next(); this.next = null; } }
  addFrameDrop(n) { n >= 8 ? this.drops.eight++ : n >= 4 ? this.drops.four++ : n >= 2 ? this.drops.two++ : n >= 1 && this.drops.one++; }
  finish() {
    if (this.startAt < 0) return;
    const t = performanceNow();
    const paused = this.pausedAt >= 0 ? t - this.pausedAt : 0;
    const duration = Math.max(Math.floor(t - this.startAt - paused), 1);
    this.onFinish({
      animation_duration: duration, display_refresh_rate: REFRESH,
      frame_rate: this.frames ? (this.frames / duration) * 1000 : REFRESH,
      one_frame_drop_count: this.drops.one, /* two, four, eight */
    });
    this.reset();
  }
}
```

Phía bộ vẽ (`KeyframesRenderer`), ở mỗi tick với `delta` mili giây:

```js
// KeyframesRenderer (rút gọn)
const FRAME_MS = 1000 / 60;
checkDrop(delta) {
  const n = Math.round(delta / FRAME_MS - 1);
  if (n > 0) { this.perfLog?.addFrameDrop(n); this.onError?.('ERROR_FRAMEDROP', n); }
}
// vẽ xong một khung: this.perfLog?.addFrame()
// hết một vòng: this.perfLog?.finish(); nếu còn lặp: this.perfLog?.start()
```

Và phiên log (`FBKeyframesLoggedSession`) chỉ gửi bản tóm tắt ở một số lượt:

```js
// FBKeyframesLoggedSession (rút gọn)
this.plays = 0; this.nextLogAt = 1;
onFinish = (report) => {
  this.plays++;
  if (this.plays === this.nextLogAt) {
    log({ ...report, asset_id, session_id });
    if (this.nextLogAt < 9e18) this.nextLogAt *= 2;
  }
};
```

## Bên trong: từ khoảng trống tới số khung rớt

Ở 60 Hz, mỗi khung kéo dài 16,67 ms. Nếu hai tick cách nhau đúng một khung, `delta / 16,67 − 1 = 0`: không rớt. Cách nhau 50 ms là `3 − 1 = 2`: hai khung lẽ ra phải vẽ đã bị bỏ qua. `round` cho một chút dung sai: 24 ms ra 0,44 nên làm tròn về 0, còn 25 ms ra 0,5 và `Math.round` làm tròn lên 1. Tức là khung trễ hơn khoảng 1,5 lần độ dài chuẩn mới bị tính là rớt.

Bốn ngăn tăng theo lũy thừa của 2 (1, 2, 4, 8) cho biết **hình dạng** của sự giật với bốn con số: nhiều lần rớt 1 khung là máy hơi đuối nhưng đều; vài lần rớt 8+ khung là có những cú đứng hình, thường do việc khác trên luồng chính (thu gom rác, một tác vụ dài) chứ không do bản thân animation.

Phần tạm dừng tránh một kiểu sai rất dễ mắc: animation dừng 10 giây khi người dùng cuộn qua rồi chạy tiếp; nếu tính thời lượng từ mốc đầu, khung/giây sẽ rơi xuống còn vài khung. `start()` sau `pause()` dời mốc bắt đầu đi đúng 10 giây, như thể khoảng dừng không tồn tại. Nếu `finish()` được gọi khi đang dừng, khoảng dừng dở dang cũng bị trừ.

Phiên log gửi ở lượt 1, 2, 4, 8…: một sticker lặp vô hạn trong khung chat sẽ chỉ gửi khoảng log₂(số lượt) bản ghi thay vì một bản mỗi vòng. Lượt đầu (thường có chi phí giải mã, cache lạnh) luôn được ghi.

## Viết lại

Bản viết lại gần như giữ nguyên cấu trúc, đổi tên trường sang camelCase, nhận đồng hồ và tần số màn hình qua tham số, và báo khung/giây bằng 0 khi không có khung nào (có cờ giữ cách gốc). `droppedFrames(delta, hz)` là công thức của bộ vẽ, tách ra cho dễ dùng.

::: spoiler `src/lib/frameDropLog.ts`: đếm khung, xếp lần rớt theo cỡ, trừ thời gian tạm dừng
```ts /**
 * Đo chất lượng một animation: đếm khung hình đã vẽ, xếp các lần rớt khung theo cỡ (1, 2–3, 4–7, 8+),
 * tính thời lượng trừ thời gian tạm dừng, và gửi một bản tóm tắt khi animation kết thúc.
 *
 * - Bộ vẽ gọi `addFrame()` sau mỗi lần vẽ, và `addFrameDrop(n)` với n = round(delta / khung − 1) khi
 *   khoảng giữa hai lần vẽ dài hơn một khung (xem `droppedFrames`).
 * - `start()` lần đầu ghi mốc; gọi sau `pause()` thì dời mốc đi đúng khoảng đã dừng. `finish()` cũng trừ
 *   khoảng dừng đang dở. Thời lượng tối thiểu 1 ms.
 * - Bản gốc báo `frame_rate = 60` khi không vẽ được khung nào, và cố định `display_refresh_rate = 60`
 *   dù màn hình 120 Hz. Ở đây không có khung thì `frameRate` là 0, và tần số màn hình là tham số.
 * - `onNextFrame(cb)` gọi `cb` một lần ở khung vẽ kế tiếp (ví dụ để đo thời gian tới khung đầu).
 *
 * Ý tưởng từ KeyframesPerformanceLog của Facebook. Đây là bản viết lại.
 */

export interface FrameReport {
  durationMs: number;
  frames: number;
  frameRate: number;
  refreshHz: number;
  drops: { one: number; two: number; four: number; eight: number };
}

/** Số khung bị rớt giữa hai lần vẽ cách nhau `deltaMs`. */
export function droppedFrames(deltaMs: number, refreshHz = 60): number {
  return Math.max(0, Math.round(deltaMs / (1000 / refreshHz) - 1));
}

export class FrameDropLog {
  private frames = 0;
  private startAt = -1;
  private pausedAt = -1;
  private drops = { one: 0, two: 0, four: 0, eight: 0 };
  private next: (() => void) | null = null;
  private onFinish: (r: FrameReport) => void;
  private now: () => number;
  private refreshHz: number;
  private legacyNoFrames: boolean;

  constructor(onFinish: (r: FrameReport) => void, o: { now?: () => number; refreshHz?: number; legacyNoFrames?: boolean } = {}) {
    this.onFinish = onFinish;
    this.now = o.now ?? (() => performance.now());
    this.refreshHz = o.refreshHz ?? 60;
    this.legacyNoFrames = o.legacyNoFrames ?? false;
  }

  get state(): 'idle' | 'running' | 'paused' {
    return this.startAt < 0 ? 'idle' : this.pausedAt >= 0 ? 'paused' : 'running';
  }

  onNextFrame(cb: () => void) {
    this.next = cb;
  }

  start() {
    const t = this.now();
    if (this.startAt < 0) this.startAt = t;
    else if (this.pausedAt >= 0) {
      this.startAt += t - this.pausedAt;
      this.pausedAt = -1;
    }
  }

  pause() {
    if (this.pausedAt < 0 && this.startAt >= 0) this.pausedAt = this.now();
  }

  reset() {
    this.frames = 0;
    this.drops = { one: 0, two: 0, four: 0, eight: 0 };
    this.startAt = -1;
    this.pausedAt = -1;
  }

  addFrame() {
    this.frames++;
    const cb = this.next;
    this.next = null;
    cb?.();
  }

  addFrameDrop(n: number) {
    if (n >= 8) this.drops.eight++;
    else if (n >= 4) this.drops.four++;
    else if (n >= 2) this.drops.two++;
    else if (n >= 1) this.drops.one++;
  }

  finish(): FrameReport | null {
    if (this.startAt < 0) return null;
    const t = this.now();
    const paused = this.pausedAt >= 0 ? t - this.pausedAt : 0;
    const durationMs = Math.max(Math.floor(t - this.startAt - paused), 1);
    const frameRate = this.frames ? (this.frames / durationMs) * 1000 : this.legacyNoFrames ? 60 : 0;
    const r: FrameReport = { durationMs, frames: this.frames, frameRate, refreshHz: this.refreshHz, drops: { ...this.drops } };
    this.onFinish(r);
    this.reset();
    return r;
  }
}
```
:::

## Đi qua code

**`droppedFrames(deltaMs, refreshHz)`**: `round(delta / (1000 / hz) − 1)`, kẹp dưới bằng 0 (ở 120 Hz mà dùng hệ số 60 Hz thì giá trị có thể âm).

**`state`** suy ra từ hai mốc: chưa có `startAt` là `idle`, có `pausedAt` là `paused`, còn lại là `running`. Demo dùng nó để đổi nhãn nút.

**`start()`, `pause()`** như bản gốc. `start()` khi đang chạy (đã có mốc, không dừng) không làm gì.

**`addFrame()`** đếm và gọi `onNextFrame` một lần. Ở Facebook, đó là chỗ phiên log ghi sự kiện "khung đầu tiên đã vẽ" kèm thời gian từ đầu phiên.

**`finish()`** trả về bản tóm tắt (và gọi `onFinish`), hoặc `null` nếu chưa bao giờ `start()`.

## Tại sao không làm cách khác?

- **Chỉ đo khung/giây trung bình.** Như ở đầu bài: che mất những cú đứng hình. Bốn ngăn tốn thêm bốn số nguyên.
- **Lưu mọi `delta` rồi tính phân vị ở server.** Chính xác nhất, nhưng mỗi bản ghi có thể có hàng trăm số. Ngăn theo lũy thừa 2 là một histogram rất thô, đủ để so giữa các phiên bản engine.
- **Long Animation Frames API (`PerformanceObserver` loại `long-animation-frame`).** Cho biết khung nào dài và vì sao (script nào), nhưng là chỉ số của cả trang, không gắn được với một animation cụ thể, và hiện mới có ở trình duyệt nhân Chromium (theo tôi biết).
- **Đo bằng `performance.now()` trong mỗi `addFrame`.** Bộ log không tự đo `delta`: bộ vẽ đã có `delta` của vòng rAF, truyền vào là đủ, khỏi đọc đồng hồ hai lần.

## Edge case và cạm bẫy

- **Màn hình 120 Hz hay 144 Hz.** Hệ số 16,67 ms cố định: ở 120 Hz, một khung bị rớt (delta 16,67 ms thay vì 8,33 ms) cho `round(0)` = 0, không bị tính. Ngược lại, khung/giây báo về là 120 trong khi trường `display_refresh_rate` vẫn ghi 60. Bản viết lại cho truyền `refreshHz`; tần số thật thì phải tự ước lượng (ví dụ lấy trung vị `delta` của vài chục khung đầu).
- **Không có khung nào (bản gốc).** Animation bị `finish()` trước khung đầu (tab bị ẩn ngay, phần tử bị gỡ) báo `frame_rate = 60`, kéo trung bình lên. Bản viết lại báo 0.
- **Tab bị ẩn.** Trình duyệt ngừng gọi rAF ở tab ẩn. Nếu bộ vẽ không gọi `pause()`, tick đầu tiên khi quay lại có `delta` hàng chục giây và bị tính là một lần rớt 8+ khung, thời lượng cũng phình ra. [#27](/blogs/facebook-keyframes-loop-cubic-bezier) có kẹp `delta` cho phần chuyển động; phần đo đạc cần `pause()` trên `visibilitychange`.
- **`delta` của tick đầu tiên.** Không có tick trước để so, phải bỏ qua (demo đặt `last = 0` khi bắt đầu).
- **`Math.floor` thời lượng và kẹp tối thiểu 1 ms.** Tránh chia cho 0 khi `start()` và `finish()` cùng một mili giây.
- **Lượt ghi nhân đôi.** Phiên chạy 1000 vòng chỉ có khoảng 10 bản ghi, toàn ở các vòng đầu (1, 2, 4… 512). Nếu animation chỉ giật sau vài phút (rò bộ nhớ, máy nóng), các vòng muộn hầu như không được ghi.

## Dùng trong dự án

Gắn vào một vòng rAF có sẵn, tạm dừng khi tab ẩn, gửi ở lượt 1, 2, 4, 8:

```ts
import { FrameDropLog, droppedFrames } from './frameDropLog';

let plays = 0;
let nextAt = 1;
const log = new FrameDropLog((r) => {
  if (++plays === nextAt) {
    nextAt *= 2;
    navigator.sendBeacon('/metrics/anim', JSON.stringify({ name: 'confetti', ...r }));
  }
});

document.addEventListener('visibilitychange', () => (document.hidden ? log.pause() : log.start()));

let last = 0;
function frame(t: number) {
  if (last) log.addFrameDrop(droppedFrames(t - last));
  last = t;
  draw(t);
  log.addFrame();
  if (!done()) requestAnimationFrame(frame);
  else log.finish();
}
log.start();
requestAnimationFrame(frame);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { FrameDropLog, droppedFrames, type FrameReport } from './frameDropLog';

function setup(o = {}) {
  let t = 0;
  const reports: FrameReport[] = [];
  const log = new FrameDropLog((r) => reports.push(r), { now: () => t, ...o });
  return { log, reports, tick: (ms: number) => (t += ms) };
}

describe('droppedFrames', () => {
  it('làm tròn quanh 1,5 khung và không âm', () => {
    expect(droppedFrames(16.7)).toBe(0);
    expect(droppedFrames(24)).toBe(0);
    expect(droppedFrames(25)).toBe(1);
    expect(droppedFrames(50)).toBe(2);
    expect(droppedFrames(8, 60)).toBe(0);
    expect(droppedFrames(16.7, 120)).toBe(1);
  });
});

describe('FrameDropLog', () => {
  it('xếp lần rớt vào bốn ngăn', () => {
    const { log, tick } = setup();
    log.start();
    [1, 2, 3, 4, 7, 8, 30].forEach((n) => log.addFrameDrop(n));
    tick(100);
    expect(log.finish()!.drops).toEqual({ one: 1, two: 2, four: 2, eight: 2 });
  });

  it('trừ thời gian tạm dừng, kể cả khoảng dừng đang dở', () => {
    const { log, tick } = setup();
    log.start();
    tick(500);
    log.pause();
    tick(10_000);
    log.start();
    tick(300);
    log.pause();
    tick(2_000);
    expect(log.finish()!.durationMs).toBe(800);
  });

  it('khung/giây tính trên thời lượng thật, rồi đặt lại', () => {
    const { log, tick, reports } = setup();
    log.start();
    for (let i = 0; i < 30; i++) (tick(16), log.addFrame());
    log.finish();
    expect(reports[0].frames).toBe(30);
    expect(reports[0].frameRate).toBeCloseTo(62.5, 1);
    expect(log.state).toBe('idle');
  });

  it('không có khung: 0, hoặc 60 như bản gốc', () => {
    const a = setup();
    a.log.start();
    a.tick(100);
    expect(a.log.finish()!.frameRate).toBe(0);
    const b = setup({ legacyNoFrames: true });
    b.log.start();
    b.tick(100);
    expect(b.log.finish()!.frameRate).toBe(60);
  });

  it('onNextFrame chạy đúng một lần', () => {
    const { log } = setup();
    let n = 0;
    log.onNextFrame(() => n++);
    log.addFrame();
    log.addFrame();
    expect(n).toBe(1);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Long Animation Frames API** và **Long Tasks API**: đo khung dài và tác vụ dài ở cấp trang, có thông tin script gây ra.
- **Chỉ số Smoothness của Chrome** (trong DevTools và tracing): theo tôi biết dựa trên tỉ lệ khung bị rớt trong một khoảng, cùng ý tưởng "đếm rớt" thay vì trung bình.
- **Lottie** có sự kiện mỗi khung nhưng không có số đo hiệu năng sẵn; muốn đo phải tự gắn như ở đây.
- Trong series: [#27 vòng rAF chung và cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier), [#115 sinh @keyframes lúc chạy](/blogs/facebook-runtime-keyframes); ngoài series: [WhatsApp Web #16: đo FPS phát hiện UI đóng băng](/blogs/whatsapp-fps-freeze-idle), [web lớn #11: performance span và long task](/blogs/web-performance-spans-long-tasks).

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
- **#263 Đếm khung rớt của animation** (bài này)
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




