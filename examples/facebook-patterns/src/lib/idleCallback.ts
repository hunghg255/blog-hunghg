/**
 * requestIdleCallback tự viết cho trình duyệt không có sẵn, viết lại từ ý tưởng của
 * IdleCallbackImplementation trong bundle Facebook, cùng một bản sửa.
 *
 * Bản gốc (mô phỏng ở createFrameBudgetIdle): mỗi frame xin một requestAnimationFrame, tính
 * "frame còn bao nhiêu" = 16,67 − 2 − (thời gian đã trôi từ đầu frame), rồi chạy callback ngay
 * trong rAF tới khi hết ngân sách. Ba hệ quả:
 *  - công việc chạy TRƯỚC khi trình duyệt vẽ frame đó (rAF chạy trước style/layout/paint);
 *  - ngân sách cố định cho màn 60 Hz, màn 120 Hz chỉ có 8,33 ms mỗi frame;
 *  - callback được thêm trong lúc đang chạy cũng chạy luôn trong lượt đó, và mảng hàng đợi chỉ dài ra.
 *
 * Bản sửa (createPostFrameIdle): rAF chỉ dùng để biết đầu frame, công việc chạy trong một task
 * MessageChannel sau đó (thường là sau khi frame đã vẽ). Ngân sách tính theo khoảng cách frame đo được.
 * Callback thêm giữa chừng đợi lượt sau. Hàng đợi là Map nên không phình.
 */

export interface IdleDeadlineLike {
  readonly didTimeout: boolean;
  timeRemaining(): number;
}

export type IdleCb = (deadline: IdleDeadlineLike) => void;

export interface IdleScheduler {
  request(cb: IdleCb, opts?: { timeout?: number }): number;
  cancel(id: number): void;
  /** số ô hàng đợi đang chiếm bộ nhớ (để so độ phình) */
  footprint(): number;
  name: string;
}

class Deadline implements IdleDeadlineLike {
  readonly didTimeout: boolean;
  private readonly end: number | null;
  constructor(end: number | null) {
    this.end = end;
    this.didTimeout = end == null;
  }
  timeRemaining() {
    return this.end == null ? 0 : Math.max(0, this.end - performance.now());
  }
}

/** Mô phỏng hành vi bản gốc: ngân sách 60 Hz, chạy trong rAF, mảng hàng đợi chỉ tăng. */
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
    // frame đã quá ngân sách: coi như đang ở frame sau, lấy phần dư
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
          // chạy ngay trong rAF, và cả callback vừa được thêm trong lúc chạy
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

/** Bản sửa: chạy sau frame, ngân sách theo tần số màn hình đo được, hàng đợi Map. */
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

/** requestIdleCallback có sẵn của trình duyệt, bọc lại cho cùng giao diện. */
export function createNativeIdle(): IdleScheduler | null {
  if (typeof window === 'undefined' || typeof window.requestIdleCallback !== 'function') return null;
  let pending = 0;
  return {
    name: 'requestIdleCallback có sẵn',
    request(cb, opts) {
      pending++;
      return window.requestIdleCallback((d) => {
        pending--;
        cb(d);
      }, opts);
    },
    cancel(id) {
      pending--;
      window.cancelIdleCallback(id);
    },
    footprint: () => pending,
  };
}

/** Dùng bản có sẵn nếu có, không thì bản sửa. */
export const idle: Pick<IdleScheduler, 'request' | 'cancel'> = (() => {
  const native = createNativeIdle();
  if (native) return native;
  if (typeof window === 'undefined') return { request: () => 0, cancel: () => {} };
  return createPostFrameIdle();
})();

/**
 * Chạy một danh sách việc nhỏ trong thời gian rảnh: mỗi lượt làm tới khi deadline còn dưới `reserve` ms.
 * Trả về promise xong khi hết việc.
 */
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
