---
title: 'Học từ Facebook #130: Một suất tải cho cả trang, video nào được tải trước?'
description: 'Bảng tin có năm video tự phát, mỗi video muốn tải đoạn kế tiếp. Trình phát của Facebook cho tất cả xếp chung một hàng đợi ưu tiên theo loại media, chạy từng tác vụ một, và cho video đang phát mà sắp hết buffer chen ngang, huỷ tác vụ đang chạy. Bài này đi qua hàng đợi chia xô có làm tròn, bộ lập lịch tuần tự có thời hạn, cách tính ưu tiên bằng tổng điểm, và một lỗi khiến chiến lược buffer luôn trả về 1.'
date: '2026-12-13T22:20'
series: facebook
seriesOrder: 130
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-download-priority-queue.png
tags: ['facebook', 'video', 'scheduling', 'priority-queue', 'network']
---

Cuộn bảng tin Facebook, bạn có thể đi qua năm video trong mười giây. Video đầu đang phát, video thứ hai vừa lọt vào màn hình và muốn tải trước vài giây để khi tới lượt thì phát ngay, ba video bên dưới cũng đã khởi tạo trình phát. Nếu mỗi trình phát tự tải độc lập, năm luồng tải chia nhau một đường truyền 3G, và video **đang được xem** chỉ nhận một phần năm băng thông.

Trình phát Oz của Facebook giải bằng một ý đơn giản: mọi trình phát trên trang dùng **chung một hàng đợi** cho mỗi loại media, và hàng đợi chỉ chạy **một tác vụ tải mỗi lúc**. Thứ tự do ưu tiên quyết định, và một tác vụ đủ khẩn cấp được chen ngang, huỷ tác vụ đang chạy.

> [!TIP]
> **Tóm tắt**
> - **Một hàng cho mỗi loại media.** Khoá là phần đầu của MIME type (`video`, `audio`), nên mọi trình phát trên trang tranh nhau cùng một suất tải video.
> - **Hàng đợi chia xô** theo ưu tiên giảm dần, trong mỗi xô vào trước ra trước. Ưu tiên được làm tròn 2 chữ số để các số gần nhau rơi vào cùng xô.
> - **Chạy tuần tự, chen ngang khi khẩn cấp.** Ưu tiên chạm mức tối đa (2) thì được chạy ngay; tác vụ đang chạy bị huỷ và **không** được xếp lại.
> - **Ưu tiên là tổng điểm**: đang phát được 1, còn dưới 6 giây buffer được 1. Video đang phát mà sắp hết buffer có đúng 2.
> - **Một lỗi**: chiến lược buffer không bao giờ lưu nguồn dữ liệu, nên luôn trả về 1. Mọi video đang phát đều "khẩn cấp". Bản build mới hơn sửa sau một cờ cấu hình.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/download-queue" title="Demo download-queue" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/download-queue" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/downloadPriorityQueue.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/downloadPriorityQueue.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Bốn mảnh, nằm trong `15.js` và `21.js`:

- `oz-player/scheduling/OzRoundRobinPriorityTaskQueue`: hàng đợi ưu tiên chia xô.
- `oz-player/scheduling/OzSequentialTaskScheduler`: chạy từng tác vụ một, có thời hạn.
- `oz-player/networks/OzStreamingTaskQueueProvider`: giữ một cặp hàng đợi và bộ lập lịch cho mỗi khoá, ở cấp module, nên dùng chung cho cả trang.
- `OzPriorityCalculator` cùng các chiến lược `OzPlayingStatePriorityStrategy`, `OzBufferAheadPriorityStrategy`: tính ưu tiên cho từng trình phát.

Provider chỉ vài dòng:

```js
const queues = new Map(), schedulers = new Map();
const MAX_PRIORITY = 2, DIGITS = 2, TIMEOUT = 60_000;

function getQueue(key) {
  let q = queues.get(key);
  if (!q) {
    q = new RoundRobinPriorityTaskQueue(MAX_PRIORITY, DIGITS);
    const s = new SequentialTaskScheduler(q, { taskTimeout: TIMEOUT });
    queues.set(key, q); schedulers.set(key, s);
    s.start();
  }
  return q;
}
```

Khoá được lấy từ MIME type của luồng: `video/mp4` cho khoá `video`, `audio/mp4` cho khoá `audio`. Vì vậy âm thanh và hình của cùng một video không tranh nhau (hai hàng riêng), nhưng hình của năm video thì có.

Hàng đợi này còn được dùng ở chỗ khác: `OzBandwidthEstimator` đọc `getQueue('video').getLength()` để trừ bớt băng thông ước lượng khi có nhiều video đang chờ tải (hệ số phạt mặc định là 0, tức là tắt, bật được qua cấu hình). Ước lượng băng thông là chủ đề của bài [#58](/blogs/facebook-bandwidth-ewma-estimator).

## Bên trong: hàng đợi chia xô

Mảng `buckets` giữ các xô `{ priority, queue }` xếp theo ưu tiên giảm dần. Thêm một tác vụ:

1. Làm tròn ưu tiên: `parseFloat(p.toFixed(2))`.
2. Nếu tác vụ đã ở đúng mức đó thì không làm gì, giữ chỗ cũ trong hàng.
3. Nếu đang ở mức khác thì gỡ khỏi xô cũ.
4. Tìm xô đầu tiên có ưu tiên nhỏ hơn hoặc bằng; nếu chưa có xô đúng mức thì chèn xô mới vào đó.
5. Đẩy vào cuối xô, rồi báo cho bộ lập lịch: `'immediate'` nếu ưu tiên từ 2 trở lên, `'normal'` nếu không.

Lấy ra thì duyệt xô từ cao xuống, lấy phần tử đầu của xô đầu tiên không rỗng.

Làm tròn có mục đích. Nếu ưu tiên được tính từ số thực (khoảng cách tới viewport chẳng hạn), 1,0003 và 1,0001 sẽ thành hai xô, và tác vụ đến sau lại được chạy trước chỉ vì một sai số nhỏ. Làm tròn gom chúng vào một xô, nơi thứ tự đến được giữ.

Tên module có chữ "RoundRobin" nhưng hành vi là **ưu tiên tuyệt đối**: xô thấp chỉ được phục vụ khi mọi xô cao hơn đã rỗng. Không có cơ chế luân phiên hay chống đói nào. Có lẽ tên này còn sót từ một phiên bản trước.

Mỗi tác vụ có một promise riêng mà người thêm vào nhận được. Hàng đợi tạo nó bằng cách **bọc lại** hàm `run` của tác vụ:

```js
const original = task.run;
task.run = () => original.call(task).then(
  (v) => { this.remove(task); deferred.resolve(v); return v; },
  (e) => { this.remove(task); deferred.reject(e); throw e; },
);
```

Promise được nhớ trong một Map. Có một chi tiết lạ: khi đổi ưu tiên, `enqueue` gọi `remove`, và `remove` xoá luôn promise khỏi Map. Lần đổi ưu tiên kế tiếp không thấy promise cũ nên tạo promise mới và bọc `run` thêm một lớp nữa. Người gọi cũ vẫn nhận kết quả (lớp bọc mới gọi lớp bọc cũ), nhưng mỗi hai lần đổi ưu tiên lại thêm một lớp bọc. Không sai, chỉ thừa.

## Bên trong: bộ lập lịch tuần tự

```js
tryRun(task, kind) {
  if (this.current && kind !== 'immediate') return false;   // đang bận và không khẩn cấp: chờ
  if (this.current) this.current.cancel();                   // khẩn cấp: huỷ cái đang chạy
  let p = task.run().catch(() => {});
  if (this.timeout > 0) p = Promise.race([p, sleep(this.timeout)]);
  this.inFlight++;
  this.current = task;
  p.then(() => {
    this.inFlight--;
    if (this.current === task) this.current = null;
    if (this.inFlight === 0) {
      const next = this.queue.dequeue();
      if (next) this.tryRun(next, 'immediate');
    }
  });
  return true;
}
```

Bộ lập lịch nghe hàng đợi qua `setOnTaskUpdated`. Mỗi khi một tác vụ được thêm hay đổi ưu tiên, nó thử chạy tác vụ đó ngay; nếu chạy được thì gỡ tác vụ khỏi hàng.

Bốn điểm đáng để ý:

- **Bận thì chỉ tác vụ khẩn cấp mới vào.** Tác vụ thường cứ nằm trong hàng tới khi suất tải rảnh.
- **Tác vụ bị chen ngang bị huỷ và không quay lại hàng.** Chủ của nó (luồng tải của trình phát) thấy promise bị từ chối và phải tự xin lại. Điều này giữ hàng đợi đơn giản: nó không phải đoán tác vụ bị huỷ còn cần hay không.
- **Chỉ lấy tác vụ kế khi không còn gì đang bay.** `inFlight` đếm cả tác vụ vừa bị huỷ: nếu việc huỷ mất một nhịp mới xong, bộ lập lịch chờ cho nó xong rồi mới mở suất mới.
- **Thời hạn 60 giây chỉ là thôi chờ.** `Promise.race` cho phép bộ lập lịch đi tiếp khi tác vụ treo, nhưng không huỷ tác vụ đó. Nó vẫn chạy ngầm và vẫn ăn băng thông.

## Bên trong: ưu tiên là tổng điểm

Mỗi trình phát có một `OzPriorityCalculator` cộng điểm của các chiến lược đang bật:

| Chiến lược | Điểm |
| --- | --- |
| `playing_state` | 1 nếu video đang phát, 0 nếu không |
| `buffer_ahead` | 1 nếu buffer phía trước dưới 6 giây, 0 nếu đủ |
| `position_to_viewport` (bản build mới) | 0 cho video trên cùng đang thấy, −1, −2… cho các video bên dưới, −Infinity khi ra khỏi vùng theo dõi |

Video đang phát mà sắp hết buffer có 1 + 1 = 2, đúng bằng mức tối đa, nên được chen ngang. Video đang phát mà buffer dồi dào có 1, xếp hàng bình thường. Video chưa phát có 0 hoặc 1 tuỳ buffer.

Các chiến lược phát sự kiện `state_changed` khi điều kiện đổi (`play`, `pause`, `playing`; `progress` và `timeupdate` qua throttle 1 giây), và trình quản lý tác vụ của luồng tải đẩy ưu tiên mới vào hàng bằng `updatePriority`. Một tác vụ đang nằm trong hàng có thể được nâng lên 2 giữa chừng và chen ngang ngay lúc đó.

Chiến lược vị trí chỉ có ở bản build mới (`26.VideoPlayer/all.js`) và chỉ được bật khi cấu hình `pixels_below_viewport_to_observe` lớn hơn 0 (mặc định 0). Nó dùng một `IntersectionObserver` chung với `rootMargin` mở rộng xuống dưới, xếp hạng các video có mép trên nằm dưới mép trên viewport hoặc còn hiện hơn một nửa, theo vị trí trên trang.

## Bên trong: chiến lược buffer luôn trả về 1

Trong `21.js`, `OzBufferAheadPriorityStrategy` cần trạng thái SourceBuffer để đo buffer. Trình phát truyền nó vào qua `setSourceBufferState`. Viết lại cho dễ đọc:

```js
setSourceBufferState(state) {
  if (this.sourceBufferState) return;
  this.subscriptions.add(state.addEventListener('buffer_updated', throttle(this.emitChanged, 1000)));
  // thiếu: this.sourceBufferState = state;
}
getPriority() {
  const state = this.sourceBufferState;
  if (!state) return 1;                         // chưa biết thì coi như thiếu buffer
  const ahead = bufferAheadFromCurrentTime(this.video.getCurrentTime(), state.getBufferedRanges());
  return ahead >= 6 ? 0 : 1;
}
```

Dòng gán bị thiếu. `sourceBufferState` không bao giờ được đặt, nên `getPriority` luôn rơi vào nhánh "chưa biết" và trả về 1; mỗi lần gọi `setSourceBufferState` còn thêm một subscription mới vì phép kiểm tra đầu hàm không bao giờ đúng.

Hệ quả: mọi video đang phát có ưu tiên 2, tức là **mọi** yêu cầu tải của video đang phát đều chen ngang, kể cả khi nó đã có 30 giây buffer. Trên bảng tin chỉ có một video phát tiếng nên chuyện này ít khi lộ ra: video đang xem luôn thắng, và đó cũng là điều Facebook muốn. Nhưng khi hai video cùng phát (hai video tự phát không tiếng cùng hiện trên màn hình), cả hai đều 2 và cứ thế huỷ tác vụ của nhau.

Bản build mới hơn (`26.VideoPlayer/all.js`) thêm đúng dòng gán đó, đặt sau cờ cấu hình `fix_buffer_ahead_priority_strategy`, mặc định bật. Đây là cách Facebook hay sửa lỗi trong trình phát: đặt bản sửa sau một cờ để tắt được nếu hành vi mới gây hại.

## Viết lại

::: spoiler `src/lib/downloadPriorityQueue.ts`: hàng đợi chia xô, bộ lập lịch, các chiến lược ưu tiên

```ts
/**
 * Hàng đợi ưu tiên + bộ lập lịch chạy tuần tự, để nhiều video trên cùng một
 * trang tranh nhau một "suất tải". Video đang phát và sắp hết buffer giành
 * suất ngay (huỷ tác vụ đang chạy), các video khác xếp hàng.
 *
 * Viết lại từ ý tưởng của OzRoundRobinPriorityTaskQueue,
 * OzSequentialTaskScheduler, OzStreamingTaskQueueProvider và
 * OzPriorityCalculator trong player Oz của Facebook.
 */

export interface Task {
  readonly id: string;
  run(): Promise<unknown>;
  cancel(): void;
}

export type UpdateKind = 'immediate' | 'normal';

interface Bucket<T> {
  priority: number;
  queue: T[];
}

interface Deferred {
  promise: Promise<unknown>;
  resolve(v: unknown): void;
  reject(e: unknown): void;
}

function deferred(): Deferred {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // người gọi có thể bỏ qua promise; đừng để nó thành unhandled rejection
  promise.catch(() => {});
  return { promise, resolve, reject };
}

/**
 * Các "xô" ưu tiên xếp giảm dần, trong mỗi xô vào trước ra trước.
 * Tên gốc có chữ RoundRobin nhưng hành vi là ưu tiên tuyệt đối.
 */
export class PriorityTaskQueue<T extends Task> {
  private buckets: Bucket<T>[] = [];
  private priorities = new Map<T, number>();
  private promises = new Map<T, Deferred>();
  private wrapped = new WeakSet<T>();
  private onUpdated: (task: T, kind: UpdateKind) => void = () => {};
  readonly maxPriority: number;
  readonly digits: number;

  constructor(maxPriority: number, digits = -1) {
    this.maxPriority = maxPriority;
    this.digits = digits;
  }

  /** Làm tròn để 1.004 và 1.001 rơi vào cùng xô, giữ đúng thứ tự đến. */
  round(p: number): number {
    return this.digits >= 0 && Number.isFinite(p) ? Number.parseFloat(p.toFixed(this.digits)) : p;
  }

  enqueue(task: T, priority: number): Promise<unknown> {
    const p = this.round(priority);
    const promise = this.promiseFor(task);
    if (this.priorities.get(task) === p) return promise; // cùng ưu tiên: giữ nguyên chỗ
    this.detach(task);
    const at = this.indexFor(p);
    let bucket = this.buckets[at];
    if (!bucket || bucket.priority !== p) {
      bucket = { priority: p, queue: [] };
      this.buckets.splice(at, 0, bucket);
    }
    this.priorities.set(task, p);
    bucket.queue.push(task);
    this.onUpdated(task, p >= this.maxPriority ? 'immediate' : 'normal');
    return promise;
  }

  /** Chỉ đổi ưu tiên khi tác vụ còn trong hàng (chưa bị lấy ra chạy). */
  updatePriority(task: T, priority: number): void {
    if (this.priorities.has(task)) this.enqueue(task, priority);
  }

  dequeue(): T | null {
    for (const b of this.buckets) {
      const t = b.queue.shift();
      if (t) {
        this.priorities.delete(t);
        return t;
      }
    }
    return null;
  }

  /**
   * Bỏ khỏi hàng. Promise của tác vụ vẫn giữ tới khi run() xong, vì bộ lập
   * lịch gọi remove() ngay sau khi chạy một tác vụ chen ngang.
   */
  remove(task: T): void {
    this.detach(task);
  }

  highestPriority(): number {
    const b = this.buckets.find((x) => x.queue.length);
    return b ? b.priority : -Infinity;
  }

  get length(): number {
    return this.priorities.size;
  }

  snapshot(): { priority: number; ids: string[] }[] {
    return this.buckets.filter((b) => b.queue.length).map((b) => ({ priority: b.priority, ids: b.queue.map((t) => t.id) }));
  }

  setOnTaskUpdated(fn: (task: T, kind: UpdateKind) => void) {
    this.onUpdated = fn;
  }

  clearOnTaskUpdated() {
    this.onUpdated = () => {};
  }

  private detach(task: T) {
    const p = this.priorities.get(task);
    if (p === undefined) return;
    const b = this.buckets[this.indexFor(p)];
    if (b) {
      const i = b.queue.indexOf(task);
      if (i > -1) b.queue.splice(i, 1);
    }
    this.priorities.delete(task);
  }

  private indexFor(p: number): number {
    let i = 0;
    while (i < this.buckets.length && p < this.buckets[i].priority) i++;
    return i;
  }

  /**
   * Một promise cho mỗi tác vụ, ổn định qua mọi lần đổi ưu tiên, chỉ bị xoá
   * khi run() xong. Bản gốc xoá promise khi đổi ưu tiên rồi bọc run() thêm
   * một lớp ở lần đổi sau; ở đây chỉ bọc một lần.
   */
  private promiseFor(task: T): Promise<unknown> {
    let d = this.promises.get(task);
    if (d) return d.promise;
    d = deferred();
    this.promises.set(task, d);
    if (!this.wrapped.has(task)) {
      this.wrapped.add(task);
      const original = task.run.bind(task);
      (task as { run: () => Promise<unknown> }).run = () =>
        original().then(
          (v) => {
            const cur = this.promises.get(task);
            this.promises.delete(task);
            this.detach(task);
            cur?.resolve(v);
            return v;
          },
          (e) => {
            const cur = this.promises.get(task);
            this.promises.delete(task);
            this.detach(task);
            cur?.reject(e);
            throw e;
          },
        );
    }
    return d.promise;
  }
}

export interface SchedulerOptions {
  /** Hết giờ thì thôi chờ và chạy tác vụ kế tiếp; 0 là không giới hạn. */
  taskTimeout?: number;
  /** Bản gốc chỉ thôi chờ, tác vụ quá giờ vẫn chạy ngầm. Bật để huỷ nó. */
  cancelOnTimeout?: boolean;
  onEvent?: (e: SchedulerEvent) => void;
}

export type SchedulerEvent =
  | { type: 'start'; id: string; reason: 'idle' | 'preempt' | 'next' }
  | { type: 'preempt'; id: string; by: string }
  | { type: 'done'; id: string }
  | { type: 'timeout'; id: string };

/** Chạy đúng một tác vụ mỗi lúc; tác vụ "immediate" chen ngang và huỷ tác vụ đang chạy. */
export class SequentialScheduler<T extends Task> {
  private current: T | null = null;
  private inFlight = 0;
  private queue: PriorityTaskQueue<T>;
  private opts: SchedulerOptions;

  constructor(queue: PriorityTaskQueue<T>, opts: SchedulerOptions = {}) {
    this.queue = queue;
    this.opts = opts;
  }

  get running(): T | null {
    return this.current;
  }

  start() {
    this.queue.setOnTaskUpdated((task, kind) => {
      if (this.tryRun(task, kind)) this.queue.remove(task);
    });
    const next = this.queue.dequeue();
    if (next) this.tryRun(next, 'immediate', 'idle');
  }

  destroy() {
    this.current?.cancel();
    this.queue.clearOnTaskUpdated();
  }

  private tryRun(task: T, kind: UpdateKind, reason?: 'idle' | 'next'): boolean {
    if (this.current && kind !== 'immediate') return false;
    const prev = this.current;
    if (prev) {
      // tác vụ bị chen ngang bị huỷ, không quay lại hàng: chủ của nó phải tự xin lại
      this.opts.onEvent?.({ type: 'preempt', id: prev.id, by: task.id });
      prev.cancel();
    }
    let p: Promise<unknown> = task.run().catch(() => {});
    const timeout = this.opts.taskTimeout ?? 0;
    if (timeout > 0) {
      p = Promise.race([
        p,
        new Promise((res) =>
          setTimeout(() => {
            if (this.current === task) {
              this.opts.onEvent?.({ type: 'timeout', id: task.id });
              if (this.opts.cancelOnTimeout) task.cancel();
            }
            res(undefined);
          }, timeout),
        ),
      ]);
    }
    this.inFlight++;
    this.current = task;
    this.opts.onEvent?.({ type: 'start', id: task.id, reason: reason ?? (prev ? 'preempt' : 'idle') });
    p.then(() => {
      this.inFlight--;
      if (this.current === task) {
        this.current = null;
        this.opts.onEvent?.({ type: 'done', id: task.id });
      }
      // chỉ lấy tác vụ kế khi không còn gì đang bay (kể cả tác vụ vừa bị huỷ)
      if (this.inFlight === 0) {
        const next = this.queue.dequeue();
        if (next) this.tryRun(next, 'immediate', 'next');
      }
    });
    return true;
  }
}

/** Một hàng + một bộ lập lịch cho mỗi khoá (FB dùng loại media: "video", "audio"). */
export function createQueueProvider<T extends Task>(maxPriority = 2, digits = 2, opts: SchedulerOptions = { taskTimeout: 60_000 }) {
  const queues = new Map<string, PriorityTaskQueue<T>>();
  const schedulers = new Map<string, SequentialScheduler<T>>();
  return {
    getQueue(key: string): PriorityTaskQueue<T> {
      let q = queues.get(key);
      if (!q) {
        q = new PriorityTaskQueue<T>(maxPriority, digits);
        const s = new SequentialScheduler(q, opts);
        queues.set(key, q);
        schedulers.set(key, s);
        s.start();
      }
      return q;
    },
    scheduler(key: string) {
      return schedulers.get(key) ?? null;
    },
  };
}

/** Ưu tiên = tổng điểm các chiến lược đang bật. */
export interface PriorityStrategy {
  name: string;
  active: boolean;
  priority(): number;
}

export function computePriority(strategies: PriorityStrategy[]): number {
  return strategies.reduce((sum, s) => sum + (s.active ? s.priority() : 0), 0);
}

/** 1 nếu đang phát. */
export const playingStrategy = (isPlaying: () => boolean): PriorityStrategy => ({
  name: 'playing_state',
  active: true,
  priority: () => (isPlaying() ? 1 : 0),
});

/** 1 nếu buffer phía trước dưới `target` giây (FB: 6 giây). */
export const bufferAheadStrategy = (bufferAhead: () => number | null, target = 6): PriorityStrategy => ({
  name: 'buffer_ahead',
  active: true,
  // chưa biết buffer (null) thì coi như thiếu, giống bản gốc
  priority: () => {
    const b = bufferAhead();
    return b == null || b < target ? 1 : 0;
  },
});

/**
 * Xếp hạng theo vị trí trên trang: video trên cùng đang thấy được 0, video kế
 * -1, ... Video ngoài vùng theo dõi: -Infinity, hoặc -penalty nếu dùng phạt cố định.
 */
export const viewportStrategy = (indexFromTop: () => number, staticPenalty = 0): PriorityStrategy => ({
  name: 'position_to_viewport',
  active: true,
  priority: () => {
    const i = indexFromTop();
    if (staticPenalty > 0) return i === -1 ? -staticPenalty : 0;
    return i === -1 ? -Infinity : -i;
  },
});

export interface Box {
  id: string;
  y: number;
  height: number;
}

/**
 * Thứ hạng từ trên xuống của các video đang được theo dõi: tính video nào có
 * mép trên nằm dưới mép trên viewport, hoặc còn hiện hơn `minVisible` phần.
 */
export function rankFromTop(id: string, boxes: Box[], scrollY: number, minVisible = 0.5): number {
  const ranked = boxes
    .filter((b) => {
      const top = b.y - scrollY;
      return top >= 0 || (b.height + top) / b.height > minVisible;
    })
    .sort((a, b) => a.y - b.y);
  return ranked.findIndex((b) => b.id === id);
}
```

:::

## Đi qua code

- **`PriorityTaskQueue.enqueue`** làm đúng năm bước ở trên. Khác bản gốc: promise chỉ bị xoá khi tác vụ chạy xong, không xoá khi gỡ khỏi hàng, và `run` chỉ được bọc một lần (đánh dấu bằng `WeakSet`).
- **`remove`** gỡ khỏi xô nhưng giữ promise. Bộ lập lịch gọi `remove` ngay sau khi bắt đầu một tác vụ chen ngang; nếu xoá promise lúc đó, người đã `await` nó sẽ chờ mãi. Lỗi này có trong bản viết lại đầu tiên của tôi, và test chen ngang bắt được.
- **`SequentialScheduler`** giữ nguyên luật của bản gốc, thêm `onEvent` để demo vẽ dòng thời gian và `cancelOnTimeout` cho ai muốn huỷ tác vụ quá giờ thay vì để nó chạy ngầm.
- **`createQueueProvider`** trả về một đối tượng thay vì Map ở cấp module, để test và demo có hàng đợi riêng.
- **`computePriority`** cộng điểm các chiến lược đang bật. **`bufferAheadStrategy`** trả 1 khi buffer là `null` (chưa biết), giữ đúng ngữ nghĩa bản gốc nhưng nhận một hàm đọc buffer nên không có lỗi quên gán.
- **`rankFromTop`** là phần xếp hạng của chiến lược vị trí, tách khỏi `IntersectionObserver` để test bằng toạ độ.

## Tại sao không làm cách khác?

**Để trình duyệt chia băng thông.** Trình duyệt mở tối đa 6 kết nối HTTP/1.1 mỗi domain và chia đều; với HTTP/2 nó ghép mọi luồng vào một kết nối và có trọng số ưu tiên, nhưng trang web gần như không điều khiển được trọng số đó. Thuộc tính `fetchpriority` (`high`, `low`, `auto`) chỉ là gợi ý thô. Hàng đợi tự quản lý cho phép Facebook nói chính xác "video này trước, rồi mới tới video kia".

**Cho phép chạy song song N tác vụ.** Hai luồng song song vẫn tận dụng đường truyền tốt hơn một luồng trên mạng có độ trễ cao. Facebook chọn một luồng cho mỗi loại media, nhưng vì video và audio có hai hàng riêng, thực tế có tới hai yêu cầu cùng lúc.

**Xếp lại tác vụ bị chen ngang.** Hàng đợi có thể tự đưa tác vụ bị huỷ trở lại xô của nó. Facebook để luồng tải tự xin lại vì chỉ nó biết đoạn video đó còn cần không: người dùng có thể đã cuộn qua, hoặc trình phát đã đổi chất lượng.

**Hàng đợi ưu tiên bằng heap.** Một binary heap có thêm và lấy ra O(log n). Với vài chục tác vụ, mảng xô và `splice` đơn giản hơn, giữ được thứ tự đến trong cùng mức mà heap không tự đảm bảo.

## Edge case và cạm bẫy

- **Hai tác vụ cùng khẩn cấp thì huỷ nhau mãi.** Nếu hai video đều ở mức 2 và mỗi lần bị huỷ lại xin ngay, không tác vụ nào xong. Trong một test của tôi, hai tác vụ cùng mức 2 tự xin lại ngay sau khi bị huỷ: 48 lần chen ngang, 0 tác vụ hoàn tất. Demo có công tắc bật lại lỗi buffer để thấy hai video đang phát giành nhau suất tải. Chống đói cần một luật thêm, ví dụ không chen ngang tác vụ đã chạy quá 80%, hoặc không cho tác vụ khẩn cấp chen ngang một tác vụ khẩn cấp khác.
- **Huỷ phải thật sự dừng tải.** `cancel()` của tác vụ cần gọi `AbortController.abort()` cho `fetch`. Nếu chỉ đánh dấu "đã huỷ" mà để yêu cầu tiếp tục, chen ngang chẳng giải phóng băng thông nào.
- **Thời hạn không huỷ.** Tác vụ treo 60 giây vẫn chạy sau khi bộ lập lịch đi tiếp, nên giờ có hai yêu cầu song song. Bật `cancelOnTimeout` trong bản viết lại nếu tác vụ của bạn huỷ được an toàn.
- **Ưu tiên `-Infinity` và làm tròn.** `(-Infinity).toFixed(2)` cho chuỗi `"-Infinity"`, và `parseFloat` đọc lại được, nên bản gốc vẫn đúng. Bản viết lại bỏ qua làm tròn với số không hữu hạn cho rõ ý.
- **Hàng ở cấp module sống mãi.** Provider của Facebook không bao giờ xoá hàng đợi; với một ứng dụng trang đơn thì không sao vì chỉ có vài khoá. Đừng dùng khoá động (theo URL chẳng hạn) với thiết kế này.

## Dùng trong dự án

```ts
const provider = createQueueProvider<ChunkTask>(2, 2, { taskTimeout: 30_000, cancelOnTimeout: true });

class ChunkTask implements Task {
  private ctrl = new AbortController();
  constructor(readonly id: string, private url: string, private onData: (b: ArrayBuffer) => void) {}
  async run() {
    const res = await fetch(this.url, { signal: this.ctrl.signal });
    this.onData(await res.arrayBuffer());
  }
  cancel() {
    this.ctrl.abort();
  }
}

function requestNextChunk(player: Player) {
  const task = new ChunkTask(`${player.id}:${player.nextSegment}`, player.segmentUrl(), (b) => player.append(b));
  const priority = computePriority([
    playingStrategy(() => !player.video.paused),
    bufferAheadStrategy(() => player.bufferAhead()),
  ]);
  provider
    .getQueue(player.mimeType.split('/')[0])
    .enqueue(task, priority)
    .catch(() => setTimeout(() => requestNextChunk(player), 200));   // bị chen ngang: xin lại
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { PriorityTaskQueue, SequentialScheduler, type Task } from './downloadPriorityQueue';

function task(id: string, log: string[], ms = 10): Task {
  let timer: ReturnType<typeof setTimeout>;
  let fail: (e: unknown) => void;
  return {
    id,
    run: () => new Promise((res, rej) => { log.push(`run ${id}`); fail = rej; timer = setTimeout(() => { log.push(`end ${id}`); res(id); }, ms); }),
    cancel: () => { clearTimeout(timer); log.push(`cancel ${id}`); fail(new Error('cancel')); },
  };
}

describe('download queue', () => {
  it('xô giảm dần, cùng xô thì vào trước ra trước, làm tròn 2 chữ số', () => {
    const q = new PriorityTaskQueue<Task>(2, 2);
    const log: string[] = [];
    q.enqueue(task('a', log), 1.001);
    q.enqueue(task('b', log), 0);
    q.enqueue(task('c', log), 1.004);
    expect(q.snapshot()).toEqual([{ priority: 1, ids: ['a', 'c'] }, { priority: 0, ids: ['b'] }]);
  });

  it('tác vụ khẩn cấp chen ngang, tác vụ bị huỷ không quay lại hàng', async () => {
    const q = new PriorityTaskQueue<Task>(2, 2);
    const log: string[] = [];
    new SequentialScheduler(q).start();
    q.enqueue(task('t1', log, 30), 1);
    q.enqueue(task('t2', log), 1);
    const urgent = q.enqueue(task('t3', log), 2);
    await expect(urgent).resolves.toBe('t3');
    await new Promise((r) => setTimeout(r, 50));
    expect(log).toEqual(['run t1', 'cancel t1', 'run t3', 'end t3', 'run t2', 'end t2']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`fetchpriority` và Priority Hints**: gợi ý ưu tiên cho một yêu cầu, không có chen ngang hay hàng đợi.
- **`scheduler.postTask()`** (Prioritized Task Scheduling API) có ba mức `user-blocking`, `user-visible`, `background` và `TaskController` để đổi ưu tiên hoặc huỷ. Nó lập lịch việc trên luồng chính, không phải yêu cầu mạng, nhưng mô hình rất giống: ưu tiên đổi được khi tác vụ còn chờ.
- **`p-queue`** trên npm có `concurrency` và `priority` cho từng tác vụ, không có chen ngang.
- **Shaka Player và hls.js** quản lý tải trong phạm vi một trình phát. Bài toán nhiều trình phát chung một trang thường phải tự giải, như ở đây.
- Liên quan trong series: [#57](/blogs/facebook-video-command-queue) (hàng đợi lệnh và stream sắp lại chunk), [#108](/blogs/facebook-audio-manager-one-sound) (nhiều video, chỉ một tiếng), [#113](/blogs/facebook-video-autoplay-rules) (video nào được tự phát).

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
- **#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video** (bài này)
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




