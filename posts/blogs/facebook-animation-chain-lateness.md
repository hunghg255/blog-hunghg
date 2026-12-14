---
title: 'Học từ Facebook #188: Chuỗi hoạt ảnh không bị trôi, hẹn giờ kết thúc khi tab ẩn và cuộn tay giành quyền'
description: 'Module Animation đời cũ của facebook.com chạy mọi hoạt ảnh trong một danh sách chung, nhưng phần đáng học nằm ở chỗ khác: hoạt ảnh bắt đầu trong callback xong của hoạt ảnh trước tự lùi mốc bắt đầu bằng độ trễ của khung hình, nên chuỗi mười bước không cộng dồn trễ. Thêm một hẹn giờ kết thúc để giá trị cuối vẫn được ghi khi tab ẩn, checkpoint để nối bước chồng lên nhau, và hoạt ảnh cuộn tự nhường khi người dùng lăn chuột. Bài này đọc Animation, StepperAnimation và viết lại.'
date: '2026-12-14T08:00'
series: facebook
seriesOrder: 188
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-animation-chain-lateness.png
tags: ['facebook', 'animation', 'requestanimationframe', 'timers', 'javascript']
---

Có một kiểu hoạt ảnh trông vô hại: mười bước nối nhau, bước sau bắt đầu khi bước trước xong. Mỗi bước 100 ms, tổng đáng lẽ là 1 giây. Đo thì ra 1,1 hay 1,2 giây, tuỳ máy. Lý do là "xong" được phát hiện ở khung hình đầu tiên sau mốc kết thúc, tức muộn vài mili giây, và bước sau lại lấy thời điểm muộn đó làm mốc bắt đầu. Mười bước cộng mười lần muộn.

Module `Animation` (file `26.js`) và `StepperAnimation` (`234.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) là thư viện hoạt ảnh đời cũ của facebook.com, viết trước khi CSS transition phổ biến. Bài [#27](/blogs/facebook-keyframes-loop-cubic-bezier) đã nói về một engine khác (`KeyframesLoop`) cũng dùng một vòng rAF chung. Bài này bỏ qua phần vòng chung và đi vào bốn chi tiết `Animation` làm khác: bù độ trễ cho chuỗi, hẹn giờ kết thúc, checkpoint, và nhường quyền cuộn.

> [!TIP]
> **Tóm tắt**
> - Callback xong được gọi kèm **độ trễ** (khung hình đến muộn bao nhiêu so với mốc kết thúc). Trong lúc callback chạy, độ trễ được giữ trong một biến chung; `go()` gọi bên trong đó lùi mốc bắt đầu đúng bấy nhiêu. Chuỗi hoạt ảnh không trôi.
> - Mỗi lần thêm hoạt ảnh, engine đặt một `setTimeout` tại mốc kết thúc muộn nhất. Tab ẩn thì rAF dừng, nhưng hẹn giờ vẫn chạy (dù chậm), nên giá trị cuối vẫn được ghi và callback xong vẫn được gọi.
> - `checkpoint(f)` cho bước sau bắt đầu khi bước này chạy được `f` thời lượng (0.5 là chồng nửa). `from` không ghi thì đọc giá trị hiện tại lúc bước **bắt đầu**, không phải lúc khai báo; `by` là tương đối.
> - Hoạt ảnh `scrollTop` ghi nhớ giá trị vừa ghi. Khung sau thấy giá trị khác, tức người dùng đã cuộn tay, thì bỏ thuộc tính đó.
> - Hoạt ảnh ném lỗi bị gỡ khỏi danh sách, các hoạt ảnh khác chạy tiếp.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/raf-animation" title="Demo raf-animation" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/raf-animation" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/rafAnimation.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/rafAnimation.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Chạy chuỗi 10 bước". Hai hộp chạy cùng một chuỗi trên hai engine, chỉ khác một cờ bù độ trễ. Ô "khung hình chậm" giả lập 20 khung mỗi giây để độ muộn mỗi bước lớn hơn: hộp có bù xong gần đúng 1000 ms, hộp không bù xong muộn hơn hẳn. Bên dưới, "Cuộn tới cuối bằng hoạt ảnh" cuộn hộp trong 3 giây; lăn chuột giữa chừng thì hoạt ảnh nhường quyền.

## Facebook làm thế nào?

### Độ trễ đi theo callback

Mỗi bước trong hàng đợi có `start` và `duration`. Khi một khung hình thấy bước đã xong, nó gọi callback kèm độ trễ:

```js
// (rút gọn)
if (p == 1) {
  this.queue.splice(l--, 1);
  this._callback(m.ondone, now - m.start - m.duration);
}

j.prototype._callback = function (cb, late) {
  cb && ((p = late), cb.call(this), (p = 0));
};
```

`p` là biến của cả module. Nó chỉ khác 0 trong lúc callback đang chạy. Còn `go()` dùng chính biến đó:

```js
// (rút gọn)
j.prototype.go = function () {
  var t = Date.now();
  this.queue.push(this.state);
  for (var i = 0; i < this.queue.length; i++) {
    this.queue[i].start = t - p;
    if (this.queue[i].checkpoint) t += this.queue[i].checkpoint * this.queue[i].duration;
  }
  add(this);
  return this;
};
```

Gọi `go()` ở ngoài callback thì `p = 0`, không có gì khác. Gọi bên trong callback xong của hoạt ảnh trước thì mốc bắt đầu bị lùi về đúng lúc hoạt ảnh trước **lẽ ra** xong. Không cần truyền tham số nào: hoạt ảnh sau không biết mình được gọi từ đâu, biến chung làm hộ.

`StepperAnimation.Serial` nối các bước bằng sự kiện `done → next.go`. Sự kiện `done` được phát từ trong `ondone`, nên `next.go()` cũng nằm trong vùng có `p`, và chuỗi Serial được bù tự động.

### Hẹn giờ kết thúc

```js
// (rút gọn)
function add(anim) {
  list.push(anim);
  if (list.length === 1) requestAnimationFrame(tick);
  scheduleEndingTimer();
  tick(Date.now(), true); // chạy ngay khung đầu cho hoạt ảnh vừa thêm
}

function scheduleEndingTimer() {
  var end = 0;
  for (/* mọi bước của mọi hoạt ảnh */) end = Math.max(end, step.start + step.duration);
  timer && clearTimeout(timer);
  if (end > Date.now()) timer = setTimeoutAcrossTransitions(shield(tick), end - Date.now());
}
```

rAF không chạy khi tab ẩn. Không có hẹn giờ này, một hoạt ảnh `opacity → 0` bắt đầu ngay trước khi người dùng chuyển tab sẽ dừng ở giữa, và callback xong (thường là "gỡ phần tử khỏi DOM") không chạy cho tới khi người dùng quay lại. Hẹn giờ ở tab nền bị làm chậm nhưng vẫn chạy, nên `tick` chạy một lần sau mốc cuối và ghi mọi giá trị cuối. `setTimeoutAcrossTransitions` gọi `setTimeout` gốc của trình duyệt, bọc qua `TimeSlice` ([#179](/blogs/facebook-timeslice-async-context)). Tôi đoán từ tên rằng nó khác bản hẹn giờ thường của Facebook ở chỗ không bị huỷ khi trang chuyển kiểu SPA.

### Một danh sách, gỡ khi lỗi

```js
// (rút gọn)
function tick(_, onlyLast) {
  var now = Date.now();
  for (var i = onlyLast === true ? list.length - 1 : 0; i < list.length; i++)
    try {
      list[i]._frame(now) || list.splice(i--, 1);
    } catch (e) {
      list.splice(i--, 1);
    }
  list.length === 0 ? (timer && clearTimeout(timer)) : requestAnimationFrame(tick);
}
```

`_frame` trả `false` khi hoạt ảnh không còn bước nào. Lỗi trong một hoạt ảnh bị nuốt, hoạt ảnh đó bị gỡ.

### Đọc giá trị đầu lúc bắt đầu

Bước có `started === undefined` ở khung đầu tiên nó chạy. Lúc đó, với mỗi thuộc tính chưa có `start`, module đọc giá trị hiện tại từ DOM (màu qua `getComputedStyle`, `opacity`, chiều cao, `scrollTop`, transform từ `DataStore`), và nếu là `by` thì cộng vào đích. Vì đọc lúc bắt đầu chứ không lúc khai báo, một chuỗi `by('left', 10)` ba bước đi được 30 px dù khai báo cả ba cùng lúc.

### Cuộn tay thắng hoạt ảnh

```js
// (rút gọn)
function userScrolled(anim, step) {
  return (step.lastScrollTop !== undefined && step.lastScrollTop !== read(anim.obj, 'scrollTop')) ||
         (step.lastScrollLeft !== undefined && step.lastScrollLeft !== read(anim.obj, 'scrollLeft'));
}
// mỗi khung: nếu userScrolled và không có ignoreUserScroll thì bỏ thuộc tính cuộn
// sau khi ghi: step.lastScrollTop = read(anim.obj, 'scrollTop')
```

Ghi lại giá trị **đọc ra sau khi ghi**, không phải giá trị định ghi, vì trình duyệt làm tròn `scrollTop` và kẹp ở hai đầu.

## Bên trong: vì sao độ trễ cộng dồn

Gọi `d` là thời lượng một bước và `e_k` là độ muộn của khung hình phát hiện bước thứ `k` xong. Không bù, bước `k + 1` bắt đầu ở `T_k + e_k` với `T_k` là lúc bước `k` lẽ ra xong, nên sau `n` bước tổng thời gian là `n·d + Σ e_k`. Với khung 16,7 ms, `e_k` phân bố gần đều trong `[0, 16,7)`, trung bình khoảng 8 ms; mười bước muộn khoảng 80 ms. Khung chậm hơn (máy yếu, tab bận) thì `e_k` lớn hơn.

Có bù, bước `k + 1` bắt đầu ở đúng `T_k`. Tổng là `n·d + e_n`: chỉ còn độ muộn của khung cuối cùng, không cộng dồn. Bước `k + 1` có thể đã "chạy được" `e_k` ms ngay ở khung đầu tiên của nó, tức nhảy một đoạn nhỏ. Đó là cái giá: chuyển động đúng lịch thay vì mượt tuyệt đối ở chỗ nối. Với chuỗi có nghĩa về thời gian (đếm giây, đồng bộ với âm thanh) thì đúng lịch quan trọng hơn.

Trong demo dùng bộ lập lịch giả có khung đều 16 ms, chuỗi mười bước 100 ms xong ở 1008 ms khi có bù và 1120 ms khi không.

## Viết lại

::: spoiler `src/lib/rafAnimation.ts`: một vòng khung hình, hẹn giờ kết thúc, bù độ trễ, checkpoint, nhường quyền cuộn

```ts
/**
 * Viết lại ý tưởng của `Animation` và `StepperAnimation` (facebook.com, thư viện hoạt ảnh đời cũ):
 * - MỘT vòng requestAnimationFrame cho mọi hoạt ảnh đang chạy, hết hoạt ảnh thì dừng vòng;
 * - thêm một hẹn giờ "kết thúc" tại mốc xong muộn nhất, để khi tab ẩn (rAF bị dừng)
 *   giá trị cuối vẫn được ghi đúng giờ;
 * - hoạt ảnh lỗi bị bỏ khỏi vòng, không kéo các hoạt ảnh khác chết theo;
 * - `from` không ghi thì đọc giá trị hiện tại lúc bước bắt đầu, `by` là tương đối;
 * - `checkpoint(f)` cho bước sau bắt đầu khi bước trước chạy được f thời lượng;
 * - callback xong nhận độ trễ (khung hình đến muộn bao nhiêu ms), và hoạt ảnh bắt đầu
 *   TRONG callback đó tự lùi mốc bắt đầu đúng bấy nhiêu: chuỗi hoạt ảnh nối nhau không bị trôi;
 * - thuộc tính "người dùng có thể giành quyền" (cuộn) bị bỏ nếu giá trị bị đổi từ bên ngoài;
 * - Serial và Parallel ghép nhiều hoạt ảnh thành một.
 * Khác bản gốc: không gắn với DOM (đọc ghi qua `Target`), không có màu, transform 3D hay height auto.
 */

export type Ease = (t: number) => number;

export interface Target {
  read(prop: string): number;
  write(prop: string, value: number): void;
}

export interface Scheduler {
  now(): number;
  requestFrame(cb: () => void): void;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

interface Attr {
  from?: number;
  to: number;
  relative: boolean;
  lastWritten?: number;
}

interface Step {
  attrs: Map<string, Attr>;
  duration: number;
  ease?: Ease;
  start: number;
  started: boolean;
  checkpoint?: number;
  onBegin?: (lateMs: number) => void;
  onDone?: (lateMs: number) => void;
}

export interface EngineStats {
  frames: number;
  active: number;
  endTimers: number;
  errors: number;
}

export interface Engine {
  animate(target: Target): Animation;
  now(): number;
  stats(): EngineStats;
  /** Thuộc tính mà người dùng có thể tự đổi giữa chừng (mặc định scrollTop, scrollLeft). */
  userControlled: Set<string>;
}

const browserScheduler: Scheduler = {
  now: () => performance.now(),
  requestFrame: (cb) => requestAnimationFrame(() => cb()),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

type Listener = (lateMs: number) => void;

export interface Playable {
  go(): this;
  stop(): this;
  onDone(fn: Listener): this;
}

export class Animation implements Playable {
  private queue: Step[] = [];
  private state: Step = newStep();
  private lastProp: string | null = null;
  private doneListeners: Listener[] = [];
  private fired = false;

  private engine: EngineInternal;
  private target: Target;

  constructor(engine: EngineInternal, target: Target) {
    this.engine = engine;
    this.target = target;
  }

  private set(prop: string | number, value: number | undefined, kind: 'from' | 'to' | 'by') {
    let name: string;
    let v: number;
    if (typeof prop === 'number' || value === undefined) {
      if (this.lastProp === null) throw new Error('chưa có thuộc tính nào');
      name = this.lastProp;
      v = Number(prop);
    } else {
      name = prop;
      v = value;
      this.lastProp = prop;
    }
    const a = this.state.attrs.get(name) ?? { to: NaN, relative: false };
    if (kind === 'from') a.from = v;
    else {
      a.to = v;
      a.relative = kind === 'by';
    }
    this.state.attrs.set(name, a);
    return this;
  }

  from(prop: string | number, value?: number) {
    return this.set(prop, value, 'from');
  }
  to(prop: string | number, value?: number) {
    return this.set(prop, value, 'to');
  }
  by(prop: string | number, value?: number) {
    return this.set(prop, value, 'by');
  }
  duration(ms: number) {
    this.state.duration = ms > 0 ? ms : 0;
    return this;
  }
  ease(fn: Ease) {
    this.state.ease = fn;
    return this;
  }
  /** Bước sau bắt đầu khi bước này chạy được `fraction` thời lượng; `onBegin` chạy lúc bước sau bắt đầu. */
  checkpoint(fraction = 1, onBegin?: (lateMs: number) => void) {
    this.state.checkpoint = fraction;
    this.queue.push(this.state);
    this.state = newStep();
    this.state.onBegin = onBegin;
    return this;
  }
  onDone(fn: Listener) {
    this.doneListeners.push(fn);
    return this;
  }

  go() {
    if (this.fired) throw new Error('mỗi hoạt ảnh chỉ go() một lần');
    this.fired = true;
    const last = this.state;
    last.onDone = (late) => this.doneListeners.forEach((f) => this.engine.withLateness(late, () => f(late)));
    this.queue.push(last);
    // lùi mốc bắt đầu bằng độ trễ của callback đang chạy (nếu go() được gọi trong onDone)
    let t = this.engine.now() - (this.engine.compensate ? this.engine.currentLateness : 0);
    for (const step of this.queue) {
      step.start = t;
      if (step.checkpoint !== undefined) t += step.checkpoint * step.duration;
    }
    this.engine.add(this);
    return this;
  }

  stop() {
    this.queue = [];
    this.state = newStep();
    return this;
  }

  /** @internal mốc kết thúc muộn nhất trong hàng đợi. */
  endsAt() {
    let max = 0;
    for (const s of this.queue) max = Math.max(max, s.start + s.duration);
    return max;
  }

  /** @internal trả về true nếu còn việc. */
  frame(now: number): boolean {
    let alive = false;
    for (let i = 0; i < this.queue.length; i++) {
      const s = this.queue[i];
      if (s.start > now) {
        alive = true;
        continue;
      }
      if (s.onBegin) {
        const cb = s.onBegin;
        s.onBegin = undefined;
        this.engine.withLateness(now - s.start, () => cb(now - s.start));
      }
      if (!s.started) {
        for (const [prop, a] of s.attrs) {
          const current = this.target.read(prop);
          if (a.from === undefined) a.from = current;
          if (a.relative) {
            a.to = a.from + a.to;
            a.relative = false;
          }
          if (Number.isNaN(a.to)) a.to = a.from;
        }
        s.started = true;
      }
      let p = s.duration === 0 ? 1 : (now - s.start) / s.duration;
      if (p >= 1) p = 1;
      else alive = true;
      const e = s.ease ? s.ease(p) : p;
      for (const [prop, a] of s.attrs) {
        if (this.engine.userControlled.has(prop) && a.lastWritten !== undefined && this.target.read(prop) !== a.lastWritten) {
          // người dùng tự cuộn giữa chừng: nhường quyền, bỏ thuộc tính này
          s.attrs.delete(prop);
          continue;
        }
        const v = a.from! + (a.to - a.from!) * e;
        this.target.write(prop, v);
        a.lastWritten = this.target.read(prop);
      }
      if (p === 1) {
        this.queue.splice(i--, 1);
        s.onDone?.(now - s.start - s.duration);
      }
    }
    return alive || this.queue.length > 0;
  }
}

function newStep(): Step {
  return { attrs: new Map(), duration: 500, start: 0, started: false };
}

interface EngineInternal extends Engine {
  add(a: Animation): void;
  compensate: boolean;
  currentLateness: number;
  withLateness(late: number, fn: () => void): void;
}

export interface EngineOptions {
  onError?: (err: unknown) => void;
  /** Tắt để thấy chuỗi hoạt ảnh bị trôi khi không bù độ trễ (mặc định bật). */
  compensateLateness?: boolean;
}

export function createEngine(scheduler: Scheduler = browserScheduler, options: EngineOptions = {}): Engine {
  const onError = options.onError;
  const active: Animation[] = [];
  let frameRequested = false;
  let endTimer: unknown = null;
  const st: EngineStats = { frames: 0, active: 0, endTimers: 0, errors: 0 };

  function runFrame() {
    const now = scheduler.now();
    st.frames++;
    for (let i = 0; i < active.length; i++) {
      let alive: boolean;
      try {
        alive = active[i].frame(now);
      } catch (err) {
        alive = false;
        st.errors++;
        onError?.(err);
      }
      if (!alive) active.splice(i--, 1);
    }
    st.active = active.length;
    if (active.length === 0 && endTimer !== null) {
      scheduler.clearTimeout(endTimer);
      endTimer = null;
    }
  }

  function onFrame() {
    frameRequested = false;
    runFrame();
    if (active.length) request();
  }

  function request() {
    if (frameRequested) return;
    frameRequested = true;
    scheduler.requestFrame(onFrame);
  }

  function scheduleEnd() {
    let max = 0;
    for (const a of active) max = Math.max(max, a.endsAt());
    if (endTimer !== null) scheduler.clearTimeout(endTimer);
    endTimer = null;
    const wait = max - scheduler.now();
    if (wait > 0) {
      st.endTimers++;
      endTimer = scheduler.setTimeout(() => {
        endTimer = null;
        runFrame();
      }, wait);
    }
  }

  const engine: EngineInternal = {
    userControlled: new Set(['scrollTop', 'scrollLeft']),
    compensate: options.compensateLateness ?? true,
    currentLateness: 0,
    now: () => scheduler.now(),
    stats: () => ({ ...st }),
    animate: (target) => new Animation(engine, target),
    withLateness(late, fn) {
      const prev = engine.currentLateness;
      engine.currentLateness = Math.max(0, late);
      try {
        fn();
      } finally {
        engine.currentLateness = prev;
      }
    },
    add(a) {
      if (!active.includes(a)) active.push(a);
      st.active = active.length;
      request();
      scheduleEnd();
      // ghi ngay khung đầu để không nhấp nháy giá trị cũ một khung
      try {
        if (!a.frame(scheduler.now())) active.splice(active.indexOf(a), 1);
      } catch (err) {
        active.splice(active.indexOf(a), 1);
        st.errors++;
        onError?.(err);
      }
      st.active = active.length;
    },
  };
  return engine;
}

/** Chạy lần lượt: cái sau bắt đầu khi cái trước xong (và thừa hưởng độ trễ để không trôi). */
export class Serial implements Playable {
  private listeners: Listener[] = [];
  private items: Playable[];
  constructor(items: Playable[]) {
    this.items = items;
    items.forEach((it, i) => {
      const next = items[i + 1];
      it.onDone((late) => (next ? next.go() : this.listeners.forEach((f) => f(late))));
    });
  }
  go() {
    if (this.items.length) this.items[0].go();
    else this.listeners.forEach((f) => f(0));
    return this;
  }
  stop() {
    this.items.forEach((it) => it.stop());
    return this;
  }
  onDone(fn: Listener) {
    this.listeners.push(fn);
    return this;
  }
}

/** Chạy cùng lúc: xong khi tất cả xong. */
export class Parallel implements Playable {
  private listeners: Listener[] = [];
  private finished = 0;
  private items: Playable[];
  constructor(items: Playable[]) {
    this.items = items;
    items.forEach((it) =>
      it.onDone((late) => {
        if (++this.finished === this.items.length) this.listeners.forEach((f) => f(late));
      }),
    );
  }
  go() {
    if (!this.items.length) this.listeners.forEach((f) => f(0));
    this.items.forEach((it) => it.go());
    return this;
  }
  stop() {
    this.items.forEach((it) => it.stop());
    return this;
  }
  onDone(fn: Listener) {
    this.listeners.push(fn);
    return this;
  }
}

/** Đích đơn giản lưu số trong một object (để test và để đọc ghi thuộc tính không phải CSS). */
export function objectTarget(values: Record<string, number> = {}): Target & { values: Record<string, number> } {
  return {
    values,
    read: (p) => values[p] ?? 0,
    write: (p, v) => {
      values[p] = v;
    },
  };
}
```

:::

## Đi qua code

- `Scheduler` gom `now`, `requestFrame`, `setTimeout`, `clearTimeout` để test chạy với đồng hồ giả. Mặc định là `performance.now` và `requestAnimationFrame`.
- `Target` tách hoạt ảnh khỏi DOM: chỉ cần `read(prop)` và `write(prop, v)`. Bản gốc gắn chặt với `Style`, `DataStore`, màu, transform; bản viết lại để phần đó cho người dùng.
- `from`, `to`, `by` nhận cả kiểu `('x', 10)` lẫn `(10)` cho thuộc tính vừa nói, như bản gốc. `by` ghi `relative: true`, và khung đầu tiên của bước đổi thành đích tuyệt đối bằng giá trị đọc được lúc đó.
- `checkpoint(f, onBegin)` đẩy bước hiện tại vào hàng đợi với mốc cách bước sau `f × duration`, và gắn `onBegin` cho bước sau. `go()` tính `start` của mọi bước một lần, bắt đầu từ `now − currentLateness`.
- `withLateness` thay cho biến `p` của bản gốc, nhưng khôi phục giá trị cũ trong `finally`. Bản gốc đặt về 0, nên callback lồng callback sẽ mất độ trễ của lớp ngoài; ném lỗi trong callback cũng để `p` kẹt ở giá trị khác 0 cho tới lần gọi sau.
- `frame(now)` đi qua hàng đợi: bỏ qua bước chưa tới giờ, chạy `onBegin` đúng một lần, đọc giá trị đầu khi bước bắt đầu, tính tiến độ, áp `ease`, ghi, rồi gỡ bước xong và gọi `onDone` kèm độ trễ.
- `userControlled` là tập thuộc tính có thể bị người dùng đổi (mặc định `scrollTop`, `scrollLeft`). Thấy giá trị đọc ra khác `lastWritten` thì bỏ thuộc tính đó khỏi bước.
- `createEngine` giữ `frameRequested` để không bao giờ có hai vòng rAF cùng lúc, `scheduleEnd` đặt lại hẹn giờ kết thúc mỗi lần thêm hoạt ảnh, và `add` chạy ngay một khung cho hoạt ảnh mới để giá trị đầu được ghi trước lần vẽ kế tiếp.
- `Serial` nối `done → next.go()`, `Parallel` đếm số `done`. Cả hai cùng giao diện `Playable` với `Animation` nên lồng được vào nhau.

## Tại sao không làm cách khác?

**Mỗi hoạt ảnh tự gọi `requestAnimationFrame`.** Chạy được, nhưng hai mươi hoạt ảnh là hai mươi callback mỗi khung, mỗi cái tự đọc đồng hồ, và thứ tự ghi giữa chúng không xác định. Một danh sách chung cho mọi hoạt ảnh cùng một `now`.

**Truyền độ trễ làm tham số cho `go(late)`.** Tường minh hơn, nhưng mọi chỗ nối phải nhớ truyền. Biến ngữ cảnh làm cho nối bằng sự kiện (`Serial`) hay gọi lồng nhiều tầng đều được bù mà không ai phải nghĩ. Đây cùng ý với ngữ cảnh đi theo callback ở [#179](/blogs/facebook-timeslice-async-context).

**Dùng CSS transition và `transitionend`.** Nên dùng khi được. Nhưng `transitionend` không bắn nếu thuộc tính không đổi hoặc phần tử bị ẩn, và chuỗi transition vẫn trôi y như trên vì mỗi bước bắt đầu khi sự kiện của bước trước tới. Web Animations API có `animation.finished` và cho đặt `startTime` tường minh, đó là cách bù độ trễ của chuẩn web.

**Tính sẵn cả chuỗi thành một hoạt ảnh dài.** Không trôi, nhưng mất callback giữa các bước và không ghép được bước có thời lượng quyết định lúc chạy.

## Edge case và cạm bẫy

- **Nhiều vòng rAF trong bản gốc.** Tôi đọc thấy `add` gọi `requestAnimationFrame(tick)` khi danh sách có một phần tử, rồi gọi `tick` ngay, và cuối `tick` lại gọi `requestAnimationFrame(tick)` nếu còn hoạt ảnh. Theo đó (suy luận từ bản rút gọn, tôi chưa đo trên trang thật), mỗi lần thêm hoạt ảnh trong lúc đang chạy có thể sinh thêm một vòng rAF song song, mỗi khung chạy `_frame` nhiều lần. Kết quả vẫn đúng vì mọi thứ tính theo đồng hồ, chỉ tốn công. Bản viết lại giữ một cờ `frameRequested`.
- **Bước sau nhảy ở khung đầu.** Có bù thì bước sau có thể đã chạy được vài mili giây ở khung đầu. Với hoạt ảnh nối liền vị trí (bước sau `from` bằng `to` của bước trước) thì không thấy; nếu hai bước khác hướng thì có thể thấy một cú giật nhỏ.
- **Độ trễ lớn hơn thời lượng.** Tab ẩn 10 giây rồi quay lại, hẹn giờ kết thúc nổ muộn, độ trễ 10 giây. Bước sau bắt đầu với mốc đã qua, xong ngay ở khung đầu, rồi gọi bước sau nữa cũng xong ngay. Cả chuỗi "đuổi kịp" trong một khung. Thường đó là điều bạn muốn; nếu không, kẹp độ trễ.
- **`by` trên thuộc tính đang chạy hoạt ảnh khác.** Giá trị đọc lúc bắt đầu là giá trị giữa chừng của hoạt ảnh kia. Hai hoạt ảnh cùng ghi một thuộc tính thì ai ghi sau thắng ở mỗi khung.
- **Hoạt ảnh nhường quyền vẫn chạy hết.** Bỏ thuộc tính cuộn không kết thúc bước; `onDone` vẫn gọi đúng lúc. Cần biết người dùng đã giành quyền thì so giá trị cuối với đích, như demo.
- **`go()` hai lần.** Bản gốc chỉ chặn ở `StepperAnimation` (`__fired__`). Bản viết lại chặn ngay ở `Animation`, vì gọi lần hai sẽ đặt lại `start` cho các bước đang chạy.

## Dùng trong dự án

```ts
import { createEngine, Serial, type Target } from './rafAnimation';

const engine = createEngine();

function styleTarget(el: HTMLElement): Target {
  return {
    read: (p) => parseFloat(getComputedStyle(el).getPropertyValue(p)) || 0,
    write: (p, v) => el.style.setProperty(p, p === 'opacity' ? String(v) : `${v}px`),
  };
}

// Toast: trượt vào, đứng 2 giây, mờ đi, rồi gỡ. Cả chuỗi đúng 2,6 giây.
const t = styleTarget(toast);
new Serial([
  engine.animate(t).from('top', -40).to('top', 16).duration(250),
  engine.animate(t).duration(2000),
  engine.animate(t).to('opacity', 0).duration(350),
])
  .onDone(() => toast.remove())
  .go();
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createEngine, objectTarget, Serial, type Scheduler } from './rafAnimation';

function fakeClock(frameMs = 16) {
  let t = 0;
  let frames: Array<() => void> = [];
  const timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let nextId = 1;
  const s: Scheduler = {
    now: () => t,
    requestFrame: (cb) => void frames.push(cb),
    setTimeout: (fn, ms) => {
      timers.push({ at: t + ms, fn, id: nextId });
      return nextId++;
    },
    clearTimeout: (id) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
  };
  const advance = (ms: number, paused = false) => {
    const end = t + ms;
    while (t < end) {
      t = Math.min(end, t + frameMs);
      for (const x of timers.filter((x) => x.at <= t)) {
        timers.splice(timers.indexOf(x), 1);
        x.fn();
      }
      if (!paused) {
        const run = frames;
        frames = [];
        run.forEach((cb) => cb());
      }
    }
  };
  return { s, advance, now: () => t };
}

function chain(compensate: boolean) {
  const c = fakeClock(16);
  const engine = createEngine(c.s, { compensateLateness: compensate });
  const target = objectTarget({ x: 0 });
  let n = 0;
  let endAt = 0;
  const step = () =>
    engine
      .animate(target)
      .by('x', 1)
      .duration(100)
      .onDone(() => (++n < 10 ? step() : (endAt = c.now())))
      .go();
  step();
  c.advance(2000);
  return { endAt, x: target.values.x };
}

describe('rafAnimation', () => {
  it('bù độ trễ giữ chuỗi gần đúng lịch', () => {
    const on = chain(true);
    const off = chain(false);
    expect(on.x).toBe(10);
    expect(on.endAt).toBeLessThan(1020);
    expect(off.endAt).toBeGreaterThan(on.endAt);
  });

  it('hẹn giờ kết thúc ghi giá trị cuối khi rAF bị dừng', () => {
    const c = fakeClock();
    const engine = createEngine(c.s);
    const target = objectTarget({ x: 0 });
    let done = false;
    engine.animate(target).to('x', 10).duration(100).onDone(() => (done = true)).go();
    c.advance(200, true);
    expect(target.values.x).toBe(10);
    expect(done).toBe(true);
  });

  it('cuộn tay làm hoạt ảnh nhường quyền', () => {
    const c = fakeClock(10);
    const engine = createEngine(c.s);
    const target = objectTarget({ scrollTop: 0 });
    engine.animate(target).to('scrollTop', 500).duration(200).go();
    c.advance(50);
    target.values.scrollTop = 7;
    c.advance(300);
    expect(target.values.scrollTop).toBe(7);
  });

  it('checkpoint cho bước sau bắt đầu giữa chừng', () => {
    const c = fakeClock(10);
    const engine = createEngine(c.s);
    const target = objectTarget({ x: 5, y: 0 });
    let began = -1;
    engine.animate(target).by('x', 10).duration(100).checkpoint(0.5, () => (began = c.now())).to('y', 1).duration(100).go();
    c.advance(300);
    expect(target.values.x).toBe(15);
    expect(began).toBeGreaterThanOrEqual(50);
    expect(began).toBeLessThan(70);
  });

  it('Serial chạy lần lượt, hoạt ảnh lỗi không kéo cái khác theo', () => {
    const c = fakeClock(10);
    const errors: unknown[] = [];
    const engine = createEngine(c.s, { onError: (e) => errors.push(e) });
    const target = objectTarget({ a: 0, b: 0 });
    const order: string[] = [];
    engine.animate({ read: () => 0, write: () => { throw new Error('hỏng'); } }).to('z', 1).duration(20).go();
    new Serial([
      engine.animate(target).to('a', 1).duration(50).onDone(() => order.push('a')),
      engine.animate(target).to('b', 1).duration(50).onDone(() => order.push('b')),
    ]).go();
    c.advance(200);
    expect(order).toEqual(['a', 'b']);
    expect(errors.length).toBe(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Web Animations API.** `element.animate()` chạy trên luồng compositor khi được, có `finished` (Promise) và cho đặt `startTime` để nối đúng lịch. Đây là lựa chọn đầu tiên cho hoạt ảnh DOM ngày nay; engine JS như bài này còn hợp với canvas, giá trị không phải CSS, hoặc khi cần đọc giá trị lúc bắt đầu.
- **GSAP timeline.** Cùng ý "đặt bước vào thời gian tuyệt đối" thay vì "bắt đầu khi bước trước xong", nên không trôi. Có cả `overwrite` và theo dõi cuộn tay trong `ScrollToPlugin` (`autoKill`).
- **`scrollTo({ behavior: 'smooth' })`.** Trình duyệt tự nhường khi người dùng cuộn, nhưng không cho chọn thời lượng hay easing và không báo khi xong (sự kiện `scrollend` mới có ở các trình duyệt gần đây).
- **jQuery `animate`.** Cũng dùng hàng đợi trên mỗi phần tử và đọc giá trị đầu lúc bắt đầu; không bù độ trễ giữa các bước.
- Trong series: [#27 vòng rAF chung và cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier), [#115 sinh @keyframes lúc chạy](/blogs/facebook-runtime-keyframes), [#176 cuộn tới phần tử không bị thanh xanh che](/blogs/facebook-viewport-bounds-scroll), [#179 TimeSlice](/blogs/facebook-timeslice-async-context).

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

- **#188 Chuỗi hoạt ảnh không bị trôi** (bài này)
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




