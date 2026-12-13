/**
 * Gọi API có thử lại, và với API phân trang thì mỗi lần thất bại giảm một nửa `limit`.
 *
 * - `getWithRetries`: lỗi thì chờ một khoảng cố định rồi gọi lại. `retries` là tổng số lần
 *   gọi (mặc định 5), không phải số lần gọi thêm. `onRetry(params)` chạy ngay trước mỗi lần gọi lại.
 * - `getWithCustomRetries`: như trên nhưng khoảng chờ nhân `factor` sau mỗi lần (factor 1 = cố định).
 * - `getPageWithRetries`: dùng `onRetry` để hạ `limit` xuống floor(limit / 2), tối thiểu 1. Trang
 *   lớn hay chết vì hết thời gian chờ hoặc vượt giới hạn tính toán phía server; trang nhỏ hơn thường
 *   qua được. Kết quả có `next()` để lấy trang kế với cùng chính sách.
 *
 * Một chỗ chỉnh so với bản gốc, bật/tắt được: `mutateParams` (mặc định false). Bản gốc sửa
 * thẳng object tham số của người gọi, nên `limit` đã bị hạ vẫn còn đó nếu người gọi dùng lại
 * object ấy. Ở đây mặc định làm việc trên bản sao.
 * Giữ nguyên một điểm lạ: `retries` 0 và 1 cho cùng kết quả (chỉ gọi 1 lần).
 *
 * Ý tưởng từ GraphAPIRetry trong code Ads Manager của Facebook. Đây là bản viết lại.
 */

export type Params = Record<string, unknown> & { limit?: number };

export interface RetryOptions<P extends Params> {
  /** Tổng số lần gọi, tính cả lần đầu. 0 và 1 đều là 1 lần. Mặc định 5. */
  retries?: number;
  delayMs?: number;
  /** Chỉ getWithCustomRetries dùng: khoảng chờ nhân với số này sau mỗi lần. */
  factor?: number;
  onRetry?: (params: P, attemptsLeft: number) => void;
  /** Ghi log mỗi lần thất bại. */
  onFail?: (error: unknown, attemptsLeft: number, nextDelay: number) => void;
  /** Sửa trực tiếp object tham số của người gọi như bản gốc. Mặc định false. */
  mutateParams?: boolean;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Thử lại với khoảng chờ nhân `factor` (mặc định 1, tức cố định). */
export async function getWithCustomRetries<P extends Params, R>(
  fetcher: (params: P) => Promise<R>,
  params: P,
  options: RetryOptions<P> = {},
): Promise<R> {
  const sleep = options.sleep ?? defaultSleep;
  const p = options.mutateParams ? params : ({ ...params } as P);
  let left = options.retries ?? 5;
  let delay = options.delayMs ?? 500;
  const factor = options.factor ?? 1;
  for (;;) {
    try {
      return await fetcher(p);
    } catch (error) {
      if (left) left--; // giữ đúng phép tính của bản gốc: 0 vẫn là 0
      options.onFail?.(error, left, delay);
      if (left === 0) throw error;
      await sleep(delay);
      delay *= factor;
      options.onRetry?.(p, left);
    }
  }
}

/** Thử lại với khoảng chờ cố định. */
export function getWithRetries<P extends Params, R>(fetcher: (params: P) => Promise<R>, params: P, options: Omit<RetryOptions<P>, 'factor'> = {}) {
  return getWithCustomRetries(fetcher, params, { ...options, factor: 1 });
}

export interface Page<T> {
  data: T[];
  /** Tham số cho trang kế, hoặc không có nếu đã hết. Bản gốc đọc từ URL `paging.next` của server. */
  nextParams?: Params;
  next?: () => Promise<Page<T>>;
}

/** Thất bại thì chia đôi `limit` rồi thử lại. */
export async function getPageWithRetries<T>(
  fetchPage: (params: Params) => Promise<Page<T>>,
  params: Params,
  options: Omit<RetryOptions<Params>, 'factor'> = {},
): Promise<Page<T>> {
  if (!params.limit) throw new Error('getPageWithRetries cần params.limit');
  const page = await getWithRetries(fetchPage, params, {
    ...options,
    onRetry: (p, left) => {
      p.limit = Math.max(1, Math.floor((p.limit ?? 1) / 2));
      options.onRetry?.(p, left);
    },
  });
  if (page.nextParams) {
    const nextParams = page.nextParams;
    page.next = () => getPageWithRetries(fetchPage, nextParams, options);
  }
  return page;
}
