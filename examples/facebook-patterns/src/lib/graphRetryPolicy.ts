/**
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
