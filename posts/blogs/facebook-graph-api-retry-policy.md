---
title: 'Học từ Facebook #239: GET thử lại, POST phải xin phép, DELETE không bao giờ: chính sách thử lại theo phương thức HTTP của GraphAPICore'
description: 'GraphAPICore là lõi gọi Graph API phía client của Facebook. Bài này đọc cách nó quyết định thử lại: phân loại lỗi hồi phục được (is_transient, vài mã phụ, lỗi không có mã), số lần thử chốt theo phương thức, backoff 500ms nhân đôi, xref mới cho mỗi lần thử, cộng cái chốt chặn trang kế có cùng con trỏ để khỏi lặp vô tận và một nhãn log ghi nhầm.'
date: '2026-12-17T13:30'
series: facebook
seriesOrder: 239
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-graph-api-retry-policy.png
tags: ['facebook', 'graph-api', 'retry', 'http', 'javascript']
---

[Bài #235](/blogs/facebook-graph-api-shrinking-page-retry) đọc `GraphAPIRetry`, một lớp thử lại mà code Ads Manager tự bọc quanh lời gọi Graph API. Nằm bên dưới nó là `GraphAPICore`, lõi gọi Graph API của cả trang, và lõi này đã có chính sách thử lại riêng. Chính sách đó không hỏi "lỗi gì" trước, mà hỏi "phương thức gì": GET, POST và DELETE được đối xử khác nhau, vì gửi lại một request đọc và gửi lại một request ghi có hậu quả rất khác nhau.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `GraphAPICore` nằm ở bundle `99.js`. Bài này chỉ đọc phần thử lại và phân trang; phần gom request thành lô, bộ tiêm phản hồi giả cho test và đo hiệu năng để dịp khác.

> [!TIP]
> **Tóm tắt**
> - `isRecoverableError(e)`: đúng khi `e.is_transient`, khi mã phụ là 1357045 hoặc 1357051, khi lỗi **không có mã** (thường là lỗi mạng), hoặc mã 960.
> - Số lần thử tối đa chốt lúc tạo request: GET dùng cấu hình chung (mặc định **1**, tức không thử lại cho tới khi có ai gọi `setMaxAPIRequestAttempts`), POST chỉ dùng cấu hình chung khi người gọi truyền `canRetry`, DELETE luôn 1.
> - Thử lại khi còn lượt và (lỗi hồi phục được **hoặc** `canRetry`), chờ `2^(lần-1) * 500` ms. Mỗi lần gửi mang một `xref` (guid) mới.
> - Phản hồi có `paging` được gắn `next()`/`previous()`. Nếu con trỏ `after` của trang kế trùng con trỏ vừa dùng, `next` bị bỏ và lỗi được ghi ở mức "phải sửa".
> - Chuỗi lỗi có dạng `nguồn | phương thức:tên | (mã.mã phụ) thông báo | URI: đường dẫn | fbtrace: …`; nhãn `wwwRequestID` ở cuối lại in giá trị `fbtrace_id`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/graph-retry-policy" title="Demo thử lại theo phương thức HTTP" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/graph-retry-policy" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/graphRetryPolicy.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/graphRetryPolicy.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn loại lỗi, số lần server sẽ lỗi và `maxAttempts`, rồi bấm GET, POST, POST canRetry, DELETE. Với "Tạm thời", lỗi 2 lần và `maxAttempts` 3: GET thành công ở lần ba, POST bỏ cuộc ngay lần đầu, POST canRetry thành công, DELETE bỏ cuộc. Đổi sang "Không có quyền (mã 200)": GET cũng bỏ cuộc ngay, nhưng POST canRetry vẫn thử lại đủ 3 lần. Mỗi dòng `→` có bốn ký tự cuối của `xref`, khác nhau giữa các lần thử. Phần dưới: tải trang đầu rồi bấm "Trang kế"; từ trang ba server trả lại con trỏ cũ và `next()` biến mất.

## Facebook làm thế nào?

Ba hàm công khai chỉ khác nhau ở hai trường `canRetry` và `max_attempts`:

```js
// GraphAPICore (rút gọn, đổi tên biến)
let globalMaxAttempts = 1;
function setMaxAPIRequestAttempts(n) { invariant(n >= 1); globalMaxAttempts = n; }

const promiseDelete = (name, path, params, ...) =>
  send({ method: 'delete', canRetry: false, max_attempts: 1, name, path, params, ... });
const promiseGet = (name, path, params, batched, source, ..., canRetry = false) =>
  send({ method: 'get', canRetry, max_attempts: globalMaxAttempts, name, path, params, ... });
const promisePost = (name, path, params, batched, source, ..., canRetry = false) =>
  send({ method: 'post', canRetry, max_attempts: canRetry ? globalMaxAttempts : 1, ... });
```

Hàm gửi tự gọi lại chính nó với `attempt + 1`:

```js
// (rút gọn)
function send(req, attempt = 1) {
  return new Promise((resolve, reject) => {
    req.params = { ...req.params, xref: guid(), _reqName: req.name, _priority: req.priority };
    if (attempt < 1 || attempt > req.max_attempts) return reject(toError({ error: 1, error_subcode: 1357005 }));
    dispatch(req, (response) => {
      const error = getErrorFromAPIResponse(response);
      if (!error) { attachPaging(req, response); return resolve(response); }
      if (attempt < req.max_attempts && (isRecoverableError(error) || req.canRetry)) {
        setTimeout(() => resolve(send(req, attempt + 1)), Math.pow(2, attempt - 1) * 500);
        emitter.emit('retry', { ...req, attempt, error });
      } else {
        emitter.emit('error', { ...req, attempt, error });
        reject(req.earlyRejectionError == null ? toError(error) : error);
      }
    });
  });
}

function isRecoverableError(e) {
  if (e.is_transient) return true;
  if (e.error_subcode === 1357045 || e.error_subcode === 1357051) return true;
  if (!e.code) return true;
  return e.code === 960;
}
```

Gắn phân trang, với chốt chặn con trỏ lặp:

```js
// (rút gọn)
function attachPaging(req, res) {
  if (Array.isArray(res) || !res.paging) return;
  if (res.paging.next) {
    const sameCursor = req.params?.after && res.paging.cursors && req.params.after === res.paging.cursors.after;
    sameCursor
      ? FBLogger('graph_api').mustfix('[%s] Next page is the same as the current page! ...', req.name)
      : (res.next = pageFn(req, res.paging.next));
  }
  const prev = pageFn(req, res.paging.previous);
  if (prev) res.previous = prev;
}
```

## Bên trong: phương thức quyết định trước, lỗi quyết định sau

Điều kiện thử lại có hai tầng. Tầng một là số lượt, chốt theo phương thức ngay khi tạo request. Tầng hai là bản chất lỗi, xét mỗi khi có lỗi. Một request chỉ được gửi lại khi qua cả hai.

**Vì sao theo phương thức.** GET không đổi gì trên server, gửi lại bao nhiêu lần cũng vô hại. POST có thể tạo ra thứ gì đó (một bình luận, một lượt thích); nếu lỗi là "hết giờ chờ" thì request đầu có khi đã thành công, gửi lại là thành hai. Vì vậy POST chỉ thử lại khi người gọi nói rõ `canRetry`, tức họ biết request của mình an toàn khi lặp. DELETE thì không bao giờ: xoá hai lần thường không hại, nhưng lần hai sẽ trả lỗi "không tồn tại" và làm người gọi tưởng thao tác thất bại (đây là suy luận về lý do, code không ghi).

**Mặc định 1 lần.** `globalMaxAttempts` khởi tạo bằng 1, nên ngay cả GET cũng không thử lại cho tới khi một chỗ nào đó trong ứng dụng gọi `setMaxAPIRequestAttempts`. Chính sách thử lại là thứ ứng dụng bật lên, không phải lõi tự quyết.

**Lỗi nào đáng thử.** `is_transient` là cờ server tự gắn khi biết lỗi là tạm thời. Hai mã phụ 1357045 và 1357051 được coi là lỗi tạm; mã 960 là mã chính duy nhất được liệt kê thêm. Tôi không tìm thấy mô tả của ba mã này trong bundle, nên không đoán ý nghĩa của chúng. Lỗi không có `code` thì gần như chắc là lỗi ở tầng vận chuyển: không có phản hồi JSON nào để đọc mã.

**`canRetry` vượt qua phân loại lỗi.** Điều kiện là `isRecoverableError(error) || req.canRetry`. Nghĩa là request có `canRetry` được thử lại với *mọi* lỗi, kể cả lỗi quyền hay tham số sai, những lỗi mà gửi lại bao nhiêu lần cũng vậy. Demo cho thấy điều này với "Không có quyền".

**`xref` mới mỗi lần.** Tham số được dựng lại ở đầu mỗi lần gửi, nên mỗi lần thử có một guid riêng. Trên server, log của ba lần thử là ba dòng phân biệt được, thay vì ba dòng giống hệt nhau.

**Lặp vô tận ở phân trang.** Khi server có lỗi và trả `paging.next` dẫn về đúng trang hiện tại, một vòng `while (page.next) page = await page.next()` sẽ chạy mãi. Lõi chặn trường hợp rõ nhất: con trỏ `after` của trang kế trùng con trỏ vừa gửi. Nó không thử sửa, chỉ bỏ `next` và ghi log mức `mustfix`. Người gọi thấy hết trang, sớm hơn thực tế, nhưng không treo.

## Viết lại

::: spoiler `src/lib/graphRetryPolicy.ts`: phân loại lỗi, số lần thử theo phương thức, phân trang có chốt chặn
```ts /**
 * Chính sách thử lại theo phương thức HTTP cho một client Graph API.
 *
 * - `isRecoverable(error)`: lỗi đáng thử lại khi server đánh dấu tạm thời (`is_transient`), khi mã
 *   phụ nằm trong danh sách lỗi tạm, khi lỗi không có mã (thường là lỗi mạng), hoặc mã 960.
 * - Số lần thử tối đa tuỳ phương thức:
 *   + GET: theo cấu hình chung `maxAttempts` (mặc định 1, tức không thử lại cho tới khi ai đó bật);
 *   + POST: chỉ dùng `maxAttempts` nếu người gọi nói rõ `canRetry`, không thì 1 lần;
 *   + DELETE: luôn 1 lần.
 *   Số lần tối đa được chốt lúc tạo request; đổi cấu hình chung sau đó không ảnh hưởng request
 *   đang chạy.
 * - Thử lại khi còn lượt và (lỗi hồi phục được hoặc `canRetry`), chờ `2^(lần-1) * 500` ms.
 *   Mỗi lần gửi mang một `xref` mới để server phân biệt các lần thử.
 * - `attachPaging(response, params)`: gắn `next()`/`previous()` từ `paging`, nhưng bỏ `next` nếu
 *   con trỏ `after` của trang kế trùng con trỏ vừa dùng, vì đi theo nó sẽ lặp vô tận.
 * - `formatError` dựng một dòng lỗi dễ tìm: nguồn | phương thức:tên | (mã.mã phụ) thông báo | URI.
 *
 * Ý tưởng từ GraphAPICore của Facebook. Đây là bản viết lại; phần gom lô, bộ tiêm phản hồi giả và
 * đo hiệu năng đã bỏ.
 */

export type Method = 'get' | 'post' | 'delete';

export interface GraphError {
  message?: string;
  code?: number;
  error_subcode?: number;
  is_transient?: boolean;
  error_user_msg?: string;
}

export const TRANSIENT_SUBCODES = new Set([1357045, 1357051]);
export const RECOVERABLE_CODE = 960;
export const BASE_DELAY_MS = 500;

export function isRecoverable(e: GraphError): boolean {
  if (e.is_transient) return true;
  if (e.error_subcode != null && TRANSIENT_SUBCODES.has(e.error_subcode)) return true;
  if (!e.code) return true;
  return e.code === RECOVERABLE_CODE;
}

export function maxAttemptsFor(method: Method, globalMax: number, canRetry: boolean): number {
  if (method === 'delete') return 1;
  if (method === 'post') return canRetry ? globalMax : 1;
  return globalMax;
}

export function backoffMs(attempt: number, base = BASE_DELAY_MS) {
  return Math.pow(2, attempt - 1) * base;
}

export interface RequestSpec {
  method: Method;
  name: string;
  path: string;
  params?: Record<string, unknown>;
  canRetry?: boolean;
  source?: string;
}

export interface Transport {
  (req: { method: Method; path: string; params: Record<string, unknown> }): Promise<
    { ok: true; body: unknown } | { ok: false; error: GraphError }
  >;
}

export interface ClientOptions {
  transport: Transport;
  sleep?: (ms: number) => Promise<void>;
  newXref?: () => string;
  onRetry?: (info: { name: string; attempt: number; delayMs: number; error: GraphError }) => void;
  onLoop?: (info: { name: string; cursor: string }) => void;
}

export class GraphRequestError extends Error {
  code?: number;
  error_subcode?: number;
  attempts: number;
  constructor(e: GraphError, attempts: number) {
    super(e.message ?? 'Unknown error');
    this.code = e.code;
    this.error_subcode = e.error_subcode;
    this.attempts = attempts;
  }
}

export interface PagedResponse {
  data?: unknown[];
  paging?: { next?: string; previous?: string; cursors?: { before?: string; after?: string } };
  next?: () => Promise<PagedResponse>;
  previous?: () => Promise<PagedResponse>;
}

let xrefCounter = 0;
const defaultXref = () => `x${Date.now().toString(36)}${(xrefCounter++).toString(36)}`;

export class GraphClient {
  /** Cấu hình chung, như setMaxAPIRequestAttempts. Phải >= 1. */
  maxAttempts = 1;
  private transport: Transport;
  private sleep: (ms: number) => Promise<void>;
  private newXref: () => string;
  private onRetry?: ClientOptions['onRetry'];
  private onLoop?: ClientOptions['onLoop'];

  constructor(options: ClientOptions) {
    this.transport = options.transport;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.newXref = options.newXref ?? defaultXref;
    this.onRetry = options.onRetry;
    this.onLoop = options.onLoop;
  }

  setMaxAttempts(n: number) {
    if (!(n >= 1)) throw new Error('maxAttempts phải >= 1');
    this.maxAttempts = n;
  }

  get(name: string, path: string, params?: Record<string, unknown>, canRetry = false) {
    return this.request({ method: 'get', name, path, params, canRetry });
  }

  post(name: string, path: string, params?: Record<string, unknown>, canRetry = false) {
    return this.request({ method: 'post', name, path, params, canRetry });
  }

  delete(name: string, path: string, params?: Record<string, unknown>) {
    return this.request({ method: 'delete', name, path, params, canRetry: false });
  }

  async request(spec: RequestSpec): Promise<unknown> {
    const max = maxAttemptsFor(spec.method, this.maxAttempts, !!spec.canRetry);
    for (let attempt = 1; ; attempt++) {
      const params = { ...spec.params, xref: this.newXref(), _reqName: spec.name };
      const res = await this.transport({ method: spec.method, path: spec.path, params });
      if (res.ok) {
        if (res.body && typeof res.body === 'object' && !Array.isArray(res.body)) {
          attachPaging(res.body as PagedResponse, spec, (p, query) => this.get(spec.name, p, query) as Promise<PagedResponse>, this.onLoop);
        }
        return res.body;
      }
      if (attempt < max && (isRecoverable(res.error) || spec.canRetry)) {
        const delayMs = backoffMs(attempt);
        this.onRetry?.({ name: spec.name, attempt, delayMs, error: res.error });
        await this.sleep(delayMs);
        continue;
      }
      throw new GraphRequestError(res.error, attempt);
    }
  }
}

function splitUrl(url: string): { path: string; query: Record<string, string> } {
  const u = new URL(url, 'https://graph.invalid');
  return { path: u.pathname, query: Object.fromEntries(u.searchParams) };
}

export function attachPaging(
  res: PagedResponse,
  spec: Pick<RequestSpec, 'name' | 'params'>,
  get: (path: string, query: Record<string, string>) => Promise<PagedResponse>,
  onLoop?: (info: { name: string; cursor: string }) => void,
) {
  if (!res.paging) return;
  const { next, previous, cursors } = res.paging;
  if (next) {
    const usedAfter = spec.params?.after;
    if (usedAfter && cursors?.after === usedAfter) {
      onLoop?.({ name: spec.name, cursor: String(usedAfter) });
    } else {
      const { path, query } = splitUrl(next);
      res.next = () => get(path, query);
    }
  }
  if (previous) {
    const { path, query } = splitUrl(previous);
    res.previous = () => get(path, query);
  }
}

export function formatError(spec: Pick<RequestSpec, 'method' | 'name' | 'path' | 'source'>, e: GraphError, traceId?: string) {
  const msg = e.error_user_msg || e.message || 'Unknown error';
  const code = `${e.code ?? ''}${e.error_subcode ? '.' + e.error_subcode : ''}`;
  return `${spec.source ? spec.source + ' | ' : ''}${spec.method}:${spec.name} | (${code}) ${msg} | URI: ${spec.path}${traceId ? ' | fbtrace: ' + traceId : ''}`;
}
```
:::

## Đi qua code

- `isRecoverable` và `maxAttemptsFor` là hai hàm thuần, chép đúng điều kiện của bản gốc.
- `GraphClient.request` dùng vòng `for` thay cho đệ quy qua `Promise`. `maxAttempts` được đọc một lần ở đầu, nên đổi cấu hình giữa chừng không ảnh hưởng request đang chạy, giống bản gốc.
- `Transport` thay cho bộ xử lý request (gom lô, JSONP, `fetch`): nhận phương thức, đường dẫn, tham số; trả `ok` kèm body hoặc lỗi Graph API.
- `attachPaging` tách URL của `paging.next` thành đường dẫn và tham số, rồi gọi lại `get` cùng tên request, như `pageFn` trong bản gốc. Trang kế không có `canRetry`.
- `formatError` dựng chuỗi lỗi cùng định dạng nhưng bỏ phần `wwwRequestID` ghi nhầm (xem dưới).

## Tại sao không làm cách khác?

- **Thử lại mọi lỗi 5xx.** Graph API thường trả lỗi trong body với mã HTTP 200 (tham số `suppress_http_code=1` mà chính module này gửi kèm ở một nhánh), nên mã HTTP không đủ thông tin. Phải đọc `code`, `error_subcode`, `is_transient`.
- **Khoá idempotency cho POST.** Cách đúng để thử lại POST an toàn, nếu server hỗ trợ. `xref` mới mỗi lần thì ngược lại: nó phân biệt các lần thử chứ không gộp chúng.
- **Backoff có jitter.** Nhiều client cùng lỗi một lúc sẽ cùng thử lại sau đúng 500ms, 1000ms. Jitter giãn chúng ra; bản gốc không có, có lẽ vì số lần thử thường nhỏ ([#86](/blogs/facebook-retry-backoff-schedules) có một lịch retry dùng jitter).
- **Sửa con trỏ lặp bằng cách tự tăng offset.** Không có cách chung nào để biết trang thật tiếp theo; dừng và báo lỗi là trung thực nhất.

## Edge case và cạm bẫy

- **Lỗi không có mã được coi là hồi phục được.** Bao gồm cả lỗi do code client (ví dụ JSON không đọc được). Với `maxAttempts` lớn, một lỗi lập trình bị gửi lại nhiều lần trước khi hiện ra.
- **`canRetry` bỏ qua phân loại.** Như trên. Nếu dùng lại ý tưởng, đổi thành `canRetry && isRecoverable(e)` sẽ hợp lý hơn.
- **Lỗi 1357005 khi lệch lượt.** Gọi `send` với `attempt` ngoài `[1, max]` bị từ chối ngay bằng mã phụ 1357005; chỉ xảy ra khi có ai gọi thẳng hàm nội bộ.
- **`earlyRejectionError`.** Khi người gọi truyền sẵn một `Error` (để giữ stack trace từ chỗ gọi), lần thất bại cuối reject bằng object lỗi thô thay vì bọc thành `Error`, nên kiểu của giá trị bị reject khác nhau tuỳ cách gọi.
- **Nhãn log ghi nhầm.** Hàm định dạng lỗi in `| fbtrace: <api_fbtrace_id>` rồi `| wwwRequestID: <error.fbtrace_id>`: nhãn nói request id nhưng giá trị là trace id lấy từ lỗi.
- **Chốt chặn chỉ bắt trường hợp rõ nhất.** Con trỏ trang kế khác con trỏ hiện tại nhưng dẫn về trang đã đọc (lặp chu kỳ hai trang) thì không bị chặn.

## Dùng trong dự án

```ts
const graph = new GraphClient({
  transport: async ({ method, path, params }) => {
    const res = await fetch(`https://graph.facebook.com/v19.0${path}?${new URLSearchParams(params as Record<string, string>)}`, { method: method.toUpperCase() });
    const body = await res.json().catch(() => null);
    return body?.error ? { ok: false, error: body.error } : body ? { ok: true, body } : { ok: false, error: { message: 'Network failure' } };
  },
  onRetry: ({ name, attempt, delayMs }) => console.debug(`[graph] ${name} thử lại lần ${attempt + 1} sau ${delayMs}ms`),
});
graph.setMaxAttempts(3);

await graph.get('me', '/me', { fields: 'id,name' });          // thử lại tối đa 3 lần với lỗi tạm
await graph.post('like', '/123/likes');                       // 1 lần
await graph.post('seen', '/me/seen', { id: 9 }, true);        // an toàn khi lặp: cho thử lại
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { attachPaging, GraphClient, isRecoverable, maxAttemptsFor, type GraphError } from './graphRetryPolicy';

describe('phân loại', () => {
  it('lỗi hồi phục được', () => {
    expect(isRecoverable({ is_transient: true, code: 100 })).toBe(true);
    expect(isRecoverable({ code: 1, error_subcode: 1357051 })).toBe(true);
    expect(isRecoverable({ message: 'net' })).toBe(true);
    expect(isRecoverable({ code: 960 })).toBe(true);
    expect(isRecoverable({ code: 200 })).toBe(false);
  });
  it('số lượt theo phương thức', () => {
    expect([maxAttemptsFor('get', 4, false), maxAttemptsFor('post', 4, false), maxAttemptsFor('post', 4, true), maxAttemptsFor('delete', 4, true)]).toEqual([4, 1, 4, 1]);
  });
});

describe('GraphClient', () => {
  const failing = (error: GraphError, times: number) => {
    let n = 0;
    const xrefs: unknown[] = [];
    const client = new GraphClient({
      sleep: async () => {},
      transport: async ({ params }) => {
        xrefs.push(params.xref);
        return n++ < times ? { ok: false, error } : { ok: true, body: { id: 1 } };
      },
    });
    return { client, xrefs, calls: () => n };
  };
  it('GET thử lại với lỗi tạm, mỗi lần một xref', async () => {
    const { client, xrefs } = failing({ is_transient: true, code: 2 }, 2);
    client.setMaxAttempts(3);
    await expect(client.get('n', '/x')).resolves.toEqual({ id: 1 });
    expect(new Set(xrefs).size).toBe(3);
  });
  it('canRetry thử lại cả lỗi quyền', async () => {
    const { client, calls } = failing({ code: 200 }, 5);
    client.setMaxAttempts(3);
    await expect(client.post('n', '/x', {}, true)).rejects.toMatchObject({ attempts: 3 });
    expect(calls()).toBe(3);
  });
});

it('bỏ next khi con trỏ lặp', () => {
  const res = { paging: { cursors: { after: 'B' }, next: '/feed?after=B' } } as Parameters<typeof attachPaging>[0];
  let looped = '';
  attachPaging(res, { name: 'feed', params: { after: 'B' } }, async () => ({}), ({ cursor }) => (looped = cursor));
  expect(res.next).toBeUndefined();
  expect(looped).toBe('B');
});
```
:::

## So với thư viện và chuẩn web

- **RFC 9110** định nghĩa phương thức idempotent: GET, HEAD, PUT, DELETE là idempotent, POST thì không. Bản gốc chặt hơn chuẩn ở DELETE.
- **`ky`, `got`**: mặc định chỉ thử lại các phương thức idempotent (`retry.methods`), với danh sách mã trạng thái và backoff có giới hạn; cùng ý tưởng "phương thức quyết định trước".
- **`axios-retry`**: mặc định chỉ thử lại lỗi mạng và 5xx với request idempotent (`isNetworkOrIdempotentRequestError`).
- **Header `Idempotency-Key`** (bản nháp IETF, Stripe dùng từ lâu) là cách làm cho POST thử lại an toàn.
- Trong series: [#235 thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry), [#86 lịch retry và backoff có trần](/blogs/facebook-retry-backoff-schedules), [#133 gộp lời gọi theo nhịp và backoff](/blogs/facebook-promise-rate-limit-retry).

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
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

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
- **#239 Chính sách thử lại của Graph API** (bài này)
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




