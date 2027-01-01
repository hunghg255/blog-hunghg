/**
 * Hạn mức CPU cho code không đáng tin: cửa sổ trượt chia ô, tiêu quá thì ghi nợ. Theo ý tưởng của bộ chạy widget
 * trong Telegram Web A (lib/widget-sandbox/src/host/cpu-budget.ts). Viết lại từ đầu.
 *
 * Việc hoãn được thì hoãn chứ không bỏ và không giết. Việc do người dùng gây ra thì luôn chạy.
 */
export interface CpuBudgetOptions {
  /** được tiêu chừng này mili giây... */
  quotaMs?: number;
  /** ...trong mỗi cửa sổ dài chừng này */
  windowMs?: number;
  buckets?: number;
  /** nợ tối đa, để một lần lỡ tay không bị phạt mãi */
  maxDebtMs?: number;
}

export type Decision = { run: true } | { run: false; retryAt: number };

export class CpuBudget {
  private readonly quota: number;
  private readonly size: number;
  private readonly count: number;
  private readonly maxDebt: number;
  /** số thứ tự ô -> mili giây đã tiêu trong ô đó */
  private spent = new Map<number, number>();
  private debt = 0;
  private settledAt = -Infinity;

  constructor({ quotaMs = 300, windowMs = 1000, buckets = 10, maxDebtMs = quotaMs }: CpuBudgetOptions = {}) {
    this.quota = quotaMs;
    this.count = buckets;
    this.size = windowMs / buckets;
    this.maxDebt = maxDebtMs;
  }

  /** Trước khi chạy. Việc `urgent` (bấm, gõ phím) không bao giờ bị hoãn. */
  decide(now: number, urgent = false): Decision {
    if (urgent || this.used(now) < this.quota) return { run: true };
    // sớm nhất là lúc ô có tiêu cũ nhất trôi khỏi cửa sổ
    const oldest = Math.min(...this.spent.keys());
    return { run: false, retryAt: Math.max(now + 1, (oldest + this.count) * this.size) };
  }

  /** Sau khi chạy: ghi số mili giây vừa tiêu. */
  record(now: number, ms: number) {
    this.settle(now);
    if (!(ms > 0)) return;
    const bucket = this.bucketAt(now);
    const room = Math.max(0, this.quota - this.windowSum(bucket) - this.debt);
    const paid = Math.min(ms, room);
    this.add(bucket, paid);
    this.debt = Math.min(this.maxDebt, this.debt + ms - paid);
  }

  /** Tổng đang bị tính: trong cửa sổ cộng với nợ. */
  used(now: number) {
    this.settle(now);
    return this.windowSum(this.bucketAt(now)) + this.debt;
  }

  getDebt() {
    return this.debt;
  }

  /** Nợ được trả dần: mỗi khi có ô cũ trôi ra, phần trống đó bị nợ chiếm trước. */
  private settle(now: number) {
    const current = this.bucketAt(now);
    if (this.debt > 0) {
      const from = Math.max(this.settledAt + 1, current - this.count * 4);
      for (let bucket = from; bucket <= current && this.debt > 0; bucket++) {
        const pay = Math.min(this.debt, Math.max(0, this.quota - this.windowSum(bucket)));
        this.add(bucket, pay);
        this.debt -= pay;
      }
    }
    for (const bucket of this.spent.keys()) if (bucket <= current - this.count) this.spent.delete(bucket);
    this.settledAt = Math.max(this.settledAt, current);
  }

  private bucketAt(now: number) {
    return Math.floor(now / this.size);
  }

  private windowSum(last: number) {
    let sum = 0;
    for (const [bucket, ms] of this.spent) if (bucket > last - this.count && bucket <= last) sum += ms;
    return sum;
  }

  private add(bucket: number, ms: number) {
    if (ms > 0) this.spent.set(bucket, (this.spent.get(bucket) ?? 0) + ms);
  }
}

/** Bọc quanh một hàm chạy lặp lại: tự hỏi hạn mức, tự đo, tự hẹn lại. */
export function createThrottledRunner(
  budget: CpuBudget,
  { now = () => performance.now(), setTimer = (run: () => void, ms: number) => void setTimeout(run, ms) } = {},
) {
  const run = (task: () => void, urgent = false) => {
    const decision = budget.decide(now(), urgent);
    if (!decision.run) {
      setTimer(() => run(task), decision.retryAt - now());
      return;
    }
    const startedAt = now();
    try {
      task();
    } finally {
      budget.record(now(), now() - startedAt);
    }
  };
  return run;
}
