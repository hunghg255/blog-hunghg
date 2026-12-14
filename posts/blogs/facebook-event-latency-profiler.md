---
title: 'Học từ Facebook #171: Đo độ trễ một cú click, từ lúc bấm tới lúc khung hình vẽ xong'
description: 'Người dùng bấm nút, trang phản hồi chậm. Chậm ở đâu: luồng chính đang bận việc khác, handler chạy lâu, hay khung hình sau đó vẽ trễ? EventProfilerImpl của Facebook bọc mọi handler sự kiện, chia độ trễ thành ba đoạn bằng event.timeStamp, requestAnimationFrame và setTimeout, gom nhiều handler của cùng một sự kiện vào một bản ghi, và lấy mẫu có trọng số. Bài này đọc nó. Rồi viết lại.'
date: '2026-12-14T05:10'
series: facebook
seriesOrder: 171
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-event-latency-profiler.png
tags: ['facebook', 'performance', 'events', 'inp', 'sampling']
---

"Bấm Thích mà nửa giây sau mới đổi màu" là loại phàn nàn khó sửa nhất, vì nửa giây đó có thể nằm ở ba chỗ khác nhau. Có thể luồng chính đang chạy một tác vụ dài khác nên sự kiện phải đứng chờ. Có thể chính handler của nút Thích chạy lâu. Hoặc handler xong nhanh nhưng trình duyệt phải tính lại layout cả trang trước khi vẽ khung hình tiếp theo. Mỗi chỗ cần một cách sửa khác.

Trình duyệt bây giờ có Event Timing API và chỉ số INP (Interaction to Next Paint) cho đúng việc này. Facebook đã tự đo từ trước khi có chúng, trong module `EventProfilerImpl`, và cách đo đó vẫn là cách dễ hiểu nhất để biết INP được tính từ đâu.

> [!TIP]
> **Tóm tắt**
> - Mọi handler đăng ký qua hệ thống sự kiện nội bộ được bọc. Lần đầu một sự kiện chạm tới handler bọc, bản ghi được tạo với **chờ luồng chính** = lúc handler bắt đầu − `event.timeStamp`.
> - Các handler sau của **cùng** sự kiện (khi nó nổi bọt qua nhiều phần tử) cộng dồn vào **thời gian chạy handler**. Sự kiện được nhận diện bằng một id gắn lên chính đối tượng sự kiện.
> - Sau handler đầu, một `requestAnimationFrame` đo **chờ khung hình** (từ lúc handler cuối xong tới rAF), rồi đặt cùng lúc một rAF nữa và một `setTimeout(0)`; cái nào tới trước thì kết thúc phép đo.
> - Cờ "đầu tiên trong khung hình" đánh dấu sự kiện click, keydown, mousewheel, scroll không chồng lên sự kiện đo trước đó.
> - Lấy mẫu có trọng số: trọng số w nghĩa là giữ khoảng 1/w số sự kiện, và bản ghi mang w để phía phân tích nhân lại.
> - Trước khi tin `event.timeStamp`, module kiểm nó có cùng gốc với `performance.now()` không, vì trình duyệt cũ dùng mốc epoch.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/event-profiler" title="Demo event-profiler" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/event-profiler" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/eventProfiler.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/eventProfiler.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Bấm tôi" vài lần: cột "handler (số)" luôn ghi 2 handler vì click đi qua nút rồi nổi bọt lên khung cha, cả hai đều được bọc. Đổi thời gian handler sang 200 ms để thấy cột handler tăng còn cột chờ luồng chính gần 0. Bấm "Tạo click, bận 120 ms rồi mới giao": sự kiện có `timeStamp` từ lúc tạo nhưng luồng chính bận 120 ms mới giao nó cho handler, nên cột chờ luồng chính lên khoảng 120 ms và tô đỏ. Đặt trọng số 5 rồi bấm nhiều lần: chỉ khoảng một phần năm số click có bản ghi, mỗi bản ghi mang trọng số 5.

## Facebook làm thế nào?

### Bọc handler

`__wrapEventListenHandler(handler)` trả về chính `handler` nếu cấu hình `EventConfig.disable_event_profiler` bật. Không thì trả về một hàm bọc. Hàm bọc làm theo thứ tự:

1. Hỏi `EventProfilerSampler.canSample(type)`. Loại sự kiện không có trong bảng lấy mẫu thì gọi thẳng handler và thôi.
2. Ghi `start = performanceAbsoluteNow()`. Gắn `ev.id = ev.id || uniqueID()`. Id này là khoá cho mọi bảng tạm của module.
3. Nếu chưa có bản ghi cho id đó: lấy chuỗi lớp CSS của các tổ tiên của đích, tính trọng số lấy mẫu, chạy handler, rồi lưu một "continuation" của `TimeSlice` cho các handler sau. Nếu đã có: chạy handler bên trong continuation đó, để công cụ đo nối các handler của cùng sự kiện thành một chuỗi.
4. Ghi `end`. Lần đầu thì tạo bản ghi.

Bản ghi gồm (tên trường giữ nguyên vì là tên cột log):

- `event_start_ms`: `event.timeStamp` đổi sang thời gian tuyệt đối, không có thì dùng `start`;
- `main_thread_wait_ms`: `max(start − event_start, 0)`;
- `event_handlers_runtime_ms`: cộng dồn `end − start` của từng handler;
- `request_animation_frame_wait_ms`, `set_timeout_wait_ms`: điền sau;
- phần phụ: chuỗi lớp CSS của đích, trọng số, `cancelable`, `deliberate_sync`, `ads_session_id` nếu có, cờ "đầu tiên trong khung hình".

Hai cờ `cancelable` và `deliberate_sync` chỉ được tính trên Chrome. Theo code, `deliberate_sync` đúng khi sự kiện cancelable và hoặc có cờ `deliberateSync`, hoặc trình duyệt là Chrome < 51. Tôi đoán (không thấy giải thích trong bundle) nó liên quan tới việc Chrome thời đó phải chờ handler của sự kiện cancelable chạy xong mới cuộn được, trước khi có `passive` listener.

### Đo sau handler

Ngay khi tạo bản ghi, module đặt một `requestAnimationFrameAcrossTransitions` (rAF không bị huỷ khi chuyển trang mềm, xem [#165](/blogs/facebook-soft-nav-page-timers)):

```js
// (rút gọn, đổi tên)
raf(() => {
  const frameAt = now();
  rec.request_animation_frame_wait_ms = Math.round(frameAt - extra.event_end_ms);
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    rec.set_timeout_wait_ms = Math.round(now() - frameAt);
    log(id);
  };
  raf(finish);
  setTimeoutAcrossTransitions(finish, 0);
});
```

`event_end_ms` được cập nhật sau **mỗi** handler, nên khi rAF đầu chạy nó đo từ handler cuối cùng. Sau rAF, trình duyệt tính style, layout, vẽ; một `setTimeout(0)` đặt trong rAF thường chạy sau bước vẽ đó, nên khoảng `set_timeout_wait_ms` xấp xỉ thời gian vẽ khung hình. rAF thứ hai được đặt cùng lúc phòng khi `setTimeout` bị trình duyệt hoãn (tab nền, giới hạn timer lồng nhau); cái nào tới trước thì thắng, biến `done` chặn lần thứ hai.

### Đầu tiên trong khung hình

Với bốn loại `click`, `keydown`, `mousewheel`, `scroll`: nếu chưa có sự kiện nào đang đo (`k` là false) và sự kiện này bắt đầu sau lúc sự kiện đo trước kết thúc (`l < event_start`), thì nó được đánh dấu `is_first_in_frame` và `k` thành true. Khi phép đo của nó xong, `k` về false và `l` thành lúc xong. Sự kiện xảy ra trong lúc sự kiện khác còn đang chờ khung hình thì không được đánh dấu, vì độ trễ của nó bị lẫn với sự kiện trước.

### Gửi log

Bản ghi chỉ được gửi khi trọng số khác 0. Module tải `WebSpeedInteractionsTypedLogger` theo nhu cầu rồi log. Có thêm một đối tượng cấu hình riêng cho trang quảng cáo (`setAdsConfig`) có thể chen vào trước handler, sau mỗi handler, trước khi log, và tự tính trọng số.

### Lấy mẫu có trọng số

`EventProfilerSampler` đọc bảng `EventConfig.sampling`:

```js
// (rút gọn)
getEventWeight: (ev) => (ev.type in cfg ? cfg[ev.type] : 1) * cfg.__eventDefault,
function sample(w) {
  if (w === 0) return 0;
  w = Math.round(Math.max(cfg.__min || 1, w));
  return Math.random() * w < 1 ? w : 0;
}
```

Kết quả được lưu lên chính sự kiện (`ev.__samplingWeights`) để các handler sau của cùng sự kiện không bốc thăm lại. Giữ với xác suất 1/w và ghi trọng số w là cách lấy mẫu chuẩn để tổng có trọng số không bị lệch: mỗi bản ghi đại diện cho w sự kiện.

### Đồng hồ của `event.timeStamp`

`event.timeStamp` từng là số mili giây tính từ epoch trên một số trình duyệt, và tính từ lúc trang bắt đầu trên trình duyệt khác. Module dò một lần: tạo một `CustomEvent("test")` (hoặc `KeyboardEvent` qua `createEvent` nếu không có hàm khởi tạo), lấy `timeStamp`, và nếu nó **không lớn hơn** `performance.now()` thì coi là cùng gốc, cộng `performance.timing.navigationStart` để ra thời gian tuyệt đối. Ngược lại, hàm đổi trả `null` và bản ghi dùng `start` làm mốc, tức chờ luồng chính coi như 0.

## Bên trong: ba đoạn này khớp với INP thế nào

INP chia độ trễ của một tương tác thành **input delay** (từ lúc người dùng tương tác tới lúc handler bắt đầu), **processing time** (thời gian các handler chạy) và **presentation delay** (từ lúc handler xong tới khi khung hình kế tiếp được vẽ). Ba đoạn của `EventProfilerImpl` gần như khớp từng cái: `main_thread_wait`, `event_handlers_runtime`, rồi `request_animation_frame_wait` + `set_timeout_wait`.

Khác biệt chính: Event Timing API đo đến lúc khung hình thật sự được vẽ (do trình duyệt báo), còn mẹo rAF + setTimeout chỉ ước lượng. Và Event Timing gom các sự kiện của một tương tác (pointerdown, pointerup, click) bằng `interactionId`; module của Facebook có hàm `getEventInteractionIDs` trong bộ lấy mẫu nhưng bản trong bundle trả mảng rỗng.

## Viết lại

::: spoiler `src/lib/eventProfiler.ts`: bọc handler, ba đoạn độ trễ, lấy mẫu có trọng số

```ts
/**
 * Đo độ trễ của một sự kiện người dùng theo ba đoạn:
 * - chờ luồng chính: từ lúc trình duyệt ghi nhận sự kiện (`event.timeStamp`) tới lúc handler đầu tiên chạy;
 * - chạy handler: cộng dồn thời gian của mọi handler bọc cùng một sự kiện (khi sự kiện nổi bọt qua nhiều nút);
 * - chờ khung hình: từ lúc handler cuối xong tới khi `requestAnimationFrame` gọi lại, rồi thêm một
 *   nhịp nữa (rAF hoặc setTimeout 0, cái nào tới trước) để ước lượng lúc khung hình đã vẽ xong.
 * Có lấy mẫu theo trọng số: trọng số w nghĩa là giữ 1/w số sự kiện, và bản ghi mang theo w để cộng lại.
 * Ý tưởng từ EventProfilerImpl và EventProfilerSampler của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface ProfiledEvent {
  type: string;
  /** Mốc thời gian trình duyệt gắn cho sự kiện, cùng gốc với `now()`. */
  timeStamp?: number;
}

export interface EventReport {
  type: string;
  weight: number;
  eventStart: number;
  mainThreadWait: number;
  handlersRuntime: number;
  handlerCount: number;
  frameWait: number;
  afterFrameWait: number;
  /** Đo trọn từ timeStamp tới lúc ước lượng đã vẽ xong. */
  total: number;
  /** Sự kiện đầu tiên bắt đầu sau khi sự kiện được đo trước đó đã xong (không chồng lên nhau). */
  firstInFrame: boolean;
  target?: string;
}

export interface EventProfilerOptions {
  now: () => number;
  raf: (cb: () => void) => void;
  timeout: (cb: () => void, ms: number) => void;
  /** Trọng số theo loại sự kiện; loại không có trong bảng thì không đo. */
  weights: Record<string, number>;
  /** Số ngẫu nhiên trong [0, 1), thay được trong test. */
  random?: () => number;
  /** Chỉ những loại này mới tính "đầu tiên trong khung hình". */
  frameTypes?: Iterable<string>;
  onReport: (r: EventReport) => void;
  describeTarget?: (ev: ProfiledEvent) => string | undefined;
}

/** Trả về w nếu giữ mẫu này, 0 nếu bỏ. w < 1 được nâng lên 1. */
export function sampleWeight(w: number, random: () => number): number {
  if (w <= 0) return 0;
  const k = Math.round(Math.max(1, w));
  return random() * k < 1 ? k : 0;
}

interface Record_ {
  report: EventReport;
  lastEnd: number;
  scheduled: boolean;
}

export interface EventProfiler {
  /** Bọc một handler. Mọi handler bọc cùng một đối tượng sự kiện được gom vào một bản ghi. */
  wrap<E extends ProfiledEvent, R>(handler: (ev: E) => R): (ev: E) => R;
  /** Số sự kiện đang chờ báo cáo. */
  inFlight(): number;
}

export function createEventProfiler(opts: EventProfilerOptions): EventProfiler {
  const random = opts.random ?? Math.random;
  const frameTypes = new Set(opts.frameTypes ?? ['click', 'keydown', 'wheel', 'scroll']);
  const records = new WeakMap<object, Record_>();
  const decided = new WeakMap<object, number>();
  let open = 0;
  let frameBusy = false;
  let lastDoneAt = -Infinity;

  const weightOf = (ev: ProfiledEvent) => {
    let w = decided.get(ev);
    if (w === undefined) {
      w = ev.type in opts.weights ? sampleWeight(opts.weights[ev.type], random) : 0;
      decided.set(ev, w);
    }
    return w;
  };

  const schedule = (ev: ProfiledEvent, rec: Record_) => {
    rec.scheduled = true;
    opts.raf(() => {
      const frameAt = opts.now();
      rec.report.frameWait = Math.max(0, frameAt - rec.lastEnd);
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const t = opts.now();
        const r = rec.report;
        r.afterFrameWait = t - frameAt;
        r.total = t - r.eventStart;
        if (r.firstInFrame) {
          frameBusy = false;
          lastDoneAt = t;
        }
        records.delete(ev);
        open--;
        opts.onReport(r);
      };
      opts.raf(finish);
      opts.timeout(finish, 0);
    });
  };

  return {
    wrap(handler) {
      return (ev) => {
        const w = weightOf(ev);
        if (!w) return handler(ev);
        const start = opts.now();
        let rec = records.get(ev);
        if (!rec) {
          const ts = ev.timeStamp;
          const eventStart = ts != null && ts <= start ? ts : start;
          let firstInFrame = false;
          if (frameTypes.has(ev.type) && !frameBusy && lastDoneAt < eventStart) {
            frameBusy = true;
            firstInFrame = true;
          }
          rec = {
            report: {
              type: ev.type,
              weight: w,
              eventStart,
              mainThreadWait: Math.max(0, start - eventStart),
              handlersRuntime: 0,
              handlerCount: 0,
              frameWait: 0,
              afterFrameWait: 0,
              total: 0,
              firstInFrame,
              target: opts.describeTarget?.(ev),
            },
            lastEnd: start,
            scheduled: false,
          };
          records.set(ev, rec);
          open++;
        }
        try {
          return handler(ev);
        } finally {
          const end = opts.now();
          rec.report.handlersRuntime += end - start;
          rec.report.handlerCount++;
          rec.lastEnd = end;
          if (!rec.scheduled) schedule(ev, rec);
        }
      };
    },
    inFlight: () => open,
  };
}

/**
 * Xem `event.timeStamp` có cùng gốc với `performance.now()` không. Trình duyệt cũ dùng mốc epoch
 * (số rất lớn), trình duyệt mới dùng mốc đầu trang. Mẹo: tạo một sự kiện thử, nếu timeStamp của nó
 * không vượt quá `performance.now()` thì hai đồng hồ cùng gốc.
 */
export function sameClockAsPerformance(probeTimeStamp: number, perfNow: number): boolean {
  return probeTimeStamp > 0 && probeTimeStamp <= perfNow;
}

/** Mô tả đường đi từ gốc xuống phần tử, kiểu `:DIV#feed card > :A.like`, để biết sự kiện xảy ra ở đâu. */
export function describePath(el: { nodeName?: string; id?: string; className?: unknown; parentElement?: unknown } | null, max = 4): string {
  const parts: string[] = [];
  for (let n = el; n && parts.length < max; n = n.parentElement as typeof el) {
    const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).join('.') : '';
    parts.unshift(`:${n.nodeName ?? '?'}${n.id ? '#' + n.id : ''}${cls ? '.' + cls : ''}`);
  }
  return parts.join(' > ');
}
```

:::

## Đi qua code

- **Khoá bản ghi bằng `WeakMap` theo đối tượng sự kiện**, không gắn `id` lên sự kiện như bản gốc. Không đụng vào đối tượng của trình duyệt, và bản ghi tự được dọn khi sự kiện bị thu gom.
- **`decided`** là một `WeakMap` thứ hai lưu kết quả bốc thăm, thay cho `ev.__samplingWeights`. Sự kiện không được chọn vẫn chạy handler như thường.
- **`eventStart`** dùng `timeStamp` khi nó tồn tại và không lớn hơn `start`. `timeStamp` ở "tương lai" so với `now()` là dấu hiệu hai đồng hồ khác gốc, nên dùng `start`.
- **`schedule`** được gọi một lần cho mỗi sự kiện, sau handler đầu. `rec.lastEnd` cập nhật sau mỗi handler nên rAF đo từ handler cuối.
- **`finish`** có cờ `settled` chặn lần gọi thứ hai, giữ nguyên ý "rAF hoặc setTimeout, cái nào tới trước".
- **`frameBusy` và `lastDoneAt`** là `k` và `l` của bản gốc.
- **`sampleWeight`** giống bản gốc, trừ phần `__min` (tôi dùng 1).
- **`describePath`** thay cho `getParentClassesForEventProfiler`, giới hạn độ sâu để chuỗi không quá dài.

## Tại sao không làm cách khác?

- **Chỉ đo thời gian handler.** Bỏ sót đúng hai đoạn hay gây chậm nhất trong ứng dụng lớn: luồng chính đang bận việc khác, và layout sau khi handler sửa DOM.
- **Bọc từng handler và log riêng.** Một click nổi bọt qua năm handler sẽ thành năm bản ghi, mỗi cái thấy một phần. Gom theo sự kiện mới cho thời gian tương tác thật.
- **Đo bằng `MutationObserver` hay đợi `load`.** Không gắn được với một sự kiện cụ thể.
- **Log mọi sự kiện.** `mousemove` và `scroll` bắn hàng chục lần mỗi giây. Lấy mẫu theo loại với trọng số cho phép giữ log nhỏ mà vẫn ước lượng được tổng.

## Edge case và cạm bẫy

- **Tab nền.** rAF không chạy khi tab bị ẩn, setTimeout bị giới hạn. Bản ghi của sự kiện xảy ra ngay trước khi chuyển tab sẽ có thời gian chờ khung hình rất lớn. Nên lọc theo `document.visibilityState` hoặc cắt bản ghi quá dài.
- **Handler ném lỗi.** Bản viết lại vẫn cộng thời gian và lên lịch đo trong `finally`. Nếu không, một handler lỗi làm bản ghi kẹt mãi trong `inFlight`.
- **Sự kiện tổng hợp từ `dispatchEvent`.** `timeStamp` là lúc tạo đối tượng sự kiện, không phải lúc người dùng bấm. Demo dùng đúng điều này để giả lập luồng chính bận.
- **Lấy mẫu phải quyết định một lần cho mỗi sự kiện.** Nếu mỗi handler bốc thăm riêng, một sự kiện có thể bị đo nửa vời.
- **Trọng số không phải số nguyên.** Bản gốc làm tròn và nâng lên tối thiểu `__min`; trọng số 0.3 trở thành 1 (giữ hết).
- **Hai đồng hồ.** `performance.now()` ngừng tăng khi máy ngủ trên vài nền tảng, còn `Date.now()` thì nhảy theo giờ hệ thống. Đo khoảng ngắn thì dùng `performance.now()`.

## Dùng trong dự án

```ts
import { createEventProfiler } from './eventProfiler';

const profiler = createEventProfiler({
  now: () => performance.now(),
  raf: (cb) => requestAnimationFrame(cb),
  timeout: (cb, ms) => setTimeout(cb, ms),
  weights: { click: 1, keydown: 1, input: 10 },
  onReport: (r) => {
    if (document.visibilityState !== 'visible' || r.total > 10_000) return;
    navigator.sendBeacon('/rum', JSON.stringify(r));
  },
});

// Bọc tại chỗ đăng ký, ví dụ trong hàm addListener chung của dự án.
export function on<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) {
  const wrapped = profiler.wrap(fn);
  el.addEventListener(type, wrapped);
  return () => el.removeEventListener(type, wrapped);
}
```

Nếu chỉ cần con số tổng cho trình duyệt hiện đại, hãy dùng `PerformanceObserver` với `type: 'event'` (xem phần cuối). Cách bọc handler có ích khi muốn biết **handler nào** của **thành phần nào** tốn thời gian, điều mà Event Timing không nói.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createEventProfiler, sampleWeight, type EventReport } from './eventProfiler';

test('ba đoạn độ trễ, hai handler cùng sự kiện', () => {
  let t = 0;
  const rafs: Array<() => void> = [];
  const timers: Array<() => void> = [];
  const out: EventReport[] = [];
  const p = createEventProfiler({
    now: () => t,
    raf: (c) => rafs.push(c),
    timeout: (c) => timers.push(c),
    weights: { click: 1 },
    onReport: (r) => out.push(r),
  });
  const a = p.wrap(() => (t += 30));
  const b = p.wrap(() => (t += 20));
  const ev = { type: 'click', timeStamp: 100 };
  t = 140;
  a(ev);
  b(ev);
  t = 205;
  rafs.shift()!();
  t = 215;
  timers.shift()!();
  rafs.shift()!();
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ mainThreadWait: 40, handlersRuntime: 50, handlerCount: 2, frameWait: 15, afterFrameWait: 10, total: 115 });
});

test('lấy mẫu: giữ với xác suất 1/w, ghi trọng số w', () => {
  expect(sampleWeight(10, () => 0.05)).toBe(10);
  expect(sampleWeight(10, () => 0.2)).toBe(0);
  expect(sampleWeight(0, () => 0)).toBe(0);
});
```

:::

## So với thư viện và chuẩn web

- **Event Timing API** (`PerformanceObserver` với `type: 'event'`, `durationThreshold`) cho mỗi sự kiện `startTime` (bằng `timeStamp`), `processingStart`, `processingEnd` và `duration` tính tới khung hình được vẽ, kèm `interactionId`. Đây là nguồn của INP.
- **Thư viện `web-vitals`** có bản "attribution" chia INP thành `inputDelay`, `processingDuration`, `presentationDelay`, cùng phần tử đích, đúng ba đoạn ở trên.
- **Long Animation Frames API** (`long-animation-frame`) cho biết script nào chiếm khung hình dài, bổ sung cho phần "luồng chính đang bận việc gì".
- **`scheduler.yield()`** và chia nhỏ tác vụ là cách sửa phổ biến khi đoạn chờ luồng chính lớn.
- Trong series: [#40](/blogs/facebook-qpl-send-rtt) (QPL và thời gian khứ hồi), [#19](/blogs/facebook-visual-completion) (đo lúc trang vẽ xong), [#166](/blogs/facebook-perf-scenario-triggers) (kịch bản đo hiệu năng theo trigger), [#66](/blogs/facebook-seeded-prng-sampling) (lấy mẫu bằng PRNG có seed).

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
- **#171 Đo độ trễ một cú click tới khung hình kế tiếp** (bài này)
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




