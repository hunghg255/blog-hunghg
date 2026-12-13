/**
 * "Đường dẫn hướng" cho video 360 độ: tác giả đặt vài mốc (thời điểm, pitch, yaw),
 * trình phát tự xoay góc nhìn theo, đứng yên ở mốc cũ rồi xoay mềm trong 2 giây
 * cuối trước mốc mới. Người xem kéo đi chỗ khác rồi bật lại thì góc nhìn quay
 * về đường dẫn trong vòng 2 giây, không giật.
 * Ý tưởng từ SphericalVideoGuideAnimation của Facebook. Đây là bản viết lại,
 * không phải mã của Meta.
 */

/** [thời điểm ms, pitch độ, yaw độ], sắp tăng dần theo thời điểm. */
export type Keyframe = readonly [timeMs: number, pitch: number, yaw: number];

export interface View {
  pitch: number;
  yaw: number;
}

export interface Interval {
  baseTime: number;
  nextTime: number;
  deltaTime: number;
  basePitch: number;
  deltaPitch: number;
  baseYaw: number;
  deltaYaw: number;
}

/** Thời gian xoay giữa hai mốc, như MIN_INTERVAL_MS của Facebook. */
export const MIN_INTERVAL_MS = 2000;

/**
 * Đưa độ lệch yaw về khoảng [-180, 180] (hoặc [-π, π]) để luôn xoay đường ngắn:
 * từ 170° sang -170° là xoay 20°, không phải 340°.
 */
export function normalizeDeltaYaw(delta: number, radians = false): number {
  const half = radians ? Math.PI : 180;
  const full = 2 * half;
  let d = delta;
  if (Math.abs(d) > full) d -= Math.sign(d) * Math.trunc(Math.abs(d) / full) * full;
  if (Math.abs(d) > half) d -= Math.sign(d) * full;
  return d;
}

/** Yaw để hiển thị, trong [-180, 180). */
export function wrapYaw(yaw: number): number {
  return ((((yaw + 180) % 360) + 360) % 360) - 180;
}

/** Ease-in-out theo cos: 0 → 0, 0,5 → 0,5, 1 → 1, đạo hàm bằng 0 ở hai đầu. */
export function easeInOut(t: number): number {
  if (!(t >= 0 && t <= 1)) throw new RangeError(`easeInOut cần t trong [0, 1], nhận được ${t}`);
  return Math.cos((t + 1) * Math.PI) / 2 + 0.5;
}

/** Chỉ số mốc cuối cùng có thời điểm <= t; -1 nếu t trước mốc đầu. Tìm nhị phân. */
export function greatestLowerBound(keyframes: readonly Keyframe[], t: number): number {
  let lo = 0;
  let hi = keyframes.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (keyframes[mid][0] <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export function makeInterval(from: Keyframe, to: Keyframe): Interval {
  return {
    baseTime: from[0],
    nextTime: to[0],
    deltaTime: to[0] - from[0],
    basePitch: from[1],
    deltaPitch: to[1] - from[1],
    baseYaw: from[2],
    deltaYaw: normalizeDeltaYaw(to[2] - from[2]),
  };
}

export interface IntervalOptions {
  /**
   * Bản của Facebook lấy mốc bắt đầu xoay là (mốc sau - 2 giây) kể cả khi hai mốc
   * gần nhau hơn 2 giây, nên vừa tới mốc trước là góc nhìn nhảy cóc. Bật cờ này
   * (mặc định) để không bắt đầu xoay trước mốc hiện tại.
   */
  smoothShortGaps?: boolean;
  minIntervalMs?: number;
}

/**
 * Đoạn đường dẫn đang chạy ở thời điểm t:
 * - còn xa mốc sau (hơn 2 giây): đứng yên ở mốc hiện tại tới (mốc sau - 2 giây);
 * - đã vào 2 giây cuối: xoay từ mốc hiện tại sang mốc sau;
 * - hết mốc: đứng yên mãi (nextTime = Infinity).
 */
export function intervalAt(keyframes: readonly Keyframe[], t: number, initial: View, opts: IntervalOptions = {}): Interval {
  const gap = opts.minIntervalMs ?? MIN_INTERVAL_MS;
  const start: Keyframe = [0, initial.pitch, initial.yaw];
  if (keyframes.length === 0) return makeInterval(start, [Infinity, initial.pitch, initial.yaw]);
  const i = greatestLowerBound(keyframes, t);
  const cur: Keyframe = i === -1 ? start : keyframes[i];
  const next = keyframes[i + 1];
  if (!next) return makeInterval(cur, [Infinity, cur[1], cur[2]]);
  if (next[0] - t > gap) return makeInterval(cur, [next[0] - gap, cur[1], cur[2]]);
  const smooth = opts.smoothShortGaps ?? true;
  const base = smooth ? Math.max(next[0] - gap, cur[0]) : next[0] - gap;
  return makeInterval([base, cur[1], cur[2]], next);
}

/**
 * Đoạn để quay về đường dẫn khi người xem bật lại hướng dẫn ở thời điểm t,
 * xuất phát từ góc họ đang nhìn. Theo đúng các nhánh của Facebook:
 * - mốc sau còn hơn 4 giây: về góc của mốc hiện tại trong 2 giây;
 * - mốc sau còn 2 tới 4 giây: đi thẳng tới mốc sau, tới đúng lúc;
 * - mốc sau gần hơn 2 giây và mốc kế tiếp nữa cũng gần (dưới 4 giây): nhắm luôn mốc kế tiếp nữa;
 * - còn lại: về góc của mốc sau trong 2 giây.
 */
export function intervalOnResume(keyframes: readonly Keyframe[], t: number, current: View, initial: View, minIntervalMs = MIN_INTERVAL_MS): Interval {
  const gap = minIntervalMs;
  const from: Keyframe = [t, current.pitch, current.yaw];
  if (keyframes.length === 0) return makeInterval(from, [Infinity, current.pitch, current.yaw]);
  const i = greatestLowerBound(keyframes, t);
  const hold: Keyframe = i < 0 ? [0, initial.pitch, initial.yaw] : keyframes[i];
  const next = keyframes[i + 1];
  const after = keyframes[i + 2];
  let to: Keyframe;
  if (!next) to = [t + gap, hold[1], hold[2]];
  else if (next[0] - t > 2 * gap) to = [t + gap, hold[1], hold[2]];
  else if (next[0] - t > gap) to = next;
  else if (after && after[0] - t < 2 * gap) to = after;
  else to = [t + gap, next[1], next[2]];
  return makeInterval(from, to);
}

/**
 * Góc nhìn trong một đoạn ở thời điểm t. Kẹp tiến độ vào [0, 1]; đoạn dài 0 coi như đã tới nơi.
 * Bản gốc không kẹp: tiến độ ra ngoài [0, 1] (hoặc 0/0 ra NaN) thì hàm easing ném lỗi. Các nhánh
 * của bản gốc giữ t trong đoạn nên thường không chạm tới, nhưng bản viết lại vẫn chặn.
 */
export function sample(iv: Interval, t: number): View {
  let p: number;
  if (iv.deltaTime === Infinity) p = 0;
  else if (iv.deltaTime <= 0) p = 1;
  else p = Math.min(1, Math.max(0, (t - iv.baseTime) / iv.deltaTime));
  const e = easeInOut(p);
  return { pitch: iv.basePitch + iv.deltaPitch * e, yaw: wrapYaw(iv.baseYaw + iv.deltaYaw * e) };
}

export interface GuideHost {
  /** Thời điểm phát hiện tại, giây (như video.currentTime). */
  currentTime(): number;
  isPlaying(): boolean;
  getView(): View;
  setView(view: View): void;
  requestFrame?: (cb: () => void) => number;
}

type Events = {
  toggle: (enabled: boolean, reason?: string) => void;
  interval: (iv: Interval) => void;
};

/**
 * Bộ điều khiển: giữ một đoạn hiện tại, mỗi khung hình lấy mẫu,
 * tính đoạn mới khi thời gian ra khỏi đoạn (tua, phát qua mốc).
 * Vòng requestAnimationFrame chỉ chạy khi đang bật và đang phát.
 */
export class GuidePlayer {
  private enabled = false;
  private frame: number | null = null;
  private keyframes: readonly Keyframe[];
  private initial: View;
  private host: GuideHost;
  private opts: IntervalOptions;
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { toggle: new Set(), interval: new Set() };
  interval: Interval;

  constructor(keyframes: readonly Keyframe[], initial: View, host: GuideHost, opts: IntervalOptions = {}) {
    this.keyframes = keyframes;
    this.initial = { ...initial };
    this.host = host;
    this.opts = opts;
    this.interval = intervalAt(keyframes, 0, initial, opts);
  }

  on<K extends keyof Events>(type: K, fn: Events[K]): () => void {
    this.listeners[type].add(fn);
    return () => this.listeners[type].delete(fn);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setKeyframes(keyframes: readonly Keyframe[]): void {
    this.keyframes = keyframes;
    this.tick(true);
  }

  /** Bật lại sau khi người xem tự kéo: tính đoạn quay về từ góc đang nhìn. */
  setEnabledOnResume(on: boolean, reason?: string): void {
    if (!this.enabled && on) {
      const t = this.host.currentTime() * 1000;
      this.setInterval(intervalOnResume(this.keyframes, t, this.host.getView(), this.initial, this.opts.minIntervalMs));
    }
    this.setEnabled(on, reason);
  }

  setEnabled(on: boolean, reason?: string): void {
    if (this.enabled !== on) this.listeners.toggle.forEach((fn) => fn(on, reason));
    this.enabled = on;
    this.resume();
  }

  /** Gọi khi video bắt đầu phát lại. */
  resume(): void {
    if (this.enabled && this.frame === null) this.frame = this.request(this.loop);
  }

  /** Lấy mẫu một lần; force để tính lại đoạn (sau khi tua). */
  tick(force = false): View {
    const t = this.host.currentTime() * 1000;
    if (force || t < this.interval.baseTime || t > this.interval.nextTime) {
      this.setInterval(intervalAt(this.keyframes, t, this.initial, this.opts));
    }
    const view = sample(this.interval, t);
    if (this.enabled) this.host.setView(view);
    return view;
  }

  private setInterval(iv: Interval): void {
    this.interval = iv;
    if (this.enabled) this.listeners.interval.forEach((fn) => fn(iv));
  }

  private request(cb: () => void): number {
    return (this.host.requestFrame ?? requestAnimationFrame)(cb);
  }

  private readonly loop = () => {
    if (!this.enabled || !this.host.isPlaying() || this.keyframes.length === 0) {
      this.frame = null;
      return;
    }
    this.tick();
    this.frame = this.request(this.loop);
  };
}
