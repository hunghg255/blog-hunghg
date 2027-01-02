/**
 * Mở nhiều đường kết nối cùng lúc, nhưng khi đường kém hơn xong trước thì chờ đường tốt hơn thêm một chút.
 * Theo ý tưởng SessionPrivate của Telegram Desktop (mtproto/session_private.cpp). Viết lại từ đầu.
 */
export interface Route<T> {
  name: string;
  /** lớn hơn là tốt hơn */
  priority: number;
  connect(signal: AbortSignal): Promise<T>;
}

export interface RaceOptions<T> {
  /** chờ đường tốt hơn thêm bao lâu, tính từ lúc đường đầu tiên xong */
  grace: number;
  /** quá mốc này mà chưa đường nào xong thì bỏ */
  timeout: number;
  /** đóng những kết nối mở được nhưng không dùng */
  close(connection: T): void;
}

export function raceRoutes<T>(routes: Route<T>[], { grace, timeout, close }: RaceOptions<T>) {
  return new Promise<{ route: Route<T>; connection: T }>((resolve, reject) => {
    const abort = new AbortController();
    const pending = new Set(routes);
    let best: { route: Route<T>; connection: T } | undefined;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const finish = (error?: Error) => {
      done = true;
      clearTimeout(graceTimer);
      clearTimeout(deadline);
      abort.abort();
      if (best) resolve(best);
      else reject(error ?? new Error('mọi đường đều hỏng'));
    };
    const deadline = setTimeout(() => finish(new Error(`không đường nào xong trong ${timeout} ms`)), timeout);

    /** Chạy lại sau mỗi lần có đường xong hoặc hỏng. */
    const settle = () => {
      const canImprove = [...pending].some((route) => !best || route.priority > best.route.priority);
      if (!canImprove) finish();
      else if (best) graceTimer ??= setTimeout(finish, grace);
    };

    if (!routes.length) finish();
    for (const route of routes) {
      route.connect(abort.signal).then(
        (connection) => {
          if (done) return close(connection); // về muộn: đóng ngay, đừng để treo
          pending.delete(route);
          if (!best || route.priority > best.route.priority) {
            if (best) close(best.connection);
            best = { route, connection };
          } else close(connection);
          settle();
        },
        () => {
          if (done) return;
          pending.delete(route);
          settle();
        },
      );
    }
  });
}

/** Mốc bỏ cuộc cho lần sau, học từ lần vừa xong: dư 25%, làm tròn lên 1, 2, 4 hoặc 8 giây. */
export function learnTimeout(took: number, min = 1000, max = 8000) {
  let next = min;
  while (next < took * 1.25 && next < max) next *= 2;
  return next;
}
