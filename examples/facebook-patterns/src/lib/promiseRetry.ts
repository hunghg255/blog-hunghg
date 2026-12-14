/**
 * Gộp lời gọi theo nhịp (rate limit), backoff lũy thừa và thử lại khi lỗi,
 * kèm điều kiện dừng khi truy vấn đã cũ.
 *
 * Viết lại từ ý tưởng của PromiseUtil (rateLimit, exponentialBackoff,
 * repeatWhileErrorUntil, waitOrElse, allSettled) và cách
 * MessengerSearchWebGraphQLFetcher dùng chúng trong code Facebook.
 * Đơn vị ở đây là mili giây (bản gốc dùng giây).
 */

export const sleep = (ms: number) => new Promise<void>((r) => (ms > 0 ? setTimeout(r, ms) : r()));

export interface RateLimitOptions {
  now?: () => number;
  /**
   * Bản gốc gọi nextInterval() ở MỌI lời gọi, kể cả lời gọi bị gộp, nên
   * backoff tăng theo số lần gọi chứ không theo số lần chạy. Đặt true để
   * mô phỏng đúng hành vi đó; mặc định chỉ lấy khoảng mới khi thật sự lên lịch.
   */
  chargeCoalescedCalls?: boolean;
}

/**
 * Bọc fn: các lời gọi tới trong cùng một "cửa sổ" dùng chung một promise,
 * fn chạy một lần với tham số của lời gọi CUỐI, sau ít nhất `interval` ms
 * kể từ lần chạy trước.
 */
export function rateLimit<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>, nextInterval: () => number, opts: RateLimitOptions = {}) {
  const now = opts.now ?? Date.now;
  let lastArgs: A;
  let pending: Promise<R> | null = null;
  let lastRun = -Infinity;
  let calls = 0;
  let runs = 0;
  const limited = (...args: A): Promise<R> => {
    calls++;
    lastArgs = args;
    if (opts.chargeCoalescedCalls) {
      const interval = nextInterval();
      if (!pending) pending = schedule(interval);
    } else if (!pending) {
      pending = schedule(nextInterval());
    }
    return pending;
  };
  function schedule(interval: number): Promise<R> {
    return sleep(lastRun + interval - now()).then(() => {
      lastRun = now();
      pending = null;
      runs++;
      return fn(...lastArgs);
    });
  }
  limited.stats = () => ({ calls, runs });
  return limited;
}

/** Khoảng chờ tăng theo cấp số nhân: initial, initial·factor, ... (FB: 1 s, ×√2). */
export function backoffIntervals(initial = 1000, factor = Math.SQRT2, max = Infinity) {
  let next = initial;
  return () => {
    const v = next;
    next = Math.min(max, next * factor);
    return v;
  };
}

export function exponentialBackoff<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>, initial = 1000, factor = Math.SQRT2, opts: RateLimitOptions = {}) {
  return rateLimit(fn, backoffIntervals(initial, factor), opts);
}

/**
 * Gọi fn; thành công thì báo onSuccess, lỗi thì hỏi shouldRetry rồi gọi lại
 * ngay (độ trễ phải nằm trong fn, ví dụ fn đã bọc exponentialBackoff).
 */
export function retryWhileError<R>(fn: () => R | Promise<R>, onSuccess: (r: R) => void, shouldRetry: (e: unknown) => boolean): () => Promise<R> {
  const attempt = (): Promise<R> =>
    Promise.resolve()
      .then(fn)
      .then(
        (r) => {
          onSuccess(r);
          return r;
        },
        (e) => (shouldRetry(e) ? attempt() : Promise.reject(e)),
      );
  return attempt;
}

export type SearchOutcome<R> = { kind: 'ok'; value: R; attempts: number } | { kind: 'stale'; attempts: number } | { kind: 'failed'; error: unknown; attempts: number };

/**
 * Cách Messenger dùng hai hàm trên cho ô tìm kiếm: tối đa `maxRetries` lần
 * thử lại với backoff, và bỏ hẳn (không báo lỗi, không hiện kết quả) khi
 * người dùng đã gõ sang query khác.
 */
export async function fetchWithRetry<R>(opts: {
  query: string;
  currentQuery: () => string;
  request: (query: string, attempt: number) => Promise<R>;
  maxRetries?: number;
  initialDelay?: number;
  factor?: number;
  onAttempt?: (attempt: number, at: number) => void;
}): Promise<SearchOutcome<R>> {
  const max = opts.maxRetries ?? 3;
  let attempts = 0;
  let retries = 0;
  const limited = exponentialBackoff(() => {
    attempts++;
    opts.onAttempt?.(attempts, Date.now());
    return opts.request(opts.query, attempts);
  }, opts.initialDelay ?? 1000, opts.factor ?? Math.SQRT2);
  let value: R | undefined;
  const run = retryWhileError(
    () => limited(),
    (r) => {
      value = r;
    },
    () => {
      if (opts.currentQuery() !== opts.query) return false;
      if (retries < max) {
        retries++;
        return true;
      }
      return false;
    },
  );
  try {
    await run();
  } catch (error) {
    // bản gốc bỏ promise này lơ lửng (không ai catch); ở đây trả về kết quả rõ ràng
    if (opts.currentQuery() !== opts.query) return { kind: 'stale', attempts };
    return { kind: 'failed', error, attempts };
  }
  if (opts.currentQuery() !== opts.query) return { kind: 'stale', attempts };
  return { kind: 'ok', value: value as R, attempts };
}

/** Chờ p tối đa ms; quá giờ thì gọi orElse. */
export function waitOrElse<T, U>(p: Promise<T>, ms: number, orElse: () => U): Promise<T | U> {
  let settled = false;
  const tracked = p.then(
    (v) => {
      settled = true;
      return v;
    },
    (e) => {
      settled = true;
      throw e;
    },
  );
  return Promise.race([tracked, sleep(ms).then(() => (settled ? (undefined as never) : orElse()))]);
}

export function waitAtMost<T>(p: Promise<T>, ms: number): Promise<T> {
  return waitOrElse(p, ms, () => {
    throw new Error('Promise timed out');
  });
}

/**
 * "allSettled" của PromiseUtil: chờ tất cả xong (đúng), nhưng rồi trả về
 * Promise.all, nên vẫn reject bằng lỗi đầu tiên. Khác hẳn Promise.allSettled.
 */
export function legacyAllSettled<T>(ps: Promise<T>[]): Promise<T[]> {
  const all = Promise.all(ps);
  all.catch(() => {});
  return Promise.all(ps.map((p) => p.then(undefined, () => undefined))).then(() => all);
}
