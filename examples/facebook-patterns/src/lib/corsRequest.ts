/**
 * Gửi request khác origin qua XHR và gọi callback đúng một lần: bản viết lại ý tưởng của
 * CORSRequest trong SDK JavaScript của Facebook. Viết lại từ đầu.
 * Các hàm `legacy*` mô phỏng hành vi bản gốc để so sánh trong demo và bài viết.
 */

export type Params = Record<string, string | number | boolean>;

/** Kiểm tra đường dẫn kiểu bản gốc: tìm bốn chuỗi con trong cả URL. */
export function legacyHasTraversal(url: string): boolean {
  return url.includes('/../') || url.includes('/..\\') || url.includes('\\../') || url.includes('\\..\\');
}

/**
 * Tìm đoạn ".." trong phần đường dẫn: bỏ query và hash, giải mã phần trăm (tối đa 3 lớp,
 * để bắt cả %252e), đổi "\" thành "/", rồi so từng đoạn. Trả về lý do, hoặc null nếu sạch.
 */
export function traversalReason(url: string): string | null {
  const cut = url.search(/[?#]/);
  let path = cut === -1 ? url : url.slice(0, cut);
  for (let i = 0; i < 3; i++) {
    let next: string;
    try {
      next = decodeURIComponent(path);
    } catch {
      return 'mã hoá phần trăm hỏng';
    }
    if (next === path) break;
    path = next;
  }
  if (path.includes('\0')) return 'có ký tự NUL';
  const segments = path.replace(/\\/g, '/').split('/');
  return segments.some((s) => s === '..') ? 'có đoạn ".."' : null;
}

export interface BuiltRequest {
  method: 'GET' | 'POST';
  url: string;
  body: string;
}

/** Ghép request kiểu bản gốc: sửa thẳng object params, và chỉ chữ "post" thường mới là POST. */
export function legacyBuild(url: string, method: string, params: Params): BuiltRequest {
  params.suppress_http_code = 1;
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  if (method != 'post') {
    return { method: method.toUpperCase() as 'GET' | 'POST', url: appendQuery(url, query), body: '' };
  }
  return { method: 'POST', url, body: query };
}

/** Ghép request không đụng vào params của người gọi, không phân biệt hoa thường tên method. */
export function buildRequest(url: string, method: string, params: Params): BuiltRequest {
  const all: Params = { ...params, suppress_http_code: 1 };
  const query = new URLSearchParams(Object.entries(all).map(([k, v]) => [k, String(v)])).toString();
  const upper = method.toUpperCase();
  if (upper !== 'GET' && upper !== 'POST') throw new RangeError(`Method không hỗ trợ: ${method}`);
  return upper === 'POST' ? { method: 'POST', url, body: query } : { method: 'GET', url: appendQuery(url, query), body: '' };
}

function appendQuery(url: string, query: string): string {
  if (!query) return url;
  const hash = url.indexOf('#');
  const base = hash === -1 ? url : url.slice(0, hash);
  const tail = hash === -1 ? '' : url.slice(hash);
  return base + (base.includes('?') ? '&' : '?') + query + tail;
}

/** Phần XHR mà code này cần. XMLHttpRequest thật thoả kiểu này. */
export interface XhrLike {
  readyState: number;
  status: number;
  responseText: string;
  onreadystatechange: (() => void) | null;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout?: (() => void) | null;
}

export type Outcome =
  | { kind: 'ok'; status: number; data: unknown }
  | { kind: 'http'; status: number; data: unknown }
  | { kind: 'network' }
  | { kind: 'timeout' };

/** Đọc JSON, hỏng thì trả về một lỗi có cấu trúc thay vì ném. */
export function safeParse(text: string, status: number): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { error: { type: 'parse', status } };
  }
}

/**
 * Gắn handler theo cách bản gốc: hai hàm "chỉ chạy một lần" độc lập, một cho load, một cho error.
 * Với status khác 200, readystatechange gọi nhánh lỗi, rồi sự kiện load vẫn tới và gọi nhánh thành công.
 */
export function legacyAttach(xhr: XhrLike, done: (result: unknown) => void): void {
  const noop = () => {};
  let onLoad = () => {
    onLoad = noop;
    done(safeParse(xhr.responseText, xhr.status));
  };
  let onError = () => {
    onError = noop;
    done(xhr.responseText ? safeParse(xhr.responseText, xhr.status) : { error: { type: 'parse', status: xhr.status } });
  };
  xhr.onload = () => onLoad();
  xhr.onerror = () => onError();
  xhr.onreadystatechange = () => {
    if (xhr.readyState == 4) {
      if (xhr.status == 200) onLoad();
      else onError();
    }
  };
}

/**
 * Gắn handler với một cờ chung cho mọi sự kiện: cái nào tới trước quyết định, cái sau bị bỏ.
 * readyState 4 với status 0 là lỗi mạng hoặc hết giờ, để sự kiện error/timeout nói rõ là cái nào.
 */
export function settleOnce(xhr: XhrLike, done: (outcome: Outcome) => void): () => boolean {
  let settled = false;
  const finish = (o: Outcome) => {
    if (settled) return;
    settled = true;
    xhr.onreadystatechange = xhr.onload = xhr.onerror = null;
    if ('ontimeout' in xhr) xhr.ontimeout = null;
    done(o);
  };
  const classify = (): Outcome => {
    const data = xhr.responseText ? safeParse(xhr.responseText, xhr.status) : null;
    return xhr.status >= 200 && xhr.status < 300
      ? { kind: 'ok', status: xhr.status, data }
      : { kind: 'http', status: xhr.status, data };
  };
  xhr.onreadystatechange = () => {
    if (xhr.readyState === 4 && xhr.status !== 0) finish(classify());
  };
  xhr.onload = () => finish(classify());
  xhr.onerror = () => finish({ kind: 'network' });
  xhr.ontimeout = () => finish({ kind: 'timeout' });
  return () => settled;
}

/** XHR giả cho demo và test: bắn sự kiện theo đúng thứ tự trình duyệt (readystatechange trước load). */
export class FakeXhr implements XhrLike {
  readyState = 0;
  status = 0;
  responseText = '';
  onreadystatechange: (() => void) | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  sent: BuiltRequest | null = null;

  open(method: string, url: string) {
    this.sent = { method: method === 'POST' ? 'POST' : 'GET', url, body: '' };
    this.readyState = 1;
  }
  send(body: string) {
    if (this.sent) this.sent.body = body;
  }
  /** Server trả lời (kể cả 404, 500): readystatechange rồi load. */
  respond(status: number, text: string) {
    this.status = status;
    this.responseText = text;
    this.readyState = 4;
    this.onreadystatechange?.();
    this.onload?.();
  }
  /** Mạng hỏng: readyState 4, status 0, rồi error. */
  failNetwork() {
    this.status = 0;
    this.readyState = 4;
    this.onreadystatechange?.();
    this.onerror?.();
  }
  /** Hết giờ: readyState 4, status 0, rồi timeout. */
  timeOut() {
    this.status = 0;
    this.readyState = 4;
    this.onreadystatechange?.();
    this.ontimeout?.();
  }
}

/** XHR đủ để gửi: thêm open, send và (tuỳ chọn) setRequestHeader. */
export type XhrFull = XhrLike & { open(m: string, u: string): void; send(b: string): void; setRequestHeader?(k: string, v: string): void };

export interface SendOptions {
  url: string;
  method?: string;
  params?: Params;
  /** Tạo XHR, để test và demo truyền FakeXhr. Mặc định dùng XMLHttpRequest thật. */
  createXhr?: () => XhrFull;
  onDone: (outcome: Outcome) => void;
}

export type SendResult = { sent: true } | { sent: false; reason: string };

/** Kiểm tra URL, ghép request, gửi, và hứa gọi `onDone` đúng một lần. */
export function sendForm(options: SendOptions): SendResult {
  const { url, method = 'GET', params = {}, onDone } = options;
  const reason = traversalReason(url);
  if (reason) return { sent: false, reason };
  let built: BuiltRequest;
  try {
    built = buildRequest(url, method, params);
  } catch (e) {
    return { sent: false, reason: (e as Error).message };
  }
  const create = options.createXhr ?? (() => new XMLHttpRequest() as unknown as XhrFull);
  const xhr = create();
  xhr.open(built.method, built.url);
  if (built.method === 'POST') xhr.setRequestHeader?.('Content-Type', 'application/x-www-form-urlencoded');
  settleOnce(xhr, onDone);
  xhr.send(built.body);
  return { sent: true };
}
