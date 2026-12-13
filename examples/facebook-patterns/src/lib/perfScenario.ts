/**
 * Đo một thao tác của người dùng theo "kịch bản" có điểm đầu và nhiều kiểu kết thúc:
 * - mỗi kịch bản khai báo action nào kết thúc nó thành công, action nào nghĩa là người dùng bỏ dở,
 *   action nào là lỗi, và thời gian tối đa trước khi bị tính là hết giờ;
 * - controller nghe mọi action của ứng dụng và tự đóng kịch bản theo các khai báo đó,
 *   code tính năng không phải nhớ gọi "end" ở mọi nhánh;
 * - quyết định lấy mẫu một lần lúc bắt đầu, mọi sự kiện của kịch bản đó cùng được ghi hoặc cùng bỏ;
 * - action vừa mở một kịch bản không thể đồng thời tính là "bỏ dở" chính kịch bản đó trong cùng tick;
 * - đếm số lần xuất hiện của mỗi tên kịch bản để phân biệt lần mở đầu tiên với các lần sau.
 * Ý tưởng từ PerfScenarioControllerBase của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type ScenarioStatus = 'success' | 'fail' | 'abandoned' | 'timeout';

export interface ScenarioConfig {
  name: string;
  timeoutMs: number;
  /** Từ 0 tới 1. Mặc định 1 (ghi mọi lần). */
  sampleRate?: number;
  successTrigger?: string;
  abandonTrigger?: string;
  failTrigger?: string;
  /** Khi kịch bản này bắt đầu, coi như các action này vừa xảy ra (để đóng kịch bản khác). */
  triggersOnStart?: string[];
}

export interface Action {
  type: string;
  [k: string]: unknown;
}

export interface ScenarioRecord {
  id: string;
  name: string;
  status: ScenarioStatus;
  startMs: number;
  endMs: number;
  durationMs: number;
  occurrence: number;
  startAction: string;
  endAction: string;
  sampled: boolean;
}

export interface ScenarioControllerOptions {
  configs: ScenarioConfig[];
  now?: () => number;
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  /** Chạy fn sau tick hiện tại. */
  defer?: (fn: () => void) => void;
  /** Chỉ nhận kịch bản được lấy mẫu. */
  log?: (r: ScenarioRecord) => void;
  /** Nhận mọi kịch bản kết thúc, kể cả không lấy mẫu (để hiển thị, đếm). */
  onEnd?: (r: ScenarioRecord) => void;
  /** Bật/tắt chặn "action mở cũng là action bỏ dở". Chỉ để so sánh trong demo. */
  sameTickGuard?: boolean;
}

interface Active {
  config: ScenarioConfig;
  startMs: number;
  timer: unknown;
  occurrence: number;
  startActionName: string;
  startAction: Action | null;
  sampled: boolean;
}

export const OUTSIDE = 'outside_flux';

export function createScenarioController(o: ScenarioControllerOptions) {
  const configs = new Map(o.configs.map((c) => [c.name, c]));
  const now = o.now ?? (() => performance.now());
  const random = o.random ?? Math.random;
  const setTimer = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const defer = o.defer ?? ((fn) => setTimeout(fn, 0));
  const guard = o.sameTickGuard ?? true;

  const active = new Map<string, Active>();
  const occurrences = new Map<string, number>();
  let startedThisTick: string[] = [];
  let tickScheduled = false;
  let seq = 0;

  function finish(id: string, status: ScenarioStatus, endAction: string, at = now()) {
    const a = active.get(id);
    if (!a) return;
    clearTimer(a.timer);
    active.delete(id);
    const rec: ScenarioRecord = {
      id,
      name: a.config.name,
      status,
      startMs: a.startMs,
      endMs: at,
      durationMs: at - a.startMs,
      occurrence: a.occurrence,
      startAction: a.startActionName,
      endAction,
      sampled: a.sampled,
    };
    if (a.sampled) o.log?.(rec);
    o.onEnd?.(rec);
  }

  function isOwnStart(id: string, action: Action | null) {
    if (!guard) return false;
    const a = active.get(id);
    return startedThisTick.includes(id) && a != null && a.startAction === action && action !== null;
  }

  const api = {
    start(name: string, startAction: Action | null = null, id?: string): string {
      const config = configs.get(name);
      if (!config) throw new Error('Không có kịch bản ' + name);
      const sid = id ?? `${name}#${++seq}`;
      if (active.has(sid)) console.warn('Trùng id kịch bản', sid);
      const startActionName = startAction?.type ?? OUTSIDE;

      if (startAction) {
        startedThisTick.push(sid);
        if (!tickScheduled) {
          tickScheduled = true;
          defer(() => {
            startedThisTick = [];
            tickScheduled = false;
          });
        }
      }
      // các trigger của kịch bản mới chạy trước khi nó vào danh sách đang chạy, như bản gốc
      for (const t of config.triggersOnStart ?? []) api.trigger(t, startAction);

      const occurrence = occurrences.get(name) ?? 1;
      occurrences.set(name, occurrence + 1);
      const sampled = random() < (config.sampleRate ?? 1);
      const timer = setTimer(() => finish(sid, 'timeout', 'timeout'), config.timeoutMs);
      active.set(sid, { config, startMs: now(), timer, occurrence, startActionName, startAction, sampled });
      return sid;
    },

    succeed(id: string, endAction = OUTSIDE) {
      finish(id, 'success', endAction);
    },
    fail(id: string, endAction = OUTSIDE) {
      finish(id, 'fail', endAction);
    },
    abandon(id: string, action: Action | null = null) {
      if (isOwnStart(id, action)) return;
      finish(id, 'abandoned', action?.type ?? OUTSIDE);
    },

    /** Gọi cho mỗi action của ứng dụng (sau khi các handler đã chạy). */
    trigger(type: string, action: Action | null = null) {
      for (const [id, a] of [...active]) {
        const c = a.config;
        // mỗi kịch bản khớp nhiều nhất một kiểu kết thúc, xét theo thứ tự này
        if (c.successTrigger === type) finish(id, 'success', type);
        else if (c.abandonTrigger === type && !isOwnStart(id, action)) finish(id, 'abandoned', type);
        else if (c.failTrigger === type) finish(id, 'fail', type);
      }
    },

    activeIds: () => [...active.keys()],
    activeNames: () => [...active.values()].map((a) => a.config.name),
  };
  return api;
}

/** Nối controller vào một bộ dispatch kiểu Flux/Redux: handler chạy trước, trigger sau. */
export function withScenarios<A extends Action>(
  ctl: ReturnType<typeof createScenarioController>,
  handle: (a: A) => void,
): (a: A) => void {
  return (a) => {
    handle(a);
    ctl.trigger(a.type, a);
  };
}
