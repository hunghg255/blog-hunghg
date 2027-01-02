---
title: 'Học từ Telegram #31: Làm nóng trước để lần mở đầu tiên không khựng'
description: 'Hiệu ứng lần đầu hay khựng vì GPU phải biên dịch shader. Telegram Web K làm trước lúc rảnh, đo từng bước, khựng nhiều thì nghỉ lâu, người dùng chạm vào thì lùi lại.'
date: '2027-01-01T08:12'
series: telegram
seriesOrder: 31
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-idle-warmup.png
tags: ['telegram', 'performance', 'gpu', 'idle', 'animation']
---

Có một kiểu khựng rất khó chịu vì nó chỉ xảy ra **một lần**. Người dùng mở menu lần đầu: khựng 200ms. Mở lại: mượt. Bạn thử trên máy mình thì mượt, vì bạn đã mở nó cả trăm lần. Thủ phạm thường là biên dịch shader: hiệu ứng mờ, bóng đổ, hạt bay lần đầu xuất hiện thì GPU phải biên dịch chương trình vẽ của nó, và trên một số máy việc đó chạy ngay trên đường vẽ.

Lời giải cũng hiển nhiên: làm trước, lúc rảnh. Nhưng "làm trước" nếu vụng thì chỉ dời cú khựng sang một chỗ vô duyên hơn. Telegram Web K có một bộ lập lịch nhỏ cho việc này, và cái hay nằm ở cách nó **tự biết điều**.

> [!TIP]
> **Tóm tắt**
> - Chỉ bắt đầu sau một khoảng yên. Người dùng chạm vào trang thì lùi lại.
> - Mỗi lượt làm **một bước**, rồi **đo** bước đó làm khựng bao lâu.
> - Khựng nhiều thì nghỉ lâu: nghỉ gấp đôi thời gian khựng, kẹp trong 300 tới 800ms.
> - Bỏ qua hẳn trên mobile, khi người dùng tắt hiệu ứng, và khi bật tiết kiệm dữ liệu.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-idle-warmup" title="Demo tg-idle-warmup" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-idle-warmup" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgIdleWarmup.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgIdleWarmup.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm một hiệu ứng khi còn "lạnh" để thấy giá phải trả. Bấm **Làm lạnh lại** rồi **Làm hết một lượt**: ô xanh đứng hình hơn nửa giây. Làm lạnh lần nữa rồi **Làm nóng từng bước**: vẫn có khựng, nhưng mỗi lần một ít và cách xa nhau. Trong lúc nó chạy, bấm vào trang: việc làm nóng tự lùi lại.

## Telegram làm thế nào?

### Hai khoảng yên khác nhau

[`lib/warmFirstInteractions.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/warmFirstInteractions.ts#L13-L17) đặt ra các con số:

```ts
const QUIET_MS = 300;
const GPU_START_QUIET_MS = 2500;
const GPU_INPUT_QUIET_MS = 1500;
```

Việc nhẹ (nạp trước module, dựng dần bảng emoji) chỉ cần yên 300ms. Việc GPU thì chờ 2,5 giây sau khi app lên, và mỗi thao tác của người dùng đẩy nó ra xa thêm 1,5 giây. Di chuột cũng tính là thao tác, nhưng chỉ với phần GPU.

### Nghỉ theo mức khựng đo được

Sau mỗi bước, [`đoạn gọi warmer.step`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/warmFirstInteractions.ts#L122-L130) xem bước vừa rồi làm khựng bao lâu:

```ts
if(stallMs >= COLD_STAGE_THRESHOLD_MS) {
  const breather = clamp(Math.round(stallMs * 2), 300, 800);
```

Dưới 50ms thì làm tiếp ngay. Từ 50ms trở lên thì nghỉ. Máy mạnh vì thế xong rất nhanh, máy yếu tự giãn ra, mà không cần đoán máy mạnh hay yếu.

### Biết lúc nào không nên làm

Dòng đầu của hàm trả về ngay nếu không phải Chromium, nếu là mobile, hoặc người dùng đã giảm chuyển động. Phần làm nóng shader chỉ chạy trên máy Apple; comment giải thích rằng Chrome trên macOS biên dịch pipeline đồng bộ ở lần vẽ đầu. Còn `canLoad()` kiểm tra `navigator.onLine` và `connection.saveData`.

Phần làm nóng bảng emoji là một generator: cứ `emojis.next()` trong tối đa 3ms rồi dừng, lần rảnh sau làm tiếp. Generator là cách viết rất gọn cho việc dài có thể ngắt giữa chừng.

## Bên trong trình duyệt: vì sao đo bằng khung hình

Không thể đo thời gian biên dịch shader bằng cách bấm giờ quanh lời gọi vẽ. Lời gọi đó thường trả về ngay, việc thật diễn ra sau, ở tiến trình GPU hoặc lúc trình duyệt ghép khung. Thứ đo được, và cũng là thứ người dùng cảm thấy, là **khung kế tiếp tới muộn bao nhiêu**:

```mermaid
sequenceDiagram
  participant R as requestAnimationFrame
  participant G as GPU
  R->>R: khung 1: bắt đầu bấm giờ, vẽ hiệu ứng mới
  R->>G: gửi lệnh vẽ
  Note over G: biên dịch shader
  G-->>R: khung 2 tới muộn
  Note over R: khoảng giữa hai khung = mức khựng
```

## Viết lại

```ts title=src/lib/tgIdleWarmup.ts
export function restAfter(stallMs: number, threshold: number, [min, max]: readonly [number, number]) {
  if (stallMs < threshold) return 0;
  return Math.min(max, Math.max(min, Math.round(stallMs * 2)));
}
```

```ts title=src/lib/tgIdleWarmup.ts
export function createIdleWarmup(steps: readonly (() => void)[], options: WarmupOptions = {}) {
  const { startQuietMs = 2500, inputQuietMs = 1500, stallThresholdMs = 50, restMs = [300, 800], onStep, onDone } = options;
  const env = options.env ?? browserEnv;
  let index = 0;
  let quietAt = env.now() + startQuietMs;
  let stopped = false;
  let running = false;
  let cancel = () => {};

  const schedule = () => {
    cancel();
    if (stopped) return;
    const wait = quietAt - env.now();
    cancel = wait > 0 ? env.setTimer(schedule, wait) : env.idle(run);
  };

  const run = () => {
    if (stopped || running) return;
    // vừa có thao tác trong lúc chờ rảnh
    if (env.now() < quietAt) return schedule();
    if (index >= steps.length) {
      stopped = true;
      onDone?.();
      return;
    }
    running = true;
    const current = index++;
    env.measureStall(steps[current], (stallMs) => {
      running = false;
      const rest = restAfter(stallMs, stallThresholdMs, restMs);
      quietAt = Math.max(quietAt, env.now() + rest);
      onStep?.({ index: current, stallMs, restMs: rest });
      schedule();
    });
  };

  schedule();

  return {
    /** Gọi khi có pointerdown, keydown, wheel, scroll: dời việc làm nóng ra sau. */
    noteInput() {
      quietAt = Math.max(quietAt, env.now() + inputQuietMs);
      if (!running) schedule();
    },
    stop() {
      stopped = true;
      cancel();
    },
    progress: () => index,
  };
}
```

::: spoiler Xem toàn bộ src/lib/tgIdleWarmup.ts

```ts title=src/lib/tgIdleWarmup.ts
/**
 * Làm nóng trước những thứ tốn công ở lần dùng đầu tiên (biên dịch shader, nạp module), theo ý tưởng
 * warmFirstInteractions của Telegram Web K. Viết lại từ đầu.
 *
 * - Chỉ bắt đầu sau một khoảng yên, và lùi lại mỗi khi người dùng chạm vào trang.
 * - Mỗi lượt làm đúng một bước, rồi đo bước đó làm khựng bao lâu.
 * - Khựng nhiều thì nghỉ lâu: nghỉ gấp đôi thời gian khựng, kẹp trong khoảng 300 tới 800ms.
 */
export interface WarmupOptions {
  startQuietMs?: number;
  inputQuietMs?: number;
  /** khựng dưới mức này coi như không, làm tiếp luôn */
  stallThresholdMs?: number;
  restMs?: readonly [min: number, max: number];
  onStep?: (info: { index: number; stallMs: number; restMs: number }) => void;
  onDone?: () => void;
  env?: WarmupEnv;
}

/** Tách ra để test được bằng đồng hồ giả. */
export interface WarmupEnv {
  now(): number;
  setTimer(run: () => void, ms: number): () => void;
  /** gọi lại khi trình duyệt rảnh */
  idle(run: () => void): () => void;
  /** đo thời gian từ lúc này tới khi khung kế tiếp được vẽ */
  measureStall(work: () => void, done: (stallMs: number) => void): void;
}

const browserEnv: WarmupEnv = {
  now: () => performance.now(),
  setTimer(run, ms) {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
  idle(run) {
    if (typeof requestIdleCallback !== 'function') return browserEnv.setTimer(run, 50);
    const id = requestIdleCallback(run, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  },
  measureStall(work, done) {
    requestAnimationFrame(() => {
      const startedAt = performance.now();
      work();
      // khung kế tiếp chỉ tới sau khi việc vừa rồi (kể cả phần GPU chạy đồng bộ) đã xong
      requestAnimationFrame(() => done(performance.now() - startedAt));
    });
  },
};

export function restAfter(stallMs: number, threshold: number, [min, max]: readonly [number, number]) {
  if (stallMs < threshold) return 0;
  return Math.min(max, Math.max(min, Math.round(stallMs * 2)));
}

export function createIdleWarmup(steps: readonly (() => void)[], options: WarmupOptions = {}) {
  const { startQuietMs = 2500, inputQuietMs = 1500, stallThresholdMs = 50, restMs = [300, 800], onStep, onDone } = options;
  const env = options.env ?? browserEnv;
  let index = 0;
  let quietAt = env.now() + startQuietMs;
  let stopped = false;
  let running = false;
  let cancel = () => {};

  const schedule = () => {
    cancel();
    if (stopped) return;
    const wait = quietAt - env.now();
    cancel = wait > 0 ? env.setTimer(schedule, wait) : env.idle(run);
  };

  const run = () => {
    if (stopped || running) return;
    // vừa có thao tác trong lúc chờ rảnh
    if (env.now() < quietAt) return schedule();
    if (index >= steps.length) {
      stopped = true;
      onDone?.();
      return;
    }
    running = true;
    const current = index++;
    env.measureStall(steps[current], (stallMs) => {
      running = false;
      const rest = restAfter(stallMs, stallThresholdMs, restMs);
      quietAt = Math.max(quietAt, env.now() + rest);
      onStep?.({ index: current, stallMs, restMs: rest });
      schedule();
    });
  };

  schedule();

  return {
    /** Gọi khi có pointerdown, keydown, wheel, scroll: dời việc làm nóng ra sau. */
    noteInput() {
      quietAt = Math.max(quietAt, env.now() + inputQuietMs);
      if (!running) schedule();
    },
    stop() {
      stopped = true;
      cancel();
    },
    progress: () => index,
  };
}
```

:::

## Đi qua code

- **`env` tách rời** (đồng hồ, timer, lúc rảnh, cách đo) nên cả bộ lập lịch chạy được bằng đồng hồ giả. Code phụ thuộc thời gian mà không làm vậy thì test vừa chậm vừa chập chờn.
- **`quietAt` là nguồn sự thật duy nhất.** Khoảng yên lúc đầu, thao tác của người dùng, thời gian nghỉ sau khi khựng đều chỉ là "đừng chạy trước thời điểm này", nên ghép bằng `Math.max`.
- **`run()` kiểm tra lại `quietAt`.** Giữa lúc hẹn và lúc trình duyệt thật sự rảnh, người dùng có thể đã chạm vào trang.

**Khác bản gốc:** mọi bước dùng chung một khoảng yên; không huỷ được bước đang chạy.

## Edge case và cạm bẫy

- **Vẽ ngoài màn hình có thể không làm nóng gì.** Trình duyệt bỏ qua phần tử không nhìn thấy. Telegram phải vẽ thật vào một vùng rất nhỏ trong trang.
- **Shader phụ thuộc trạng thái.** Trong WebGL, đổi kiểu đèn hay số bóng đổ là shader khác. Hãy làm nóng đúng tổ hợp sẽ dùng.
- **Tab ẩn** thì `requestAnimationFrame` không chạy, bước đo sẽ treo tới khi tab hiện lại. Điều đó ổn, miễn là bạn không chờ nó để làm việc khác.
- **Đừng làm nóng thứ hiếm khi dùng.** Mỗi bước tốn pin và bộ nhớ của mọi người, kể cả người không bao giờ mở tính năng đó.

## Dùng trong dự án

Với game three.js, màn chờ là lúc lý tưởng:

```ts
await renderer.compileAsync(scene, camera); // biên dịch mọi vật liệu đang có trong scene
const warmup = createIdleWarmup([
  () => renderOnce(explosionEffect),
  () => renderOnce(winConfetti),
]);
addEventListener('pointerdown', () => warmup.noteInput());
```

`compileAsync` lo phần vật liệu có sẵn. Những hiệu ứng chỉ xuất hiện giữa ván (nổ mìn, pháo giấy lúc thắng) thì đưa vào danh sách làm nóng, và vẽ thử một lần ở kích thước nhỏ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgIdleWarmup.test.ts
import { describe, expect, it } from 'vitest';
import { createIdleWarmup, restAfter, type WarmupEnv } from './tgIdleWarmup';

/** Đồng hồ giả: chạy lần lượt các việc đã hẹn theo thời gian. */
function fakeEnv(costs: number[]) {
  let time = 0;
  let id = 0;
  let step = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const setTimer = (run: () => void, ms: number) => {
    const key = ++id;
    timers.set(key, { at: time + ms, run });
    return () => void timers.delete(key);
  };
  const env: WarmupEnv = {
    now: () => time,
    setTimer,
    idle: (run) => setTimer(run, 0),
    measureStall(work, done) {
      work();
      time += costs[step];
      done(costs[step++]);
    },
  };
  const advanceTo = (end: number) => {
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]);
      time = Math.max(time, next[1].at);
      next[1].run();
    }
    time = Math.max(time, end);
  };
  return { env, advanceTo };
}

describe('idle warmup', () => {
  it('nghỉ gấp đôi thời gian khựng, có chặn dưới và chặn trên', () => {
    expect(restAfter(20, 50, [300, 800])).toBe(0);
    expect(restAfter(60, 50, [300, 800])).toBe(300);
    expect(restAfter(250, 50, [300, 800])).toBe(500);
    expect(restAfter(900, 50, [300, 800])).toBe(800);
  });

  it('chờ yên rồi mới chạy, bước nặng thì bước sau tới muộn hơn', () => {
    const { env, advanceTo } = fakeEnv([10, 250, 10]);
    const startedAt: number[] = [];
    const steps = [0, 1, 2].map(() => () => void startedAt.push(env.now()));
    createIdleWarmup(steps, { env, startQuietMs: 1000 });
    advanceTo(999);
    expect(startedAt).toEqual([]);
    advanceTo(10_000);
    expect(startedAt).toEqual([1000, 1010, 1760]); // 1010 + 250 khựng + 500 nghỉ
  });

  it('người dùng thao tác thì dời lại', () => {
    const { env, advanceTo } = fakeEnv([10]);
    const startedAt: number[] = [];
    const warmup = createIdleWarmup([() => startedAt.push(env.now())], { env, startQuietMs: 1000, inputQuietMs: 1500 });
    advanceTo(900);
    warmup.noteInput();
    advanceTo(5000);
    expect(startedAt).toEqual([2400]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`<link rel="modulepreload">`** tải và phân tích trước module, không chạy nó. Hợp cho phần nạp code, không giúp gì cho shader.
- **`KHR_parallel_shader_compile`** cho WebGL biên dịch ở luồng khác và hỏi khi nào xong. `compileAsync` của three.js dựa vào nó khi có.
- **WebGPU** có `createRenderPipelineAsync()`: biên dịch trước, không chặn, trả về Promise. Nếu đã dùng WebGPU thì nên bắt đầu từ đây.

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
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- **#31 Làm nóng lúc rảnh, tự giãn theo độ khựng** (bài này)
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
