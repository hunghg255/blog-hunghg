/**
 * Cổng chặn việc nặng khi có animation, theo ý tưởng của Telegram Web A (lib/teact/heavyAnimation.ts)
 * và hàng đợi chia lô của Telegram Web K (helpers/heavyQueue.ts). Viết lại từ đầu.
 *
 * - Ai chạy animation thì gọi begin(), xong thì gọi hàm trả về.
 * - Việc không gấp đi qua whenCalm() hoặc runChunks(): cổng đang đóng thì chờ.
 * - Mỗi lần begin() có hạn tự mở: quên gọi hàm kết thúc thì cổng cũng không đóng mãi.
 */
export interface HeavyGate {
  /** Đóng cổng. Trả về hàm kết thúc, gọi mấy lần cũng chỉ tính một. */
  begin(maxMs?: number): () => void;
  isBusy(): boolean;
  /** Chạy ngay nếu rảnh, không thì chờ cổng mở. Trả về hàm huỷ. */
  whenCalm(run: () => void): () => void;
}

export function createHeavyGate(defaultMaxMs = 1000): HeavyGate {
  let active = 0;
  const waiting = new Set<() => void>();

  const open = () => {
    // chép ra trước: một việc vừa chạy có thể đóng cổng lại hoặc xin chờ tiếp
    const batch = [...waiting];
    waiting.clear();
    for (const run of batch) {
      if (active > 0) waiting.add(run);
      else run();
    }
  };

  return {
    begin(maxMs = defaultMaxMs) {
      active++;
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (--active === 0) open();
      };
      const timer = setTimeout(end, maxMs);
      return end;
    },
    isBusy: () => active > 0,
    whenCalm(run) {
      if (active === 0) {
        run();
        return () => {};
      }
      waiting.add(run);
      return () => waiting.delete(run);
    },
  };
}

export interface ChunkOptions {
  /** mỗi frame chỉ làm việc trong chừng này mili giây (Web K: 6ms) */
  budgetMs?: number;
  nextFrame?: (run: () => void) => void;
  now?: () => number;
}

/**
 * Hàng đợi việc nhỏ: mỗi lúc chỉ một mẻ chạy, mỗi frame chỉ dùng budgetMs, và trước MỖI việc đều hỏi cổng.
 */
export function createCalmQueue(
  gate: HeavyGate,
  { budgetMs = 6, nextFrame = (run) => requestAnimationFrame(run), now = () => performance.now() }: ChunkOptions = {},
) {
  let tail: Promise<unknown> = Promise.resolve();

  const runBatch = <T, R>(items: readonly T[], work: (item: T) => R) =>
    new Promise<R[]>((resolve, reject) => {
      const results: R[] = [];
      let index = 0;
      const frame = () => {
        const startedAt = now();
        try {
          while (index < items.length) {
            if (gate.isBusy()) {
              gate.whenCalm(() => nextFrame(frame));
              return;
            }
            if (now() - startedAt >= budgetMs) {
              nextFrame(frame);
              return;
            }
            results.push(work(items[index++]));
          }
          resolve(results);
        } catch (error) {
          reject(error);
        }
      };
      nextFrame(frame);
    });

  return {
    /** Xếp một mẻ vào hàng. Một mẻ lỗi không làm kẹt mẻ sau. */
    add<T, R>(items: readonly T[], work: (item: T) => R): Promise<R[]> {
      const batch = tail.then(() => runBatch(items, work));
      tail = batch.catch(() => {});
      return batch;
    },
  };
}
