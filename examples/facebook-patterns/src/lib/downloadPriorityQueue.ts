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
