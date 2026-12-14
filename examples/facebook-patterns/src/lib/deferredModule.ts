/**
 * Viết lại ý tưởng của `RequireDeferredReference` (facebook.com, thứ đứng sau `requireDeferred('X')`):
 * một THAM CHIẾU tới module có thể chưa tải.
 * - `getModuleIfRequireable()`: có sẵn thì trả về ngay, không thì null;
 * - `onReady(cb)`: luôn gọi `cb` bất đồng bộ (qua Promise), kể cả khi module đã có; KHÔNG tự tải, chỉ chờ
 *   module được định nghĩa (tôi đoán file của nó đã được xếp tải ở một giai đoạn sau của trang);
 * - `onReadyImmediately(cb)`: module đã có thì gọi `cb` NGAY trong cùng lượt; chưa có thì tải NGAY, và khi tải
 *   xong thì chạy `cb` dưới ĐỘ ƯU TIÊN của bộ lập lịch lúc gọi (`getCurrentPriorityLevel` rồi
 *   `runWithPriority`), để một cú bấm của người dùng không bị hạ xuống ưu tiên thường chỉ vì phải chờ tải;
 * - `loadImmediately(cb)`: vừa nhờ bộ tải tải, vừa nghe "module đã được định nghĩa" từ bất cứ đâu; ai tới
 *   trước thì gọi `cb`, đúng một lần;
 * - mọi hàm đăng ký trả về `{ remove }` để huỷ: huỷ thì `cb` không chạy nữa (nhưng việc tải vẫn tiếp).
 * Khác bản gốc: hệ module, bộ tải và bộ lập lịch được truyền vào (bản gốc dùng `Bootloader`, `requireWeak` và
 * module điều kiện `cr:696703` có `getCurrentPriorityLevel`/`runWithPriority`); bỏ phần ghi thời gian InteractionTracing.
 */

export interface ModuleSystem {
  /** Module đã được định nghĩa thì trả về, không thì undefined. */
  get(id: string): unknown;
  /** Gọi `cb` khi module được định nghĩa (ngay nếu đã có). */
  whenDefined(id: string, cb: (mod: unknown) => void): void;
  /** Nhờ bộ tải tải file chứa module; trả về hàm huỷ lời nhờ. */
  load(id: string, cb: (mod: unknown) => void): { remove(): void };
}

export const Priority = { Immediate: 1, UserBlocking: 2, Normal: 3, Low: 4, Idle: 5 } as const;
export type PriorityLevel = (typeof Priority)[keyof typeof Priority];

export interface SchedulerLike {
  getCurrentPriorityLevel(): PriorityLevel;
  runWithPriority<T>(level: PriorityLevel, fn: () => T): T;
}

/** Bộ lập lịch tối giản: chỉ nhớ mức ưu tiên đang chạy. */
export function createScheduler(): SchedulerLike {
  let current: PriorityLevel = Priority.Normal;
  return {
    getCurrentPriorityLevel: () => current,
    runWithPriority(level, fn) {
      const prev = current;
      current = level;
      try {
        return fn();
      } finally {
        current = prev;
      }
    },
  };
}

export interface Handle {
  remove(): void;
}

export class DeferredRef<T = unknown> {
  readonly id: string;
  private readonly system: ModuleSystem;
  private readonly scheduler: SchedulerLike | null;

  constructor(id: string, system: ModuleSystem, scheduler: SchedulerLike | null = null) {
    this.id = id;
    this.system = system;
    this.scheduler = scheduler;
  }

  getModuleIfRequireable(): T | null {
    const m = this.system.get(this.id);
    return m === undefined ? null : (m as T);
  }

  load(): Promise<T> {
    return new Promise((resolve) => this.system.whenDefined(this.id, (m) => resolve(m as T)));
  }

  onReady(cb: (mod: T) => void): Handle {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    const p = ready != null ? Promise.resolve(ready) : this.load();
    void p.then((m) => {
      if (!removed) cb(m);
    });
    return { remove: () => void (removed = true) };
  }

  loadImmediately(cb: (mod: T) => void): Handle {
    let called = false;
    let removed = false;
    const once = (m: unknown) => {
      if (called || removed) return;
      called = true;
      cb(m as T);
    };
    const req = this.system.load(this.id, once);
    this.system.whenDefined(this.id, once);
    return {
      remove() {
        if (!removed) {
          removed = true;
          req.remove();
        }
      },
    };
  }

  onReadyImmediately(cb: (mod: T) => void): Handle {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    if (ready != null) {
      cb(ready);
    } else if (this.scheduler) {
      const level = this.scheduler.getCurrentPriorityLevel();
      this.loadImmediately((m) => this.scheduler!.runWithPriority(level, () => !removed && cb(m)));
    } else {
      this.loadImmediately((m) => !removed && cb(m));
    }
    return { remove: () => void (removed = true) };
  }
}

/** Hệ module trong bộ nhớ, tải giả bằng setTimeout; dùng cho demo và test. */
export function createFakeModuleSystem(
  files: Record<string, () => unknown>,
  latencyMs = 300,
  timer: (fn: () => void, ms: number) => unknown = setTimeout,
) {
  const defined = new Map<string, unknown>();
  const waiters = new Map<string, ((m: unknown) => void)[]>();
  const inflight = new Set<string>();
  let loads = 0;
  const define = (id: string, mod: unknown) => {
    defined.set(id, mod);
    const ws = waiters.get(id) ?? [];
    waiters.delete(id);
    ws.forEach((w) => w(mod));
  };
  const system: ModuleSystem = {
    get: (id) => defined.get(id),
    whenDefined(id, cb) {
      if (defined.has(id)) cb(defined.get(id));
      else waiters.set(id, [...(waiters.get(id) ?? []), cb]);
    },
    load(id, cb) {
      let active = true;
      system.whenDefined(id, (m) => active && cb(m));
      if (!defined.has(id) && !inflight.has(id)) {
        inflight.add(id);
        loads++;
        timer(() => {
          inflight.delete(id);
          const f = files[id];
          if (f) define(id, f());
        }, latencyMs);
      }
      return { remove: () => void (active = false) };
    },
  };
  return { system, define, loadCount: () => loads };
}
