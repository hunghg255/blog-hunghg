---
title: 'Học từ Facebook #133: Gộp lời gọi theo nhịp, backoff căn bậc hai của 2, và thử lại có điều kiện dừng'
description: 'PromiseUtil của Facebook có một hàm rateLimit vài dòng: các lời gọi tới trong lúc chờ dùng chung một promise, hàm thật chạy một lần với tham số của lời gọi cuối. exponentialBackoff chỉ là rateLimit với khoảng chờ nhân √2 mỗi lần. Ô tìm kiếm Messenger ghép nó với repeatWhileErrorUntil để thử lại tối đa 3 lần, dừng ngay khi người dùng đã gõ sang query khác. Bài này đi qua từng hàm, cách tính khoảng chờ, và vài chỗ dễ hiểu nhầm như allSettled vẫn reject.'
date: '2026-12-13T22:50'
series: facebook
seriesOrder: 133
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-promise-rate-limit-retry.png
tags: ['facebook', 'promise', 'retry', 'backoff', 'async']
---

Bài [#86](/blogs/facebook-retry-backoff-schedules) đã đi qua các lịch thử lại của Facebook: backoff có trần, dãy Fibonacci, báo lỗi cho CDN. Bài này nhìn vào một module nhỏ hơn và được dùng rộng hơn: `PromiseUtil`, bộ hàm tiện ích cho promise mà nhiều phần của trang dùng chung.

Ba hàm đáng chú ý nhất ghép với nhau thành một mẫu hoàn chỉnh:

- `rateLimit`: gộp các lời gọi dồn dập thành một lần chạy, giữ khoảng cách tối thiểu giữa hai lần chạy.
- `exponentialBackoff`: chính là `rateLimit` với khoảng cách tăng dần.
- `repeatWhileErrorUntil`: gọi lại khi lỗi, cho tới khi một hàm kiểm tra bảo dừng.

Ô tìm kiếm Messenger dùng cả ba cho mỗi yêu cầu tìm kiếm gửi lên server.

> [!TIP]
> **Tóm tắt**
> - **`rateLimit(fn, nextInterval)`**: lời gọi đầu tiên mở một "cửa sổ"; mọi lời gọi tới trước khi cửa sổ đóng nhận **cùng một promise**, và `fn` chạy một lần với tham số của lời gọi **cuối**.
> - **Khoảng chờ tính từ lúc bắt đầu lần chạy trước**, không phải lúc nó xong. Lần đầu tiên chạy ngay.
> - **`exponentialBackoff`** = `rateLimit` với khoảng chờ 1, √2, 2, 2√2… giây: nhân đôi sau mỗi **hai** lần, mềm hơn nhân đôi mỗi lần.
> - **`repeatWhileErrorUntil(fn, onSuccess, shouldRetry)`** gọi lại `fn` **ngay** khi lỗi; độ trễ nằm trong `fn` vì `fn` đã được bọc backoff.
> - **Messenger**: tối đa 3 lần thử lại, và dừng im lặng khi query đã cũ. Promise cuối cùng không ai bắt lỗi.
> - **`PromiseUtil.allSettled`** chờ tất cả xong rồi trả về `Promise.all`, nên **vẫn reject**: khác hẳn `Promise.allSettled` của chuẩn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/promise-retry" title="Demo promise-retry" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/promise-retry" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/promiseRetry.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/promiseRetry.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

`PromiseUtil` (`198.js`) xuất mười sáu hàm: `allSettled`, `allSettledInSeries`, `exponentialBackoff`, `forEach`, `forEachError`, `iterateUntil`, `pollUntil`, `rateLimit`, `rateLimitWithLastResult`, `repeatUntil`, `repeatWhileErrorUntil`, `series`, `wait`, `waitAtMost`, `waitOrElse` và `pollUntilImpl`. Phần lớn là vài dòng. Đơn vị thời gian là **giây** (`wait(1.5)` chờ 1,5 giây), khác với thói quen mili giây của JavaScript.

Ô tìm kiếm Messenger (`MessengerSearchWebGraphQLFetcher` trong `85.js`) gửi nhiều nhóm yêu cầu cho một query: trang, người dùng và nhóm, phòng, tin nhắn. Mỗi nhóm có cùng một khuôn:

```js
this.retries = 0;
const run = PromiseUtil.exponentialBackoff(() => Promise.all(WebGraphQL.execAll(requests)));
PromiseUtil.repeatWhileErrorUntil(
  run,
  (result) => this.onResults(result, query, onEntries),
  (error) => this.shouldRetry(error, query, onError),
)();
```

Và hàm quyết định có thử lại không:

```js
shouldRetry(error, query, onError) {
  if (query === this.getCurrentQuery()) {
    if (this.retries < 3) { this.retries += 1; return true; }
    onError(error);
  }
  return false;
}
```

Ba điều kiện gói trong mấy dòng này: còn đúng query thì mới thử lại, tối đa 3 lần, hết lượt thì báo lỗi. Query đã cũ thì không thử lại **và không báo lỗi**: người dùng đã gõ sang chữ khác, lỗi của query cũ không còn ý nghĩa gì với họ. Hàm xử lý kết quả cũng kiểm tra query hiện tại trước khi hiển thị, nên kết quả về muộn của query cũ bị bỏ qua.

## Bên trong: `rateLimit`

Viết lại với tên biến dễ đọc, đơn vị giây như bản gốc:

```js
function rateLimit(fn, nextInterval) {
  let lastArgs = [];
  let pending;
  let lastRun = 0;
  return (...args) => {
    const interval = nextInterval();          // gọi ở MỌI lời gọi
    lastArgs = args;
    pending ??= wait(lastRun + interval - Date.now() / 1000).then(() => {
      lastRun = Date.now() / 1000;
      pending = undefined;
      return fn(...lastArgs);
    });
    return pending;
  };
}
```

Bốn hành vi rút ra từ mấy dòng này:

1. **Lần đầu chạy ngay.** `lastRun` bắt đầu bằng 0, nên `0 + interval − now` là một số âm rất lớn và `wait` trả về promise đã xong.
2. **Gộp lời gọi.** Trong lúc `pending` còn đó, lời gọi mới chỉ cập nhật `lastArgs` và nhận lại cùng promise. Mười lời gọi trong cửa sổ cho ra **một** lần chạy, với tham số của lời gọi thứ mười, và cả mười người gọi nhận cùng một kết quả.
3. **Khoảng cách tính từ lúc bắt đầu.** `lastRun` được đặt ngay trước khi gọi `fn`, không phải khi `fn` xong. Nếu `fn` mất 3 giây mà khoảng là 1 giây, lần chạy kế có thể bắt đầu ngay khi lần trước vừa xong.
4. **`nextInterval` được gọi ở mọi lời gọi**, kể cả lời gọi bị gộp. Với khoảng cố định thì không sao. Với `exponentialBackoff` thì mỗi lời gọi bị gộp cũng đẩy khoảng chờ lên một bậc, dù không có lần chạy nào thêm.

Điểm 4 không ảnh hưởng ô tìm kiếm Messenger, vì mỗi lần tìm tạo một hàm bọc mới và chỉ vòng thử lại gọi nó, tuần tự. Nhưng nếu ai đó dùng `exponentialBackoff` để bọc một hàm được gọi dồn dập (lưu nháp khi gõ chẳng hạn), khoảng chờ sẽ tăng theo số lần gõ phím chứ không theo số lần lưu.

Hàm anh em `rateLimitWithLastResult` làm ngược lại: lời gọi đầu chạy ngay và kết quả được nhớ, các lời gọi trong khoảng chờ sau đó nhận **kết quả cũ** mà không chạy. Đó là throttle cạnh đầu, còn `rateLimit` là throttle cạnh cuối với tham số mới nhất.

## Bên trong: backoff nhân √2

```js
function exponentialBackoff(fn, factor = Math.sqrt(2), initial = 1) {
  let next = initial;
  return rateLimit(fn, () => { const v = next; next *= factor; return v; });
}
```

Khoảng chờ đi theo dãy 1, 1,41, 2, 2,83, 4, 5,66… giây. Nhân √2 mỗi lần nghĩa là nhân đôi sau mỗi hai lần. So với nhân đôi mỗi lần (1, 2, 4, 8…), dãy này cho thêm một lần thử ở giữa mỗi bậc, hợp với lỗi thoáng qua của mạng di động: lần thử thứ hai tới sớm hơn, nhưng sau năm sáu lần vẫn lùi đủ xa để không dồn tải lên server.

Ghép với cách `rateLimit` tính khoảng cách, lịch thử lại của Messenger là:

| Lần | Bắt đầu sau lần trước | Ghi chú |
| --- | --- | --- |
| 1 | ngay | `lastRun = 0` |
| 2 | √2 ≈ 1,41 giây | tính từ lúc lần 1 **bắt đầu** |
| 3 | 2 giây | |
| 4 | 2√2 ≈ 2,83 giây | lần thử lại cuối cùng |

Nếu yêu cầu thất bại sau 2 giây, lần 2 bắt đầu ngay khi lần 1 thất bại, vì 1,41 giây tính từ lúc bắt đầu đã trôi qua. Khoảng chờ thật vì vậy ngắn hơn số ghi trên lịch, và có thể bằng 0 với yêu cầu chậm. Bản viết lại đo với khoảng gốc 40 ms và yêu cầu thất bại ngay: các lần bắt đầu cách nhau 57, 80, 114 ms, đúng 40√2, 80 và 80√2.

Không có ngẫu nhiên (jitter) trong dãy. Khi một sự cố làm hàng nghìn trình duyệt cùng lỗi một lúc, chúng thử lại cùng nhịp. Với ô tìm kiếm thì không đáng lo vì mỗi người gõ một lúc khác nhau; với kết nối nền thì cần jitter, như bài #86 đã nói.

## Bên trong: `repeatWhileErrorUntil`

```js
function repeatWhileErrorUntil(fn, onSuccess, shouldRetry) {
  const attempt = () => Promise.resolve(fn()).then(
    (result) => { onSuccess(result); return result; },
    (error) => (shouldRetry(error) ? attempt() : Promise.reject(error)),
  );
  return attempt;
}
```

Gọi `fn`; thành công thì báo; lỗi thì hỏi `shouldRetry`, đúng thì gọi lại **ngay**. Không có độ trễ trong hàm này. Đó là thiết kế có chủ ý: độ trễ là việc của `fn`, và `fn` ở đây là hàm đã bọc `exponentialBackoff`, nên gọi lại ngay nghĩa là xếp vào cửa sổ kế tiếp của backoff.

Tách như vậy cho phép ghép tự do: cùng một vòng thử lại dùng được với backoff, với khoảng cố định (`rateLimit(fn, () => 2)`), hay không chờ gì.

Ở Messenger, promise trả về từ `repeatWhileErrorUntil(...)()` không được gán cho ai và không có `.catch`. Khi hết lượt thử lại hoặc query đã cũ, nó bị reject và trình duyệt ghi một "unhandled promise rejection". Lỗi đã được báo qua `onError` (với trường hợp hết lượt), nên đây chỉ là tiếng ồn trong console và trong hệ thống giám sát lỗi, nhưng tiếng ồn đó che các lỗi thật.

## Bên trong: các hàm nhỏ còn lại

- **`allSettled(promises)`** chờ mọi promise xong (bằng cách nuốt lỗi từng cái), rồi trả về `Promise.all(promises)` đã tạo từ trước. Kết quả: nó chờ đủ như `Promise.allSettled`, nhưng vẫn reject với lỗi đầu tiên như `Promise.all`. Tên dễ gây hiểu nhầm. Hàm này có từ trước khi `Promise.allSettled` vào chuẩn (ES2020), và ý của nó là "đừng reject sớm khi còn promise đang chạy", không phải "đừng reject".
- **`waitOrElse(promise, seconds, orElse)`** đua promise với một bộ hẹn giờ; hết giờ mà promise chưa xong thì gọi `orElse`. Một cờ ghi lại promise đã xong chưa, để bộ hẹn giờ về sau không gọi `orElse` thừa. `waitAtMost` là `waitOrElse` với `orElse` ném lỗi "Promise timed out". Promise gốc không bị huỷ, nó vẫn chạy tiếp.
- **`pollUntil(fn, seconds)`** gọi `fn` (đồng bộ) mỗi chu kỳ bằng `setInterval` tới khi `fn` trả giá trị truthy; `fn` ném lỗi thì promise reject. Interval được dọn trong `finally`, nên không rò rỉ dù kết thúc kiểu nào. Lần gọi đầu tiên chỉ xảy ra sau một chu kỳ, không phải ngay.
- **`series`**, **`allSettledInSeries`**, **`iterateUntil`**, **`repeatUntil`** là các vòng lặp promise tuần tự: `reduce` với `.then`, hay đệ quy tới khi điều kiện đúng.

## Viết lại

::: spoiler `src/lib/promiseRetry.ts`: rateLimit, exponentialBackoff, retryWhileError, fetchWithRetry, waitOrElse

```ts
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
```

:::

## Đi qua code

- **Đơn vị mili giây** thay cho giây, để hợp với `setTimeout`.
- **`rateLimit`** nhận thêm `now` (đồng hồ giả cho test) và `chargeCoalescedCalls`: mặc định chỉ lấy khoảng mới khi thật sự lên lịch một lần chạy; bật lên thì gọi `nextInterval` ở mọi lời gọi như bản gốc. `stats()` trả số lời gọi và số lần chạy để demo hiển thị.
- **`backoffIntervals`** tách bộ sinh khoảng chờ ra, có trần `max`.
- **`retryWhileError`** là `repeatWhileErrorUntil` với tên rõ hơn.
- **`fetchWithRetry`** đóng gói cách Messenger dùng ba hàm trên, và trả về một kết quả có kiểu thay vì để promise lơ lửng: `ok` kèm giá trị, `stale` khi query đã cũ, `failed` kèm lỗi khi hết lượt. Người gọi không phải bắt lỗi, và không có unhandled rejection.
- **`legacyAllSettled`** giữ đúng hành vi của `PromiseUtil.allSettled` để demo so với `Promise.allSettled` của chuẩn.

## Tại sao không làm cách khác?

**Debounce thay cho `rateLimit`.** Debounce đợi người dùng **ngừng** gọi rồi mới chạy; gọi liên tục thì không bao giờ chạy. `rateLimit` đảm bảo chạy ít nhất một lần mỗi khoảng, với tham số mới nhất. Ô tìm kiếm cần cái sau nếu muốn kết quả cập nhật trong lúc gõ.

**Đưa độ trễ vào vòng thử lại.** `retry(fn, { delays: [1000, 1400, 2000] })` gọn hơn, và là cách của hầu hết thư viện. Tách độ trễ ra `fn` cho phép tái dùng `rateLimit` ở chỗ khác, nhưng đổi lại phải hiểu hai hàm mới đoán được lịch thử lại.

**Huỷ yêu cầu cũ thay vì kiểm tra query.** `AbortController` huỷ được `fetch` của query cũ ngay khi người dùng gõ tiếp, tiết kiệm băng thông. Kiểm tra query chỉ bỏ qua kết quả, còn yêu cầu vẫn chạy hết. `WebGraphQL` của Facebook không nhận `AbortSignal`, nên kiểm tra là cách khả dĩ. Với `fetch` hiện đại thì nên làm cả hai.

**Thử lại mọi lỗi.** `shouldRetry` của Messenger không nhìn vào lỗi: mất mạng, lỗi 500, lỗi quyền truy cập đều được thử lại như nhau. Lỗi 4xx (sai tham số, hết phiên đăng nhập) sẽ thất bại cả bốn lần. Nên phân loại lỗi trước khi thử lại.

## Edge case và cạm bẫy

- **Lời gọi bị gộp nhận kết quả của tham số khác.** Gọi `limited('a')` rồi `limited('ab')` trong cùng cửa sổ: cả hai nhận kết quả của `'ab'`. Với ô tìm kiếm đó là điều mong muốn; với hàm mà mỗi lời gọi có ý nghĩa riêng (gửi tin nhắn) thì là lỗi.
- **Lỗi được chia sẻ.** Nếu lần chạy thất bại, mọi người gọi trong cửa sổ đều nhận cùng lỗi đó. Nếu mỗi người tự có vòng thử lại, các lần thử lại của họ lại rơi vào cùng một cửa sổ kế tiếp và được gộp thành một lần chạy, nhờ chính `rateLimit`.
- **Bộ đếm thử lại dùng chung.** Messenger đặt `this.retries = 0` ở mỗi lần `fetchEntries`, trên chính đối tượng fetcher. Hai lần tìm chồng nhau dùng chung bộ đếm. Kiểm tra query hiện tại cứu nó (vòng của query cũ dừng ngay), nhưng đó là may chứ không phải thiết kế.
- **Đồng hồ hệ thống.** `rateLimit` dùng `Date.now()`. Chỉnh giờ máy lùi lại một tiếng làm lần chạy kế phải chờ thêm một tiếng. Dùng `performance.now()` cho khoảng thời gian.
- **`waitAtMost` không huỷ gì.** Promise quá giờ vẫn chạy và vẫn có thể có tác dụng phụ (ghi dữ liệu, hiện thông báo) sau khi người gọi đã coi là thất bại.

## Dùng trong dự án

```ts
const searchInput = document.querySelector<HTMLInputElement>('#search')!;

async function onType() {
  const query = searchInput.value;
  const outcome = await fetchWithRetry({
    query,
    currentQuery: () => searchInput.value,
    request: (q) => fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => {
      if (r.status >= 400 && r.status < 500) throw Object.assign(new Error('client'), { fatal: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }),
    maxRetries: 3,
    initialDelay: 500,
  });
  if (outcome.kind === 'ok') render(outcome.value);
  else if (outcome.kind === 'failed') showError('Không tìm được, thử lại sau');
  // 'stale': không làm gì, query mới đang chạy
}
```

Nếu cần bỏ qua lỗi 4xx, thêm tham số `shouldRetry` vào `fetchWithRetry`; bản trong repo giữ đúng hành vi của Messenger là thử lại mọi lỗi.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { backoffIntervals, fetchWithRetry, legacyAllSettled, rateLimit } from './promiseRetry';

describe('promise rate limit và retry', () => {
  it('gộp lời gọi trong cửa sổ, chạy với tham số cuối', async () => {
    const fn = vi.fn(async (q: string) => q.toUpperCase());
    const limited = rateLimit(fn, () => 50);
    await limited('x');                        // lần đầu chạy ngay
    const [a, b, c] = [limited('a'), limited('ab'), limited('abc')];
    expect(await Promise.all([a, b, c])).toEqual(['ABC', 'ABC', 'ABC']);
    expect(limited.stats()).toEqual({ calls: 4, runs: 2 });
  });

  it('khoảng chờ nhân √2', () => {
    const next = backoffIntervals(1000);
    expect([next(), next(), next()].map(Math.round)).toEqual([1000, 1414, 2000]);
  });

  it('dừng im lặng khi query đã cũ', async () => {
    let current = 'an';
    const out = await fetchWithRetry({
      query: 'an',
      currentQuery: () => current,
      request: async () => { current = 'anh'; throw new Error('mạng'); },
      initialDelay: 5,
    });
    expect(out).toEqual({ kind: 'stale', attempts: 1 });
  });

  it('allSettled kiểu cũ vẫn reject', async () => {
    await expect(legacyAllSettled([Promise.resolve(1), Promise.reject(new Error('x'))])).rejects.toThrow('x');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Promise.allSettled`** (ES2020) trả mảng `{ status, value | reason }` và không bao giờ reject. **`Promise.any`** (ES2021) lấy kết quả thành công đầu tiên.
- **`AbortSignal.timeout(ms)`** và **`AbortSignal.any([...])`** thay cho `waitAtMost` khi làm việc với `fetch`, và huỷ thật yêu cầu.
- **lodash `throttle`** với `{ leading: false, trailing: true }` gần với `rateLimit` nhất, nhưng trả về `undefined` thay vì một promise dùng chung. **`p-throttle`** và **`p-limit`** trên npm là bản dành cho promise.
- **`p-retry`** (dùng `retry` bên dưới) có backoff lũy thừa với `factor`, `minTimeout`, `randomize` cho jitter, và `AbortError` để dừng không thử lại, tương đương nhánh "query đã cũ" ở đây.
- Trong series: [#85](/blogs/facebook-promise-cache-preload-race) (cache promise và đua dữ liệu nhúng), [#86](/blogs/facebook-retry-backoff-schedules) (lịch retry), [#22](/blogs/facebook-mqtt-in-browser) (MQTT dùng một bản backoff khác cho kết nối lại).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- **#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng** (bài này)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




