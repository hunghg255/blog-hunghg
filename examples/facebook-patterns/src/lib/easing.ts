/**
 * Viết lại ý tưởng của module `Ease` (facebook.com): mọi đường cong easing dựng từ vài phép biến đổi.
 * - Hàm "in" là gốc; "out" là phản chiếu qua tâm: out(t) = 1 − in(1 − t);
 * - "inOut" ghép nửa đầu của in với nửa sau của out;
 * - họ lũy thừa (quad, cubic, quart...) sinh từ một hàm makePowerIn(n);
 * - back (vượt quá rồi quay lại), elastic (dao động tắt dần), bounce (nảy) có tham số.
 * Khác bản gốc: bản gốc làm tròn lũy thừa về 4 chữ số và expoOut(1) = 1 − 2^-10 ≈ 0.999;
 * bản viết lại kẹp hai đầu để mọi đường cong đi qua đúng (0, 0) và (1, 1).
 */

export type Ease = (t: number) => number;

/** Bọc một đường cong để t ≤ 0 trả 0 và t ≥ 1 trả 1, đúng tuyệt đối ở hai đầu. */
export function pinEnds(f: Ease): Ease {
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : f(t));
}

/** out(t) = 1 − in(1 − t): chậm dần thay vì nhanh dần. */
export function reflect(easeIn: Ease): Ease {
  return (t) => 1 - easeIn(1 - t);
}

/** Nửa đầu chạy `easeIn` nén vào [0, 0.5], nửa sau chạy bản phản chiếu nén vào [0.5, 1]. */
export function inOutOf(easeIn: Ease): Ease {
  const out = reflect(easeIn);
  return (t) => (t < 0.5 ? easeIn(t * 2) / 2 : 0.5 + out(t * 2 - 1) / 2);
}

export function makePowerIn(n: number): Ease {
  return pinEnds((t) => Math.pow(t, n));
}
export function makePowerOut(n: number): Ease {
  return pinEnds(reflect(makePowerIn(n)));
}
export function makePowerInOut(n: number): Ease {
  return pinEnds(inOutOf(makePowerIn(n)));
}

export const linear: Ease = (t) => t;
export const quadIn = makePowerIn(2);
export const quadOut = makePowerOut(2);
export const quadInOut = makePowerInOut(2);
export const cubicIn = makePowerIn(3);
export const cubicOut = makePowerOut(3);
export const cubicInOut = makePowerInOut(3);

export const sineIn: Ease = pinEnds((t) => 1 - Math.cos((t * Math.PI) / 2));
export const sineOut: Ease = pinEnds((t) => Math.sin((t * Math.PI) / 2));
export const sineInOut: Ease = pinEnds((t) => -(Math.cos(Math.PI * t) - 1) / 2);

/** 2^(10(t−1)) không bằng 0 ở t = 0 (≈ 0.001), nên phải kẹp đầu. */
export const expoIn: Ease = pinEnds((t) => Math.pow(2, 10 * (t - 1)));
export const expoOut: Ease = pinEnds(reflect((t) => Math.pow(2, 10 * (t - 1))));
export const expoInOut: Ease = pinEnds(inOutOf((t) => Math.pow(2, 10 * (t - 1))));

export const circIn: Ease = pinEnds((t) => 1 - Math.sqrt(1 - t * t));
export const circOut: Ease = pinEnds(reflect(circIn));
export const circInOut: Ease = pinEnds(inOutOf(circIn));

/** back: lùi xuống dưới 0 một chút rồi mới đi tới. s càng lớn lùi càng sâu (1.70158 ≈ lùi 10%). */
export function makeBackIn(s = 1.70158): Ease {
  return pinEnds((t) => t * t * ((s + 1) * t - s));
}
export function makeBackOut(s = 1.70158): Ease {
  return pinEnds(reflect(makeBackIn(s)));
}
/** Bản gốc nhân s với 1.525 cho inOut để độ vượt mỗi nửa trông bằng bản một chiều. */
export function makeBackInOut(s = 1.70158): Ease {
  return pinEnds(inOutOf(makeBackIn(s * 1.525)));
}

/** bounce out kinh điển: bốn cung parabol, hằng 7.5625 và 2.75 (trích Robert Penner). */
export const bounceOut: Ease = pinEnds((t) => {
  const k = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return k * t * t;
  if (t < 2 / d) return k * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return k * (t -= 2.25 / d) * t + 0.9375;
  return k * (t -= 2.625 / d) * t + 0.984375;
});
export const bounceIn: Ease = pinEnds(reflect(bounceOut));

/**
 * Nảy `bounces` lần, dựng từ |cos|: biên độ giảm theo (1 − t)² và tần số cố định.
 * Ý giống makeBounceOut(n) của bản gốc, công thức là của tôi.
 */
export function makeBounceOut(bounces = 3): Ease {
  const n = Math.max(1, Math.round(bounces));
  return pinEnds((t) => 1 - Math.abs(Math.cos(t * Math.PI * (n + 0.5))) * (1 - t) * (1 - t));
}

/**
 * Dao động tắt dần quanh 1. amplitude < 1 bị nâng lên 1 (như bản gốc: c = max(1, a)),
 * period là chu kỳ tính theo tỉ lệ thời lượng.
 */
export function makeElasticOut(amplitude = 1, period = 0.3): Ease {
  const a = Math.max(1, amplitude);
  const s = (period / (2 * Math.PI)) * Math.asin(1 / a);
  return pinEnds((t) => a * Math.pow(2, -10 * t) * Math.sin(((t - s) * (2 * Math.PI)) / period) + 1);
}
export function makeElasticIn(amplitude = 1, period = 0.3): Ease {
  return pinEnds(reflect(makeElasticOut(amplitude, period)));
}

export const backIn = makeBackIn();
export const backOut = makeBackOut();
export const backInOut = makeBackInOut();
export const elasticOut = makeElasticOut();
export const elasticIn = makeElasticIn();

/** Lấy mẫu đều n + 1 điểm (để vẽ, so sánh hoặc xuất ra keyframes CSS linear()). */
export function sample(f: Ease, n = 20): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(f(i / n));
  return out;
}

export interface Shape {
  /** Nhỏ nhất và lớn nhất trên [0, 1]: vượt khỏi [0, 1] nghĩa là có lùi hoặc vượt quá. */
  min: number;
  max: number;
  /** Không bao giờ đi lùi. */
  monotonic: boolean;
  /** Số lần đổi chiều (bounce, elastic có nhiều). */
  turns: number;
}

export function shapeOf(f: Ease, n = 400): Shape {
  const ys = sample(f, n);
  let min = Infinity;
  let max = -Infinity;
  let turns = 0;
  let dir = 0;
  for (let i = 0; i < ys.length; i++) {
    min = Math.min(min, ys[i]);
    max = Math.max(max, ys[i]);
    if (i === 0) continue;
    const d = Math.sign(ys[i] - ys[i - 1]);
    if (d !== 0 && dir !== 0 && d !== dir) turns++;
    if (d !== 0) dir = d;
  }
  return { min, max, monotonic: turns === 0 && ys[ys.length - 1] >= ys[0], turns };
}

/** Xuất chuỗi `linear(...)` của CSS Easing Level 2 để dùng đường cong ngay trong CSS. */
export function toCssLinear(f: Ease, n = 20): string {
  return `linear(${sample(f, n)
    .map((v) => +v.toFixed(4))
    .join(', ')})`;
}

export const catalog: Record<string, Ease> = {
  linear,
  quadIn,
  quadOut,
  quadInOut,
  cubicIn,
  cubicOut,
  cubicInOut,
  sineIn,
  sineOut,
  sineInOut,
  expoIn,
  expoOut,
  expoInOut,
  circIn,
  circOut,
  circInOut,
  backIn,
  backOut,
  backInOut,
  elasticIn,
  elasticOut,
  bounceIn,
  bounceOut,
};
