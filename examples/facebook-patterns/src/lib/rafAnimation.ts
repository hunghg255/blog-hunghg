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
