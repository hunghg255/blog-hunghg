---
title: 'Học từ Facebook #109: requestIdleCallback tự viết, và "rảnh" là lúc nào'
description: 'Khi trình duyệt không có requestIdleCallback, Facebook tự giả lập bằng requestAnimationFrame: ngân sách 16,67 − 2 ms, phép chia lấy dư khi frame trễ, hàng đợi một mảng. Đọc lại thấy ba chỗ hụt: việc chạy trước khi vẽ, ngân sách cố định cho màn 60 Hz, mảng chỉ dài ra. Viết lại bằng MessageChannel.'
date: '2026-12-13T09:06'
series: facebook
seriesOrder: 109
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-idle-callback.png
tags: ['facebook', 'scheduling', 'performance', 'polyfill', 'event-loop']
---

Mã Facebook dùng `requestIdleCallback` ở rất nhiều nơi: mở subscription realtime cho bài viết vừa hiện, ghi log không gấp, dọn cache, đẩy trace lên server (bài [#105](/blogs/facebook-dispose-leak-bugs) và [#26](/blogs/facebook-trace-ring-buffer) có ví dụ). Nhưng không phải trình duyệt nào cũng có API này; Safari là trường hợp nổi tiếng nhất, rất lâu không có. Nên tất cả đi qua một lớp bọc: có sẵn thì dùng, không có thì dùng bản tự viết `IdleCallbackImplementation`.

Bản tự viết chỉ khoảng 80 dòng, đọc rất vui, và là một bài học tốt về event loop: câu hỏi "trình duyệt đang rảnh" khó trả lời hơn ta tưởng. Bài này đọc nó, đo nó, và viết lại một bản chạy **sau** khi frame đã được vẽ.

> [!TIP]
> **Tóm tắt**
> - Bản tự viết dùng `requestAnimationFrame` để biết đầu frame, tính "frame còn bao nhiêu" = `16,67 − 2 − (thời gian đã trôi từ đầu frame)`, rồi chạy callback **ngay trong rAF** cho tới khi hết ngân sách. Frame trễ quá ngân sách thì lấy phần dư khi chia cho 16,67, coi như đang ở frame sau.
> - Ba chỗ hụt: (1) rAF chạy **trước** khi trình duyệt tính style, layout và vẽ, nên việc "lúc rảnh" thực ra đang đẩy lùi frame hiện tại; (2) ngân sách cố định cho màn 60 Hz, màn 120 Hz chỉ có 8,33 ms mỗi frame mà polyfill vẫn tiêu tới 14,67 ms; (3) hàng đợi là một mảng chỉ dài ra, huỷ chỉ gán `null`, và timer của `timeout` không bao giờ được huỷ.
> - Bản viết lại: rAF chỉ để đánh dấu đầu frame, việc chạy trong một task `MessageChannel` gửi từ rAF, thường là **sau** khi frame đã vẽ. Ngân sách tính theo khoảng frame đo được. Callback thêm giữa chừng đợi lượt sau. Hàng đợi là `Map`, huỷ thì xoá cả timer.
> - Quy tắc dùng chung: mỗi lượt làm việc nhỏ, kiểm `timeRemaining()` sau mỗi việc, luôn đặt `timeout` cho việc không được phép chờ mãi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/idle-callback-polyfill" title="Demo idle-callback-polyfill" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/idle-callback-polyfill" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/idleCallback.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/idleCallback.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `requestIdleCallbackAcrossTransitions` (bundle `31.js`, `4_css_colors.js`)

Lớp bọc chọn bản cài đặt một lần, lúc module được nạp:

```js
const impl = window.requestIdleCallback || IdleCallbackImplementation.requestIdleCallback;
function requestIdleCallbackAcrossTransitions(cb, opts) {
  cb = TimeSlice.guard(cb, 'requestIdleCallback', { propagationType: CONTINUATION, registerCallStack: true });
  return impl.call(window, cb, opts);
}
```

`TimeSlice.guard` gắn callback vào ngữ cảnh đo lường hiện tại (để biết callback này thuộc về tương tác nào, xem bài [#26](/blogs/facebook-trace-ring-buffer)). `requestIdleCallbackComet`, `cancelIdleCallbackComet` và `cancelIdleCallbackBlue` là các lớp bọc tương tự cho từng phần của site.

### `IdleCallbackImplementation` (bundle `4_css_colors.js`)

Trạng thái của module (đặt lại tên cho dễ đọc):

```js
const queue = [];       // queue[id] = callback, huỷ thì gán null
let head = 0;           // vị trí callback tiếp theo sẽ chạy
let nextId = 0;
let lastDeadline = -1;
let rafPending = false;
const FRAME = 1000 / 60;
const MARGIN = 2;
```

Xin một callback:

```js
function requestIdleCallback(cb, opts) {
  const id = nextId++;
  queue[id] = cb;
  scheduleFrame();
  if (opts != null && opts.timeout > 0) setTimeout(() => runTimedOut(id), opts.timeout);
  return id;
}
function cancelIdleCallback(id) { queue[id] = null; }
```

Mỗi frame:

```js
function scheduleFrame() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFramePolyfill((frameStart) => {
    rafPending = false;
    onFrame(performance.now() - frameStart);
  });
}

function remaining(elapsed) {
  const budget = FRAME - MARGIN;                     // 14,67 ms
  if (elapsed < budget) return budget - elapsed;
  elapsed = elapsed % FRAME;                         // trễ quá: coi như đang ở frame sau
  return elapsed > budget || elapsed < MARGIN ? 0 : budget - elapsed;
}

function onFrame(elapsed) {
  const now = performance.now();
  if (now > lastDeadline) {
    const left = remaining(elapsed);
    if (left > 0) {
      const deadline = now + left;
      while (performance.now() < deadline && (cb = nextCallback())) cb(new IdleDeadline(deadline));
      lastDeadline = deadline;
    }
  }
  if (head < queue.length) scheduleFrame();
}
```

`runTimedOut(id)` lấy callback ra, gán `null`, và gọi với `didTimeout = true`, `timeRemaining() = 0`. `requestAnimationFramePolyfill` dùng `requestAnimationFrame` thật, không có thì `setTimeout` 16 ms.

Ý tưởng hợp lý: biết đầu frame, đoán frame dài 16,67 ms, chừa 2 ms cho trình duyệt, phần còn lại là "rảnh". Phép chia lấy dư là một mẹo gọn: nếu rAF bị gọi trễ (frame trước dài), đừng bỏ lượt, cứ coi như đang ở giữa frame tiếp theo.

### Ba chỗ hụt

**1. Chạy trước khi vẽ.** Trong một vòng của event loop, trình duyệt chạy các callback rAF, **rồi** mới tính style, layout, paint và composite. Callback idle của polyfill chạy ngay trong rAF, nên mọi mili giây nó tiêu là mili giây frame hiện tại phải đợi. Với 14 ms việc trong rAF, phần tính style và vẽ của chính frame đó chỉ còn khoảng 2 ms; một trang phức tạp như bảng tin không đủ, và frame bị trễ. `requestIdleCallback` thật thì chạy **sau** khi frame đã được giao, trong khoảng trống trước frame kế tiếp.

**2. Ngân sách cho màn 60 Hz.** `1000 / 60` là hằng số. Trên màn 120 Hz (MacBook Pro, iPad Pro, điện thoại cao cấp), một frame chỉ có 8,33 ms, nhưng polyfill vẫn tiêu tới 14,67 ms mỗi lượt: chắc chắn lỡ ít nhất một frame mỗi khi có việc idle.

**3. Hàng đợi chỉ dài ra.** `queue[id] = cb` với `id` tăng mãi. Callback chạy xong hay bị huỷ chỉ thành `null` tại chỗ, `head` tiến lên, nhưng mảng không bao giờ co lại: trang mở cả ngày như Messenger thì mảng dài thêm một ô sau mỗi lần xin idle (phần lớn là `null`, nên tốn ít, nhưng không giới hạn). Timer của `timeout` không được lưu lại, nên huỷ một callback không huỷ timer; timer vẫn chạy, tìm thấy `null`, không làm gì. Và callback được xin **trong lúc** đang chạy lượt idle được nối vào cuối mảng và chạy luôn trong cùng lượt nếu còn thời gian, một vòng lặp tự nuôi nếu callback tự xin lại chính nó.

Demo phần 1 cho bạn chạy 400 việc nhỏ trong lúc một hộp đang chuyển động và đếm frame trễ với từng cách; demo phần 2 xin 5.000 callback rồi huỷ 4.000 và đếm phần còn lại trong hàng đợi.

```mermaid
sequenceDiagram
  participant L as Event loop
  participant R as rAF
  participant P as Style, layout, paint
  participant T as Task tiếp theo
  Note over L,T: Polyfill gốc
  L->>R: callback rAF
  R->>R: chạy việc idle tới 14,67 ms
  R->>P: frame chỉ còn khoảng 2 ms
  Note over P: lỡ frame nếu vẽ lâu hơn
  Note over L,T: Bản viết lại
  L->>R: callback rAF, ghi đầu frame, postMessage
  R->>P: vẽ frame ngay
  P->>T: task MessageChannel
  T->>T: chạy việc idle tới hết khoảng frame đo được
```

## Bên trong: "rảnh" là lúc nào

Một frame của trình duyệt, đơn giản hoá: xử lý input → các task (setTimeout, message, fetch…) → callback rAF → style → layout → paint → composite. Nếu mọi thứ xong sớm, phần còn lại tới frame kế là **khoảng rảnh**. Trình duyệt biết khoảng này vì nó biết khi nào vsync tiếp theo đến; JavaScript thì không, chỉ đoán được.

`requestIdleCallback` thật có hai kiểu khoảng rảnh: giữa hai frame khi đang có animation (deadline tối đa là lúc frame sau bắt đầu) và khi trang không có gì để vẽ (deadline tối đa 50 ms, để vẫn kịp phản hồi input).

Một polyfill chỉ có ba công cụ:

- **`requestAnimationFrame`**: cho biết đầu frame (đối số là thời điểm bắt đầu frame), nhưng callback chạy **trước** khi vẽ.
- **`setTimeout(fn, 0)`**: chạy sau, nhưng bị trình duyệt kẹp tối thiểu 4 ms khi lồng sâu, và không biết gì về frame.
- **`MessageChannel`**: `port.postMessage()` tạo một task chạy sớm nhất có thể, không bị kẹp 4 ms. Đây là thứ React scheduler dùng. Gửi từ trong rAF, task đó chạy sau khi frame đó được vẽ.

Ghép rAF và `MessageChannel` cho ta "đầu frame" và "sau khi vẽ". Khoảng frame thì đo bằng chênh lệch giữa hai lần rAF liên tiếp.

## Viết lại

`src/lib/idleCallback.ts` có ba bản cùng giao diện: `createFrameBudgetIdle()` mô phỏng bản gốc (để demo so sánh), `createPostFrameIdle()` là bản sửa, `createNativeIdle()` bọc API có sẵn. Bản sửa:

```ts title=src/lib/idleCallback.ts
export function createPostFrameIdle({ margin = 1 }: { margin?: number } = {}): IdleScheduler {
  const queue = new Map<number, { cb: IdleCb; timer?: ReturnType<typeof setTimeout> }>();
  let nextId = 1;
  let frameMs = 1000 / 60;
  let lastFrame = 0;
  let frameStart = 0;
  let rafPending = false;
  const channel = new MessageChannel();

  const runPass = () => {
    const deadline = frameStart + frameMs - margin;
    if (performance.now() >= deadline) {
      schedule(); // frame này không còn chỗ trống, đợi frame sau
      return;
    }
    // chỉ chạy những callback đã có lúc bắt đầu lượt; callback mới đợi lượt sau
    const ids = [...queue.keys()];
    for (const id of ids) {
      if (performance.now() >= deadline) break;
      const entry = queue.get(id);
      if (!entry) continue; // bị huỷ giữa chừng
      queue.delete(id);
      if (entry.timer) clearTimeout(entry.timer);
      entry.cb(new Deadline(deadline));
    }
    if (queue.size) schedule();
  };
  channel.port1.onmessage = runPass;

  function schedule() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame((t) => {
      rafPending = false;
      // đo khoảng cách frame (lấy giá trị nhỏ nhất gần đây ≈ tần số màn hình)
      if (lastFrame) {
        const d = t - lastFrame;
        if (d > 4 && d < 40) frameMs = Math.min(frameMs * 1.05, d);
      }
      lastFrame = t;
      frameStart = t;
      channel.port2.postMessage(null); // task này chạy sau khi trình duyệt vẽ xong frame
    });
  }

  return {
    name: 'Bản sửa (sau frame, ngân sách theo màn hình)',
    request(cb, opts) {
      const id = nextId++;
      const entry: { cb: IdleCb; timer?: ReturnType<typeof setTimeout> } = { cb };
      if (opts?.timeout && opts.timeout > 0) {
        entry.timer = setTimeout(() => {
          if (queue.delete(id)) cb(new Deadline(null));
        }, opts.timeout);
      }
      queue.set(id, entry);
      schedule();
      return id;
    },
    cancel(id) {
      const e = queue.get(id);
      if (e?.timer) clearTimeout(e.timer);
      queue.delete(id);
    },
    footprint: () => queue.size,
  };
}
```

Một hàm tiện dụng để chạy danh sách việc theo lượt:

```ts title=src/lib/idleCallback.ts
export function runInIdle<T>(scheduler: Pick<IdleScheduler, 'request'>, items: T[], work: (item: T) => void, reserve = 1) {
  return new Promise<{ passes: number }>((resolve) => {
    let i = 0;
    let passes = 0;
    const step = (d: IdleDeadlineLike) => {
      passes++;
      // luôn làm ít nhất một việc mỗi lượt để không treo khi timeRemaining luôn nhỏ
      do {
        work(items[i++]);
      } while (i < items.length && (d.didTimeout || d.timeRemaining() > reserve));
      if (i < items.length) scheduler.request(step, { timeout: 1000 });
      else resolve({ passes });
    };
    scheduler.request(step, { timeout: 1000 });
  });
}
```

::: spoiler Bản mô phỏng polyfill gốc (dùng trong demo)

```ts title=src/lib/idleCallback.ts
export function createFrameBudgetIdle(): IdleScheduler {
  const FRAME = 1000 / 60;
  const MARGIN = 2;
  const queue: Array<IdleCb | null> = [];
  let head = 0;
  let nextId = 0;
  let lastDeadline = -1;
  let scheduled = false;

  const remainingIn = (elapsed: number) => {
    const budget = FRAME - MARGIN;
    if (elapsed < budget) return budget - elapsed;
    const r = elapsed % FRAME;
    return r > budget || r < MARGIN ? 0 : budget - r;
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame((frameStart) => {
      scheduled = false;
      const now = performance.now();
      if (now > lastDeadline) {
        const left = remainingIn(now - frameStart);
        if (left > 0) {
          const deadline = now + left;
          while (performance.now() < deadline && head < queue.length) {
            const cb = queue[head++];
            if (cb) cb(new Deadline(deadline));
          }
          lastDeadline = deadline;
        }
      }
      if (head < queue.length) schedule();
    });
  };

  return {
    name: 'Bản gốc (ngân sách 60 Hz, chạy trong rAF)',
    request(cb, opts) {
      const id = nextId++;
      queue[id] = cb;
      schedule();
      if (opts?.timeout && opts.timeout > 0) {
        setTimeout(() => {
          const f = queue[id];
          if (f) {
            queue[id] = null;
            f(new Deadline(null));
          }
        }, opts.timeout);
      }
      return id;
    },
    cancel(id) {
      queue[id] = null;
    },
    footprint: () => queue.length,
  };
}
```

:::

## Đi qua code

- `frameStart` lấy từ đối số của rAF (thời điểm bắt đầu frame), không phải `performance.now()` lúc callback chạy. Deadline = đầu frame + khoảng frame − lề, nên nếu task `MessageChannel` chạy muộn (vẽ lâu), lượt đó tự ngắn lại hoặc bỏ qua.
- `frameMs` bắt đầu ở 16,67 và **chỉ được kéo xuống** theo khoảng frame nhỏ nhất gặp gần đây (nhân 1,05 để từ từ hồi lại nếu màn đổi tần số). Bỏ qua khoảng < 4 ms hay > 40 ms (tab vừa quay lại, frame bị bỏ).
- `const ids = [...queue.keys()]` chụp danh sách đầu lượt: callback xin thêm trong lúc chạy đợi lượt sau, nên một callback tự xin lại không chiếm hết frame.
- Huỷ: xoá khỏi `Map` **và** `clearTimeout`. Timer timeout tự kiểm `queue.delete(id)` trước khi gọi, nên một callback không bao giờ chạy hai lần.
- `runInIdle` làm ít nhất một việc mỗi lượt. Nếu chỉ làm khi `timeRemaining() > reserve`, một trang luôn bận sẽ không bao giờ tiến lên; `timeout` là lưới an toàn thứ hai.

**Khác bản gốc:** chạy sau frame thay vì trong rAF; ngân sách đo được thay vì hằng số; `Map` thay vì mảng; huỷ cả timer; không chạy callback mới thêm trong cùng lượt. Không có chế độ "trang không vẽ gì" (deadline 50 ms): khi không có animation, rAF vẫn đến theo nhịp màn hình nên bản viết lại vẫn chạy được, chỉ là từng lượt ngắn hơn cần thiết.

## Tại sao không làm cách khác?

- **`setTimeout(fn, 0)` cho từng việc.** Không bao giờ chặn quá một việc, nhưng không biết gì về frame: nhiều việc liên tiếp có thể rơi vào cùng một frame, và bị kẹp 4 ms khi lồng nhau. Demo có cột này để so.
- **Chạy hết một mạch.** Nhanh nhất về tổng thời gian, nhưng đứng hình suốt thời gian đó.
- **`scheduler.postTask(fn, { priority: 'background' })`.** API mới (có ở Chrome và Edge, các trình duyệt khác đang theo sau) đúng cho việc này, có ưu tiên và huỷ bằng `AbortSignal`. Khi có, dùng nó; khi không có thì vẫn cần một bản dự phòng như trên.
- **Web Worker.** Việc không cần DOM (parse, nén, tính toán) nên ở worker và không chiếm main thread chút nào. Idle callback dành cho việc **phải** ở main thread: đụng DOM, đọc state của React, gọi API chỉ có ở window.

## Edge case và cạm bẫy

- **Tab ẩn:** rAF ngừng hẳn, nên mọi polyfill dựa trên rAF cũng ngừng. Việc có `timeout` vẫn chạy nhờ `setTimeout` (bị trình duyệt giảm nhịp còn khoảng 1 lần/giây). Việc không có `timeout` đợi tới khi tab hiện lại. Đó là hành vi đúng cho việc "không gấp", nhưng nhớ gửi log quan trọng ở `visibilitychange`, đừng đợi idle.
- **Một callback dài hơn deadline** vẫn chạy hết: không ai ngắt được JavaScript. Chia việc nhỏ và kiểm `timeRemaining()` sau mỗi việc.
- **Đọc layout trong idle callback** (ví dụ `getBoundingClientRect`) sau khi đã sửa DOM ép trình duyệt tính layout ngay. Idle là lúc tốt để đọc, nhưng nếu ghi thì dồn ghi lại cho frame sau qua rAF.
- **`MessageChannel` giữ trang sống**: một port có `onmessage` không bị thu gom; trong ứng dụng dùng một channel cho cả trang là đủ (như bản viết lại).
- **React StrictMode** gọi effect hai lần ở môi trường dev: luôn trả về hàm huỷ idle callback trong cleanup.

## Dùng trong dự án

```ts
import { idle } from './idleCallback';

// gửi các ảnh thumbnail chưa thấy lên cache khi rảnh, huỷ khi component gỡ
useEffect(() => {
  const id = idle.request((d) => {
    while (pending.length && d.timeRemaining() > 2) warmCache(pending.shift()!);
  }, { timeout: 3000 });
  return () => idle.cancel(id);
}, [pending]);
```

`idle` dùng `requestIdleCallback` có sẵn khi trình duyệt có, không thì dùng bản sửa. Với việc dài, `runInIdle(idle, items, work)` lo phần chia lượt.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFrameBudgetIdle, createPostFrameIdle } from './idleCallback';

// giả lập rAF 120 Hz và MessageChannel bằng timer giả
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance'] });
});
afterEach(() => vi.useRealTimers());

describe('idle polyfill', () => {
  it('bản gốc: mảng giữ cả callback đã huỷ', () => {
    const fb = createFrameBudgetIdle();
    for (let i = 0; i < 100; i++) fb.cancel(fb.request(() => {}));
    expect(fb.footprint()).toBe(100);
  });

  it('bản sửa: huỷ thì xoá hẳn, kể cả timer', () => {
    const fixed = createPostFrameIdle();
    for (let i = 0; i < 100; i++) fixed.cancel(fixed.request(() => {}, { timeout: 1000 }));
    expect(fixed.footprint()).toBe(0);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1); // chỉ còn rAF
  });

  it('timeout gọi callback với didTimeout', () => {
    const fixed = createPostFrameIdle();
    const cb = vi.fn();
    fixed.request(cb, { timeout: 50 });
    vi.advanceTimersByTime(60);
    expect(cb.mock.calls[0][0].didTimeout).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`requestIdleCallback`**: Chrome, Edge, Firefox có từ lâu; Safari rất lâu không có, nên kiểm tra bảng hỗ trợ hiện tại trước khi bỏ polyfill. Deadline tối đa 50 ms khi trang không vẽ gì.
- **Prioritized Task Scheduling** (`scheduler.postTask`, `scheduler.yield`): ưu tiên `user-blocking`, `user-visible`, `background`, huỷ bằng `TaskController`; `scheduler.yield()` nhường main thread giữa các việc dài.
- **React scheduler** (`scheduler` package): `MessageChannel` + ngân sách 5 ms mỗi lượt, không cố đoán frame; đây là lý do React chuyển từ rAF sang `MessageChannel` năm 2019.
- **`requestidlecallback-polyfill`, `idlize`** (npm): polyfill dùng `setTimeout` với deadline giả 50 ms, và các helper như `IdleQueue`, `idleValue` của Philip Walton.
- **`isInputPending()`**: cho biết có input đang chờ để nhường sớm; Chrome đang khuyên dùng `scheduler.yield()` thay thế.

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
- **#109 requestIdleCallback tự viết: chạy sau khi vẽ** (bài này)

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




