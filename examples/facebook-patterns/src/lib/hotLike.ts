/**
 * "Hot Like": nhấn giữ nút Like để nó phình to, thả ra để gửi, giữ quá lâu thì nổ.
 * Viết lại theo MessengerHotLikeButton / MessengerHotLikePreview / MessengerHotLikeUtils.
 *
 * Ý chính: kích cỡ được tính từ thời gian giữ (Date.now() - lúc bấm), không đọc từ animation.
 * Animation chỉ để nhìn; dù frame có giật hay tab bị treo, kích cỡ gửi đi vẫn đúng.
 */

export type HotLikeSize = 'small' | 'medium' | 'large';

/** Ngưỡng của bản gốc (ms): < 1s nhỏ, < 2s vừa, < 3s lớn, đủ 3s thì nổ. */
export const SIZE_TIMES = { small: 1000, medium: 2000, large: 3000 } as const;

/** Kích thước (px) của sticker gửi đi, theo bảng của bản gốc. */
export const SIZE_PX: Record<HotLikeSize, number> = { small: 35, medium: 84, large: 120 };

/**
 * Bản gốc: `getStickerIDForTime`. Lưu ý: với t >= 3000 hàm vẫn trả về "small"
 * (giá trị khởi tạo), vì trường hợp đó đã được xử lý riêng bằng hẹn giờ nổ.
 */
export function sizeForHold(ms: number): HotLikeSize {
  if (ms < SIZE_TIMES.small) return 'small';
  if (ms < SIZE_TIMES.medium) return 'medium';
  if (ms < SIZE_TIMES.large) return 'large';
  return 'small';
}

/** Bản viết lại: trả về rõ ràng "pop" khi đã quá ngưỡng, không để giá trị mặc định đánh lừa. */
export function outcomeForHold(ms: number): HotLikeSize | 'pop' {
  return ms >= SIZE_TIMES.large ? 'pop' : sizeForHold(ms);
}

/** Bóng xem trước phình từ 0 tới 80px trong 3 giây (tuyến tính, như bản gốc). */
export function previewSize(ms: number, max = 80, duration = SIZE_TIMES.large): number {
  return Math.min(max, (Math.max(0, ms) / duration) * max);
}

/** Biên độ rung (độ) theo giai đoạn: ±2° giây đầu, ±4° giây hai, ±10° giây ba. */
export function shakeAmplitude(ms: number): number {
  if (ms < SIZE_TIMES.small) return 2;
  if (ms < SIZE_TIMES.medium) return 4;
  return 10;
}

/**
 * Góc nghiêng ở thời điểm `ms`, tính trực tiếp từ thời gian (bản viết lại).
 * Bản gốc xếp sẵn 3 giây "nghiêng trái, nghiêng phải" vào hàng đợi animation ngay lúc bấm;
 * chu kỳ 150ms, 100ms, 75ms tương ứng mỗi giai đoạn.
 */
export function shakeAngle(ms: number): number {
  const period = ms < SIZE_TIMES.small ? 150 : ms < SIZE_TIMES.medium ? 100 : 75;
  const step = Math.floor(ms / period);
  return (step % 2 ? -1 : 1) * shakeAmplitude(ms);
}

export interface HoldCallbacks {
  onStart?: (since: number) => void;
  /** Thả tay: gửi sticker kích cỡ `size`, đã giữ `ms`. */
  onRelease?: (size: HotLikeSize, ms: number) => void;
  /** Giữ đủ 3s hoặc kéo chuột ra ngoài nút: nổ, không gửi gì. */
  onPop?: (reason: 'timeout' | 'leave' | 'cancel', ms: number) => void;
  /**
   * Thả tay khi đã quá 3s mà hẹn giờ nổ chưa kịp chạy (tab bận): 'pop' (bản sửa)
   * hay 'legacy' (như bản gốc: kích cỡ = sizeForHold(ms), tức "small").
   */
  lateRelease?: () => 'pop' | 'legacy';
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

/**
 * Bộ điều khiển nhấn giữ, không phụ thuộc DOM (dễ test).
 * `down()` khi bấm, `up()` khi thả, `leave()` khi chuột rời nút, `cancel()` khi hệ thống huỷ (pointercancel).
 */
export function createHoldController(cb: HoldCallbacks) {
  const now = cb.now ?? (() => Date.now());
  const setTimer = cb.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = cb.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let since = 0; // 0 = không giữ; bản gốc dùng đúng quy ước này
  let timer: unknown = null;

  const finish = () => {
    if (timer != null) clearTimer(timer);
    timer = null;
    const ms = now() - since;
    since = 0;
    return ms;
  };

  return {
    get holding() {
      return since !== 0;
    },
    elapsed() {
      return since ? now() - since : 0;
    },
    down() {
      if (since) return; // đã đang giữ (chạm bằng hai ngón, sự kiện lặp…)
      since = now();
      timer = setTimer(() => {
        if (!since) return;
        cb.onPop?.('timeout', finish());
      }, SIZE_TIMES.large);
      cb.onStart?.(since);
    },
    up() {
      if (!since) return;
      const ms = finish();
      const o = outcomeForHold(ms);
      // Hẹn giờ có thể trễ hơn 3s (tab bận). Không gửi "small" chỉ vì hẹn giờ chưa kịp chạy.
      if (o !== 'pop') cb.onRelease?.(o, ms);
      else if ((cb.lateRelease?.() ?? 'pop') === 'legacy') cb.onRelease?.(sizeForHold(ms), ms);
      else cb.onPop?.('timeout', ms);
    },
    leave() {
      if (!since) return;
      cb.onPop?.('leave', finish());
    },
    cancel() {
      if (!since) return;
      cb.onPop?.('cancel', finish());
    },
    /** Phím Enter/Space: gửi ngay sticker nhỏ, như bản gốc. */
    keyboard() {
      if (since) return;
      cb.onRelease?.('small', 0);
    },
    dispose() {
      if (timer != null) clearTimer(timer);
      timer = null;
      since = 0;
    },
  };
}

/** Hiệu ứng "bật" khi thả: phóng 1.2× rồi co 0.9× rồi về 1× (mỗi bước 100ms). */
export const SNAP_KEYFRAMES: Keyframe[] = [
  { transform: 'scale(var(--from, 1)) rotate(0deg)' },
  { transform: 'scale(1.2) rotate(var(--tilt, 30deg))', offset: 0.33 },
  { transform: 'scale(0.9) rotate(calc(var(--tilt, 30deg) / -3))', offset: 0.66 },
  { transform: 'scale(1) rotate(0deg)' },
];

// ---------------------------------------------------------------------------
// Âm thanh tổng hợp bằng Web Audio (bản gốc phát file mp3/ogg). Chỉ dùng trong demo.
// ---------------------------------------------------------------------------

export function createHotLikeSounds(getCtx: () => AudioContext | null) {
  let grow: { osc: OscillatorNode; gain: GainNode } | null = null;
  const stopGrow = () => {
    if (!grow) return;
    const ctx = grow.osc.context;
    grow.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    grow.osc.stop(ctx.currentTime + 0.1);
    grow = null;
  };
  const blip = (freq: number, dur: number, type: OscillatorType = 'sine') => {
    const ctx = getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  };
  return {
    start() {
      const ctx = getCtx();
      if (!ctx) return;
      stopGrow();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(660, ctx.currentTime + SIZE_TIMES.large / 1000);
      gain.gain.value = 0.06;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      grow = { osc, gain };
    },
    snap(size: HotLikeSize) {
      stopGrow();
      blip(size === 'small' ? 880 : size === 'medium' ? 660 : 440, 0.18);
    },
    pop() {
      stopGrow();
      blip(120, 0.25, 'square');
    },
    stop: stopGrow,
  };
}
