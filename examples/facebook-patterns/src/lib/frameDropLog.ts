/**
 * Đo chất lượng một animation: đếm khung hình đã vẽ, xếp các lần rớt khung theo cỡ (1, 2–3, 4–7, 8+),
 * tính thời lượng trừ thời gian tạm dừng, và gửi một bản tóm tắt khi animation kết thúc.
 *
 * - Bộ vẽ gọi `addFrame()` sau mỗi lần vẽ, và `addFrameDrop(n)` với n = round(delta / khung − 1) khi
 *   khoảng giữa hai lần vẽ dài hơn một khung (xem `droppedFrames`).
 * - `start()` lần đầu ghi mốc; gọi sau `pause()` thì dời mốc đi đúng khoảng đã dừng. `finish()` cũng trừ
 *   khoảng dừng đang dở. Thời lượng tối thiểu 1 ms.
 * - Bản gốc báo `frame_rate = 60` khi không vẽ được khung nào, và cố định `display_refresh_rate = 60`
 *   dù màn hình 120 Hz. Ở đây không có khung thì `frameRate` là 0, và tần số màn hình là tham số.
 * - `onNextFrame(cb)` gọi `cb` một lần ở khung vẽ kế tiếp (ví dụ để đo thời gian tới khung đầu).
 *
 * Ý tưởng từ KeyframesPerformanceLog của Facebook. Đây là bản viết lại.
 */

export interface FrameReport {
  durationMs: number;
  frames: number;
  frameRate: number;
  refreshHz: number;
  drops: { one: number; two: number; four: number; eight: number };
}

/** Số khung bị rớt giữa hai lần vẽ cách nhau `deltaMs`. */
export function droppedFrames(deltaMs: number, refreshHz = 60): number {
  return Math.max(0, Math.round(deltaMs / (1000 / refreshHz) - 1));
}

export class FrameDropLog {
  private frames = 0;
  private startAt = -1;
  private pausedAt = -1;
  private drops = { one: 0, two: 0, four: 0, eight: 0 };
  private next: (() => void) | null = null;
  private onFinish: (r: FrameReport) => void;
  private now: () => number;
  private refreshHz: number;
  private legacyNoFrames: boolean;

  constructor(onFinish: (r: FrameReport) => void, o: { now?: () => number; refreshHz?: number; legacyNoFrames?: boolean } = {}) {
    this.onFinish = onFinish;
    this.now = o.now ?? (() => performance.now());
    this.refreshHz = o.refreshHz ?? 60;
    this.legacyNoFrames = o.legacyNoFrames ?? false;
  }

  get state(): 'idle' | 'running' | 'paused' {
    return this.startAt < 0 ? 'idle' : this.pausedAt >= 0 ? 'paused' : 'running';
  }

  onNextFrame(cb: () => void) {
    this.next = cb;
  }

  start() {
    const t = this.now();
    if (this.startAt < 0) this.startAt = t;
    else if (this.pausedAt >= 0) {
      this.startAt += t - this.pausedAt;
      this.pausedAt = -1;
    }
  }

  pause() {
    if (this.pausedAt < 0 && this.startAt >= 0) this.pausedAt = this.now();
  }

  reset() {
    this.frames = 0;
    this.drops = { one: 0, two: 0, four: 0, eight: 0 };
    this.startAt = -1;
    this.pausedAt = -1;
  }

  addFrame() {
    this.frames++;
    const cb = this.next;
    this.next = null;
    cb?.();
  }

  addFrameDrop(n: number) {
    if (n >= 8) this.drops.eight++;
    else if (n >= 4) this.drops.four++;
    else if (n >= 2) this.drops.two++;
    else if (n >= 1) this.drops.one++;
  }

  finish(): FrameReport | null {
    if (this.startAt < 0) return null;
    const t = this.now();
    const paused = this.pausedAt >= 0 ? t - this.pausedAt : 0;
    const durationMs = Math.max(Math.floor(t - this.startAt - paused), 1);
    const frameRate = this.frames ? (this.frames / durationMs) * 1000 : this.legacyNoFrames ? 60 : 0;
    const r: FrameReport = { durationMs, frames: this.frames, frameRate, refreshHz: this.refreshHz, drops: { ...this.drops } };
    this.onFinish(r);
    this.reset();
    return r;
  }
}
