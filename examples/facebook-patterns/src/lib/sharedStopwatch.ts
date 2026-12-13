/**
 * Đồng hồ bấm giờ dùng chung theo khoá, đếm tham chiếu. Nhiều bản hiển thị
 * của cùng một nội dung (cùng bình luận ở bảng tin và trong hộp thoại) góp
 * chung một đồng hồ: thời gian là phần hợp của các khoảng hiển thị, và chỉ
 * bản rời đi cuối cùng mới ghi log.
 *
 * Viết lại từ ý tưởng của getSharedStopwatch + UFIStopWatch +
 * UFI2VPVDLoggedComponent trong code Facebook.
 */

export type Clock = () => number;

export class Stopwatch {
  private counting = false;
  private accumulated = 0;
  private segmentStart = 0;
  private firstStart: number | null = null;
  private now: Clock;

  constructor(now: Clock = Date.now) {
    this.now = now;
  }

  start(): this {
    if (this.counting) return this;
    this.counting = true;
    this.segmentStart = this.now();
    if (this.firstStart == null) this.firstStart = this.segmentStart;
    return this;
  }

  pause(): this {
    if (!this.counting) return this;
    this.counting = false;
    this.accumulated += this.now() - this.segmentStart;
    return this;
  }

  get running(): boolean {
    return this.counting;
  }

  milliseconds(): number {
    return this.accumulated + (this.counting ? this.now() - this.segmentStart : 0);
  }

  /** Mốc bắt đầu đoạn đang/đã đếm gần nhất (giống getStartTime của bản gốc). */
  lastSegmentStart(): number {
    return this.segmentStart;
  }

  /** Mốc lần start() đầu tiên; bản gốc không có, dễ nhầm với cái trên. */
  firstStartTime(): number | null {
    return this.firstStart;
  }
}

export interface SharedStopwatchClient {
  readonly id: number;
  start(): void;
  pause(): void;
  dispose(): void;
  milliseconds(): number;
  startTime(): number;
  firstStartTime(): number | null;
  isRunning(): boolean;
  isShared(): boolean;
}

interface Entry {
  watch: Stopwatch;
  running: Set<number>;
  clients: number;
}

export function createStopwatchRegistry(now: Clock = Date.now) {
  const entries = new Map<string, Entry>();
  let nextId = 1;

  function acquire(key: string): SharedStopwatchClient {
    let entry = entries.get(key);
    if (!entry) {
      entry = { watch: new Stopwatch(now), running: new Set(), clients: 0 };
      entries.set(key, entry);
    }
    entry.clients++;
    const id = nextId++;
    let disposed = false;
    const e = entry;
    const alive = () => {
      if (disposed) throw new Error('đồng hồ đã dispose');
    };
    const client: SharedStopwatchClient = {
      id,
      start() {
        alive();
        e.running.add(id);
        e.watch.start();
      },
      pause() {
        alive();
        e.running.delete(id);
        // chỉ dừng khi không còn ai đang đếm
        if (e.running.size === 0) e.watch.pause();
      },
      dispose() {
        if (disposed) return;
        client.pause();
        e.clients--;
        if (e.clients === 0) entries.delete(key);
        disposed = true;
      },
      milliseconds: () => (alive(), e.watch.milliseconds()),
      startTime: () => (alive(), e.watch.lastSegmentStart()),
      firstStartTime: () => (alive(), e.watch.firstStartTime()),
      isRunning: () => (alive(), e.watch.running),
      isShared: () => (alive(), e.clients > 1),
    };
    return client;
  }

  return {
    acquire,
    snapshot() {
      return [...entries].map(([key, e]) => ({ key, clients: e.clients, running: e.running.size, ms: e.watch.milliseconds() }));
    },
  };
}

export interface ViewConditions {
  visible: boolean;
  /** nằm trong lớp (layer) đang active, ví dụ không bị hộp thoại che */
  inActiveLayer: boolean;
  /** người dùng còn hoạt động (chuột, phím, tab đang hiện) */
  userActive: boolean;
}

/**
 * Theo dõi thời gian xem một nội dung, như UFI2VPVDLoggedComponent: đủ điều
 * kiện thì xin đồng hồ và start; mất một điều kiện thì ghi log (nếu là bản
 * cuối cùng) rồi trả đồng hồ.
 */
export function createViewDurationTracker(registry: ReturnType<typeof createStopwatchRegistry>, key: string, onLog: (startTime: number, ms: number) => void) {
  let watch: SharedStopwatchClient | null = null;
  let cond: ViewConditions = { visible: false, inActiveLayer: true, userActive: true };
  function evaluate() {
    const ok = cond.visible && cond.inActiveLayer && cond.userActive;
    if (!ok) {
      if (!watch) return;
      if (!watch.isShared()) onLog(watch.startTime(), watch.milliseconds());
      watch.dispose();
      watch = null;
    } else {
      if (!watch) watch = registry.acquire(key);
      watch.start();
    }
  }
  return {
    update(patch: Partial<ViewConditions>) {
      cond = { ...cond, ...patch };
      evaluate();
    },
    /** gọi khi unmount hoặc khi trang sắp đóng */
    flush() {
      cond = { ...cond, visible: false };
      evaluate();
    },
    get counting() {
      return watch != null;
    },
  };
}
