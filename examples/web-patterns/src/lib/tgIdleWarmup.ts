/**
 * Làm nóng trước những thứ tốn công ở lần dùng đầu tiên (biên dịch shader, nạp module), theo ý tưởng
 * warmFirstInteractions của Telegram Web K. Viết lại từ đầu.
 *
 * - Chỉ bắt đầu sau một khoảng yên, và lùi lại mỗi khi người dùng chạm vào trang.
 * - Mỗi lượt làm đúng một bước, rồi đo bước đó làm khựng bao lâu.
 * - Khựng nhiều thì nghỉ lâu: nghỉ gấp đôi thời gian khựng, kẹp trong khoảng 300 tới 800ms.
 */
export interface WarmupOptions {
  startQuietMs?: number;
  inputQuietMs?: number;
  /** khựng dưới mức này coi như không, làm tiếp luôn */
  stallThresholdMs?: number;
  restMs?: readonly [min: number, max: number];
  onStep?: (info: { index: number; stallMs: number; restMs: number }) => void;
  onDone?: () => void;
  env?: WarmupEnv;
}

/** Tách ra để test được bằng đồng hồ giả. */
export interface WarmupEnv {
  now(): number;
  setTimer(run: () => void, ms: number): () => void;
  /** gọi lại khi trình duyệt rảnh */
  idle(run: () => void): () => void;
  /** đo thời gian từ lúc này tới khi khung kế tiếp được vẽ */
  measureStall(work: () => void, done: (stallMs: number) => void): void;
}

const browserEnv: WarmupEnv = {
  now: () => performance.now(),
  setTimer(run, ms) {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
  idle(run) {
    if (typeof requestIdleCallback !== 'function') return browserEnv.setTimer(run, 50);
    const id = requestIdleCallback(run, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  },
  measureStall(work, done) {
    requestAnimationFrame(() => {
      const startedAt = performance.now();
      work();
      // khung kế tiếp chỉ tới sau khi việc vừa rồi (kể cả phần GPU chạy đồng bộ) đã xong
      requestAnimationFrame(() => done(performance.now() - startedAt));
    });
  },
};

export function restAfter(stallMs: number, threshold: number, [min, max]: readonly [number, number]) {
  if (stallMs < threshold) return 0;
  return Math.min(max, Math.max(min, Math.round(stallMs * 2)));
}

export function createIdleWarmup(steps: readonly (() => void)[], options: WarmupOptions = {}) {
  const { startQuietMs = 2500, inputQuietMs = 1500, stallThresholdMs = 50, restMs = [300, 800], onStep, onDone } = options;
  const env = options.env ?? browserEnv;
  let index = 0;
  let quietAt = env.now() + startQuietMs;
  let stopped = false;
  let running = false;
  let cancel = () => {};

  const schedule = () => {
    cancel();
    if (stopped) return;
    const wait = quietAt - env.now();
    cancel = wait > 0 ? env.setTimer(schedule, wait) : env.idle(run);
  };

  const run = () => {
    if (stopped || running) return;
    // vừa có thao tác trong lúc chờ rảnh
    if (env.now() < quietAt) return schedule();
    if (index >= steps.length) {
      stopped = true;
      onDone?.();
      return;
    }
    running = true;
    const current = index++;
    env.measureStall(steps[current], (stallMs) => {
      running = false;
      const rest = restAfter(stallMs, stallThresholdMs, restMs);
      quietAt = Math.max(quietAt, env.now() + rest);
      onStep?.({ index: current, stallMs, restMs: rest });
      schedule();
    });
  };

  schedule();

  return {
    /** Gọi khi có pointerdown, keydown, wheel, scroll: dời việc làm nóng ra sau. */
    noteInput() {
      quietAt = Math.max(quietAt, env.now() + inputQuietMs);
      if (!running) schedule();
    },
    stop() {
      stopped = true;
      cancel();
    },
    progress: () => index,
  };
}
