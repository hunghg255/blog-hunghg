/**
 * Đổi đích khi đang chạy dở mà không khựng: đoạn mới mang theo vận tốc của đoạn cũ, vẫn tới nơi đúng giờ.
 * Theo ý tưởng LiquidLensPositionSegment của Telegram iOS. Viết lại từ đầu.
 */
export type Easing = (t: number) => number;
export const easeInOut: Easing = (t) => t * t * (3 - 2 * t);

/** Lò xo tới hạn với ω = 7 / thời lượng thì phần mang theo tắt gần hết ngay trong đoạn chạy. */
const DECAY = 7;

export class Glide {
  readonly from: number;
  readonly to: number;
  readonly startedAt: number;
  readonly duration: number;
  private easing: Easing;
  /** phần vận tốc mà đường cong tự nó không có, phải cộng thêm */
  private carried: number;

  constructor(from: number, to: number, startedAt: number, duration: number, velocity = 0, easing: Easing = easeInOut) {
    this.from = from;
    this.to = to;
    this.startedAt = startedAt;
    this.duration = duration;
    this.easing = easing;
    const tiny = 1e-4;
    const ownVelocity = ((to - from) * (easing(tiny) - easing(0))) / tiny / duration;
    this.carried = velocity - ownVelocity;
  }

  /**
   * Độ lệch do một đơn vị vận tốc mang theo: t·e^(−ωt), tức lò xo tới hạn bị đẩy một cái.
   * Trừ đi một đa thức bậc ba để tại đúng `duration` cả độ lệch lẫn vận tốc bằng 0.
   */
  private drift(t: number) {
    const d = this.duration;
    const w = DECAY / d;
    const endValue = d * Math.exp(-DECAY);
    const endSlope = Math.exp(-DECAY) * (1 - DECAY);
    const a = (3 * endValue - endSlope * d) / d ** 2;
    const b = (endSlope - (2 * endValue) / d) / d ** 2;
    return t * Math.exp(-w * t) - (a * t ** 2 + b * t ** 3);
  }

  position(now: number) {
    const t = now - this.startedAt;
    if (t <= 0) return this.from;
    if (t >= this.duration) return this.to;
    return this.from + (this.to - this.from) * this.easing(t / this.duration) + this.carried * this.drift(t);
  }

  velocity(now: number) {
    if (now < this.startedAt || now >= this.startedAt + this.duration) return 0;
    const h = this.duration * 1e-4;
    return (this.position(now + h) - this.position(Math.max(this.startedAt, now - h))) / (now + h - Math.max(this.startedAt, now - h));
  }

  /** Đổi đích ngay lúc này. Đoạn cũ bỏ đi, chỉ vị trí và vận tốc đi tiếp. */
  retarget(to: number, now: number, duration = this.duration) {
    return new Glide(this.position(now), to, now, duration, this.velocity(now), this.easing);
  }
}
