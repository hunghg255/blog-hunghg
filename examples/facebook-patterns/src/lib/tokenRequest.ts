/**
 * Chuẩn bị một request trước khi gửi, gắn token chống CSRF đúng chỗ:
 * - chỉ gắn khi URL thuộc danh sách tên miền của chính mình, không bao giờ gắn cho CDN hay miền
 *   chứa nội dung người dùng tải lên;
 * - POST mang token chính trong thân; GET mang một token riêng (loại "async") trong query, vì URL
 *   dễ lộ hơn thân request (log, lịch sử, header Referer);
 * - kèm một tham số kiểm tra là tổng mã ký tự của token, có tiền tố phiên bản;
 * - chặn đường dẫn có `/../` ngay trên chuỗi gốc, trước khi bộ phân tích URL kịp chuẩn hoá mất;
 * - tự đặt Content-Type form cho POST chỉ khi người gọi chưa tự đặt (so khớp không phân biệt hoa thường).
 * Ý tưởng từ XHRRequest và DTSGUtils của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type Method = 'GET' | 'POST';

export interface TokenSource {
  /** Token dùng cho request ghi (POST). */
  post(): string | null;
  /** Token dùng cho request đọc (GET). Nên khác token POST. */
  get(): string | null;
}

export interface TokenPolicy {
  /** Các miền được nhận token, kể cả miền con. Ví dụ `['example.com']`. */
  firstParty: string[];
  /** Các miền không bao giờ nhận token dù khớp ở trên, ví dụ miền chứa file người dùng. */
  never?: string[];
  postParam?: string;
  getParam?: string;
  /** Tên tham số kiểm tra; bỏ trống thì không gửi. */
  checksumParam?: string;
  checksumVersion?: string;
}

export interface PreparedRequest {
  method: Method;
  url: string;
  body: string | null;
  headers: Record<string, string>;
  /** Token nào đã gắn, để test và log. */
  attached: 'post' | 'get' | null;
}

export class UnsafeRequestError extends Error {}

const TRAVERSAL = ['/../', '/..\\', '\\../', '\\..\\'];

/** True nếu chuỗi URL gốc có dạng đi ngược thư mục. Phải kiểm trước `new URL()`. */
export function hasTraversal(raw: string): boolean {
  return TRAVERSAL.some((t) => raw.includes(t));
}

const isSubdomainOf = (host: string, domain: string) => host === domain || host.endsWith('.' + domain);

export function shouldAttachToken(url: URL, policy: TokenPolicy): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.toLowerCase();
  if (policy.never?.some((d) => isSubdomainOf(host, d))) return false;
  return policy.firstParty.some((d) => isSubdomainOf(host, d));
}

/** Tổng mã ký tự của token, ghép sau tiền tố phiên bản. */
export function tokenChecksum(token: string, version = ''): string {
  let sum = 0;
  for (let i = 0; i < token.length; i++) sum += token.charCodeAt(i);
  return version + String(sum);
}

export function prepareRequest(
  method: Method,
  rawUrl: string,
  base: string,
  data: Record<string, string> | null,
  tokens: TokenSource,
  policy: TokenPolicy,
  headers: Record<string, string> = {},
): PreparedRequest {
  if (hasTraversal(rawUrl)) throw new UnsafeRequestError('Đường dẫn có ../, không gửi');
  const url = new URL(rawUrl, base);
  const params = { ...(data ?? {}) };
  let attached: PreparedRequest['attached'] = null;

  if (shouldAttachToken(url, policy)) {
    const token = method === 'POST' ? tokens.post() : tokens.get();
    if (token) {
      params[method === 'POST' ? (policy.postParam ?? 'csrf') : (policy.getParam ?? 'csrf_ro')] = token;
      if (policy.checksumParam) params[policy.checksumParam] = tokenChecksum(token, policy.checksumVersion);
      attached = method === 'POST' ? 'post' : 'get';
    }
  }

  const outHeaders = { ...headers };
  let body: string | null = null;
  if (method === 'GET') {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  } else {
    body = new URLSearchParams(params).toString();
    const hasType = Object.keys(outHeaders).some((k) => k.toLowerCase() === 'content-type');
    if (!hasType) outHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  return { method, url: url.toString(), body, headers: outHeaders, attached };
}

export interface TimedResult<T> {
  ok: boolean;
  value?: T;
  reason?: 'timeout' | 'error';
  error?: unknown;
}

/** Chạy một tác vụ huỷ được, quá hạn thì huỷ và trả 'timeout'. Hạn 0 hoặc âm nghĩa là không đặt hạn. */
export async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<TimedResult<T>> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<TimedResult<T>>((resolve) => {
    if (ms > 0)
      timer = setTimeout(() => {
        ac.abort();
        resolve({ ok: false, reason: 'timeout' });
      }, ms);
  });
  try {
    return await Promise.race([
      run(ac.signal).then(
        (value) => ({ ok: true, value }) as TimedResult<T>,
        (error) => ({ ok: false, reason: 'error', error }) as TimedResult<T>,
      ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
