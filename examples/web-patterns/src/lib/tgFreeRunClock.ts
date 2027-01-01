/**
 * Worker tự giữ nhịp, luồng chính tự suy ra đang ở khung nào. Theo ý tưởng "free run" trong player Lottie của
 * Telegram Web K (lib/lottie/lottiePlayer.ts, tlottie.worker.ts). Viết lại từ đầu, không dùng code gốc.
 */
export interface Playback {
  minFrame: number;
  maxFrame: number;
  /** mỗi nhịp nhảy mấy khung (bỏ bớt khung để hạ fps) */
  step: number;
  direction: 1 | -1;
  loop: boolean;
  intervalMs: number;
}

export interface Epoch {
  frame: number;
  time: number;
}

/** Một nhịp của đồng hồ. Worker dùng đúng hàm này: luật sang vòng phải giống hệt ở hai bên. */
export function nextFrame(frame: number, { minFrame, maxFrame, step, direction, loop }: Playback) {
  const next = frame + step * direction;
  if (next > maxFrame) return loop ? minFrame : maxFrame;
  if (next < minFrame) return loop ? maxFrame : minFrame;
  return next;
}

/**
 * Khung ở thời điểm `now`, tính thẳng từ mốc chứ không lặp từng nhịp.
 * Không dùng `(frame + ticks) % length`: khi `step` không chia hết độ dài, mỗi vòng thật ngắn hơn
 * số khung, và phép chia lấy dư sẽ lệch dần.
 */
export function estimateFrame(epoch: Epoch, now: number, playback: Playback) {
  const { minFrame, maxFrame, step, direction, loop, intervalMs } = playback;
  const ticks = Math.max(0, Math.floor((now - epoch.time) / intervalMs));
  const forwards = direction === 1;
  const room = forwards ? maxFrame - epoch.frame : epoch.frame - minFrame;
  const ticksToWrap = Math.floor(room / step) + 1;
  if (ticks < ticksToWrap) return epoch.frame + ticks * step * direction;
  if (!loop) return forwards ? maxFrame : minFrame;

  const ticksPerLap = Math.floor((maxFrame - minFrame) / step) + 1;
  const offset = ((ticks - ticksToWrap) % ticksPerLap) * step;
  return forwards ? minFrame + offset : maxFrame - offset;
}

/** Cách tính ngây thơ, để so sánh trong demo và test. */
export function estimateFrameNaive(epoch: Epoch, now: number, { minFrame, maxFrame, step, intervalMs }: Playback) {
  const ticks = Math.floor((now - epoch.time) / intervalMs);
  return minFrame + ((epoch.frame - minFrame + ticks * step) % (maxFrame - minFrame + 1));
}
