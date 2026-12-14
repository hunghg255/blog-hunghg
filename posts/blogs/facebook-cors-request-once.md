---
title: 'Học từ Facebook #308: Gửi request khác origin trong SDK: chặn ".." bằng bốn chuỗi con, chỉ status 200 mới là thành công, và hai cờ "chạy một lần" riêng làm callback chạy hai lần'
description: 'Module CORSRequest trong SDK JavaScript của Facebook gửi request tới Graph API bằng XMLHttpRequest, lùi về XDomainRequest cho IE cũ, và chặn đường dẫn có "..". Bài này đọc phép kiểm bốn chuỗi con bỏ sót %2e%2e và ".." ở cuối, cách tách nhánh thành công và lỗi theo status 200, và vì sao mọi trả lời khác 200 gọi callback hai lần. Bản viết lại có phép kiểm theo từng đoạn đường dẫn, một cờ chung cho mọi sự kiện, và XHR giả để test thứ tự sự kiện.'
date: '2026-12-24T21:00'
series: facebook
seriesOrder: 308
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-cors-request-once.png
tags: ['facebook', 'xhr', 'cors', 'security', 'javascript']
---

Nút "Thích" hay khung bình luận nhúng trên một trang tin tức là SDK JavaScript của Facebook chạy trên origin của trang đó. Khi cần gọi Graph API, SDK phải gửi request sang một origin khác. Trình duyệt cho phép việc này nếu máy chủ trả header CORS, và SDK có một module nhỏ để làm: `CORSRequest`.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `CORSRequest` dài chưa tới 100 dòng, gồm ba phần: kiểm đường dẫn có ".." không, ghép tham số vào URL hay vào body, và gắn handler cho XHR sao cho callback "chỉ chạy một lần". Cả ba phần đều có chỗ hụt nhỏ, và phần thứ ba lộ ra ở một thứ tự sự kiện mà trình duyệt nào cũng tuân theo.

> [!TIP]
> **Tóm tắt**
> - Chặn path traversal bằng `url.includes('/../')` và ba biến thể có gạch ngược. Bỏ sót `/..` ở cuối, `%2e%2e`, và chặn nhầm URL có `/../` nằm trong query.
> - Luôn thêm `suppress_http_code=1`, bằng cách sửa thẳng object tham số người gọi đưa vào. So method với chuỗi `"post"` viết thường, nên `"POST"` đi đường GET và đưa tham số lên URL.
> - Hai hàm "chạy một lần" riêng cho load và error. `readystatechange` với status khác 200 gọi nhánh lỗi, rồi sự kiện `load` vẫn tới và gọi nhánh thành công: callback chạy hai lần với mọi status khác 200, kể cả 201.
> - Tôi đoán `suppress_http_code=1` bảo máy chủ luôn trả 200 và để lỗi trong body, nên lỗi gọi hai lần hiếm khi lộ.
> - Bản viết lại: kiểm từng đoạn của phần đường dẫn sau khi giải mã, không đụng vào tham số của người gọi, một cờ chung cho mọi sự kiện, 2xx là thành công, phân biệt lỗi mạng với hết giờ.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/cors-request-once" title="Demo Request khác origin, callback đúng một lần" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/cors-request-once" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/corsRequest.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/corsRequest.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hàng nút đầu là sáu URL. Bấm `/v2/me/..` hay `/v2/%2e%2e/admin`: log ghi bản gốc "cho qua" (dòng đỏ), bản mới "chặn", và ô "URL lọt qua bản gốc" tăng. Bấm `/v2/feed?next=/a/../b`: bản gốc chặn, bản mới cho qua vì ".." nằm trong query. Hàng nút thứ hai bắn một kiểu trả lời vào hai XHR giả. "Server trả 200" làm mỗi bản gọi callback một lần. "Server trả 201" hay "Server trả 404 có body" làm ô "Callback bản gốc" tăng 2, kèm dòng log "callback lần 2". "Gửi với method "POST"" cho thấy bản gốc đưa tham số lên URL và object tham số của người gọi bị thêm `suppress_http_code`.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// CORSRequest (rút gọn, tên đặt lại)
function createTransport(method, url) {
  if (!self.XMLHttpRequest) return null;
  let xhr = new XMLHttpRequest();
  const noop = () => {};
  if ('withCredentials' in xhr) {
    xhr.open(method, url, true);
    xhr.setRequestHeader('Content-type', 'application/x-www-form-urlencoded');
  } else if (self.XDomainRequest) {
    xhr = new XDomainRequest();                 // IE 8, 9
    try { xhr.open(method, url); xhr.onprogress = xhr.ontimeout = noop; } catch (e) { return null; }
  } else return null;

  const transport = { send: (body) => xhr.send(body) };
  let onLoad = () => { onLoad = noop; transport.onload?.(xhr); };
  let onError = () => { onError = noop; transport.onerror?.(xhr); };
  xhr.onload = () => onLoad();
  xhr.onerror = () => onError();
  xhr.onreadystatechange = () => {
    if (xhr.readyState == 4) xhr.status == 200 ? onLoad() : onError();
  };
  return transport;
}

function execute(url, method, params, callback) {
  if (url.includes('/../') || url.includes('/..\\') || url.includes('\\../') || url.includes('\\..\\')) {
    Log.error('path traversal is not allowed.');
    return false;
  }
  params.suppress_http_code = 1;
  let body = QueryString.encode(params);
  if (method != 'post') { url = QueryString.appendToUrl(url, body); body = ''; }
  const t = createTransport(method, url);
  if (!t) return false;
  t.onload = (x) => callback(safelyParseResponse(x.responseText, url));
  t.onerror = (x) => callback(x.responseText
    ? safelyParseResponse(x.responseText, url)
    : { error: { ...PARSE_ERROR_TEMPLATE, status: x.status } });
  t.send(body);
  return true;
}
```

`'withCredentials' in xhr` là cách cũ để hỏi "XHR này có hỗ trợ CORS không": thuộc tính đó ra đời cùng XHR level 2. Thiếu nó thì thử `XDomainRequest`, đối tượng riêng của IE 8 và 9, không gửi được header tuỳ ý (nên không có dòng `setRequestHeader` ở nhánh đó) và không có `readyState`. Gán `onprogress` và `ontimeout` thành hàm rỗng là một mẹo được nhắc nhiều cho IE 9: thiếu chúng thì request đôi khi bị huỷ giữa chừng.

## Bên trong: ba chỗ hụt

**1. Phép kiểm ".." là phép tìm chuỗi con trong cả URL.** Bốn mẫu `/../`, `/..\`, `\../`, `\..\` bắt được trường hợp hay gặp nhất: đường dẫn Graph API ghép từ đầu vào của trang nhúng, kiểu `'/' + userInput + '/feed'`, với `userInput` là `../admin`. Nhưng vì chỉ tìm chuỗi con:

- `/v2/me/..` (".." ở cuối, không có gạch phía sau) lọt qua.
- `/v2/%2e%2e/admin` lọt qua. Trình duyệt chuẩn hoá `%2e%2e` thành ".." khi phân tích URL (chuẩn URL coi `%2e%2e` là một đoạn chấm chấm), nên request thật đi tới `/admin`.
- `/v2/feed?next=/a/../b` bị chặn, dù ".." chỉ nằm trong giá trị một tham số query và không hề đổi đường dẫn.

Đây là một lớp phòng thủ phía SDK, không phải lớp duy nhất: máy chủ Graph API chắc chắn có kiểm tra riêng (tôi suy luận, không thấy được phía máy chủ). Nhưng nếu đã kiểm thì nên kiểm đúng thứ trình duyệt sẽ gửi đi.

**2. Sửa tham số của người gọi, và so method phân biệt hoa thường.** `params.suppress_http_code = 1` ghi thẳng vào object người gọi truyền vào. Người gọi dùng lại object đó cho request khác thì mang theo trường này mà không biết. `method != 'post'` chỉ đúng khi nơi gọi viết thường; truyền `'POST'` thì tham số bị nối vào URL, body rỗng, và `xhr.open('POST', url)` gửi POST không có body. Trong SDK, tôi đoán mọi nơi gọi đều viết thường, nên lỗi này nằm im.

**3. Hai cờ riêng, một thứ tự sự kiện cố định.** Khi máy chủ trả lời, XHR bắn `readystatechange` (với `readyState` 4) **trước**, rồi mới tới `load`. Sự kiện `load` bắn cho mọi trả lời HTTP, kể cả 404 hay 500; `error` chỉ dành cho lỗi mạng. Đi theo code:

| Trả lời | `readystatechange` | `load` | Callback chạy |
| --- | --- | --- | --- |
| 200 | `onLoad()` | `onLoad` đã thành hàm rỗng | 1 lần |
| 201, 204 | `onError()` | `onLoad()` vẫn còn nguyên | 2 lần: lỗi rồi thành công |
| 404 có body | `onError()` | `onLoad()` | 2 lần, cùng một nội dung |
| Lỗi mạng (status 0) | `onError()` | không có, `error` tới và gặp hàm rỗng | 1 lần |

Mỗi hàm tự biến mình thành hàm rỗng sau lần đầu, nên mỗi nhánh chạy tối đa một lần, nhưng hai nhánh không biết gì về nhau. Thứ cần là một cờ cho cả request: "đã có kết quả chưa".

Vì sao lỗi này không gây chuyện lớn? `suppress_http_code=1` là một tham số Graph API được ghi trong tài liệu cũ: máy chủ luôn trả status 200, lỗi nằm trong body dạng `{ error: {...} }`. Với tham số đó, gần như mọi trả lời là 200 và bảng trên chỉ còn dòng đầu. Tôi đoán đây là lý do chính của tham số: `XDomainRequest` không đọc được status, và IE cũ không gọi `onload` cho trả lời lỗi, nên ép mọi thứ về 200 là cách có một đường xử lý cho mọi trình duyệt. Hai lần gọi chỉ lộ ra khi một proxy, CDN hay trang lỗi của máy chủ trả status khác 200.

## Viết lại

::: spoiler `src/lib/corsRequest.ts`: kiểm đường dẫn theo đoạn, ghép request không đụng tham số, callback đúng một lần
```ts /**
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
```
:::

## Đi qua code

**`traversalReason(url)`** cắt bỏ phần từ `?` hoặc `#`, rồi giải mã phần trăm tối đa ba lần (dừng sớm khi không đổi nữa), để bắt cả `%252e%252e` là ".." mã hoá hai lớp. Mã hoá hỏng (`%E0%A4%A` thiếu byte) thì `decodeURIComponent` ném, và hàm coi đó là lý do để chặn: một URL không giải mã được không nên được gửi đi. Sau đó đổi gạch ngược thành gạch xuôi (trình duyệt cũng làm vậy với URL http) và so từng đoạn với `".."`. Hàm trả lý do thay vì `true/false`, để log và demo nói được vì sao.

**`buildRequest(url, method, params)`** sao chép tham số trước khi thêm `suppress_http_code`, viết hoa method và chỉ nhận GET hay POST, nối query bằng `&` nếu URL đã có `?`, và giữ `#hash` ở cuối. `legacyBuild` giữ hành vi cũ để so.

**`settleOnce(xhr, done)`** gắn bốn handler chia nhau một biến `settled`. Cái đầu tiên tới quyết định kết quả; sau đó mọi handler bị gỡ (gán `null`) để XHR không giữ closure. `readystatechange` với status 0 bị bỏ qua có chủ ý: status 0 nghĩa là lỗi mạng, bị huỷ hoặc hết giờ, và sự kiện `error` hay `timeout` theo sau nói rõ là cái nào. Thành công là mọi status từ 200 tới 299.

**`legacyAttach`** giữ nguyên hai cờ riêng của bản gốc, cho demo và test.

**`FakeXhr`** bắn sự kiện đúng thứ tự trình duyệt: `respond(status, text)` đặt `readyState` 4, gọi `onreadystatechange` rồi `onload`; `failNetwork()` và `timeOut()` đặt status 0 rồi gọi `onerror` hoặc `ontimeout`. Không có nó, test với XHR giả viết tay rất dễ chỉ gọi `onload` và không bao giờ thấy lỗi gọi hai lần.

**`sendForm(options)`** ghép tất cả lại: kiểm URL, ghép request, mở XHR (truyền `createXhr` để test), đặt `Content-Type` cho POST, gắn `settleOnce`, gửi. Trả `{ sent: false, reason }` thay vì `false` trơn.

## Tại sao không làm cách khác?

**`fetch`.** Ngày nay không còn lý do để dùng XHR cho request kiểu này: `fetch` trả Promise, settle đúng một lần theo định nghĩa, `response.ok` là 2xx, lỗi mạng là reject, hết giờ dùng `AbortSignal.timeout(ms)`. Module này viết cho thời phải chạy trên IE 8. Phần đáng học khi vẫn phải gắn handler cho một nguồn có nhiều sự kiện kết thúc (XHR, WebSocket, worker, iframe) là: một cờ cho cả vòng đời, không phải một cờ cho mỗi handler.

**Chỉ nghe `loadend`.** XHR level 2 có `loadend`, bắn đúng một lần sau `load`, `error`, `abort` hoặc `timeout`. Nghe mỗi `loadend` rồi đọc `status` là cách gọn nhất nếu không cần hỗ trợ trình duyệt cũ. Nhưng `loadend` không cho biết lỗi mạng hay hết giờ; muốn phân biệt vẫn phải nghe `error` và `timeout`, và lúc đó lại cần cờ chung.

**Chặn ".." bằng `new URL()`.** `new URL('/v2/%2e%2e/admin', base).pathname` trả `/admin`: trình duyệt đã tự chuẩn hoá. Cách chắc nhất là ghép URL, chuẩn hoá bằng `URL`, rồi kiểm `pathname` còn nằm dưới tiền tố cho phép (`/v2/`) không. Bản viết lại chọn kiểm đoạn ".." vì nó không cần biết tiền tố, nhưng nếu biết trước tiền tố, so sánh tiền tố sau chuẩn hoá là chặt hơn.

**Mã hoá từng đoạn thay vì kiểm.** Nếu đầu vào chỉ là một id, `encodeURIComponent(id)` biến `../admin` thành `..%2Fadmin`, một đoạn duy nhất, không thể đổi đường dẫn. Đây là cách nên làm ở chỗ ghép URL. Phép kiểm trong `CORSRequest` là chốt chặn cuối cho những chỗ quên mã hoá.

## Edge case và cạm bẫy

- **Dấu chấm mã hoá một nửa.** `.%2e` và `%2e.` cũng là đoạn chấm chấm theo chuẩn URL. Giải mã rồi mới so (như `traversalReason`) bắt cả hai; so chuỗi trước khi giải mã thì không.
- **Đoạn ".".** `/v2/./me` vô hại nhưng cũng bị trình duyệt chuẩn hoá. Không cần chặn, chỉ cần biết URL gửi đi có thể khác chuỗi bạn ghép.
- **XHR bị huỷ.** `xhr.abort()` bắn `readystatechange` (readyState 4, status 0) rồi `abort`. `settleOnce` không nghe `abort`, nên request bị huỷ không gọi `onDone`; nếu cần, thêm `onabort` vào cùng cờ.
- **Body JSON hỏng.** `safeParse` trả `{ error: { type: 'parse', status } }` thay vì ném, để nơi gọi chỉ có một kiểu kết quả phải xử lý. Trang lỗi HTML từ proxy (502) là trường hợp hay gặp.
- **Cookie và `withCredentials`.** Code gốc chỉ dùng `withCredentials` để dò tính năng, không bật nó, nên request không mang cookie của miền đích. Với Graph API, xác thực đi bằng `access_token` trong tham số. Bật `withCredentials` thì máy chủ phải trả `Access-Control-Allow-Credentials: true` và một origin cụ thể, không dùng `*` được.
- **`Content-Type` và preflight.** `application/x-www-form-urlencoded` là một trong ba kiểu "đơn giản" theo chuẩn CORS, nên POST không cần preflight `OPTIONS`. Đổi sang `application/json` là thêm một vòng request.

## Dùng trong dự án

```ts
import { sendForm, type Outcome } from './lib/corsRequest';

export function graphCall(path: string, params: Record<string, string>, token: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const result = sendForm({
      url: `https://graph.example.com/v2/${path}`,
      method: 'GET',
      params: { ...params, access_token: token },
      onDone: (o: Outcome) => {
        if (o.kind === 'ok') resolve(o.data);
        else if (o.kind === 'http') reject(Object.assign(new Error(`HTTP ${o.status}`), { data: o.data }));
        else reject(new Error(o.kind === 'timeout' ? 'Hết giờ' : 'Lỗi mạng'));
      },
    });
    if (!result.sent) reject(new Error(`Không gửi: ${result.reason}`));
  });
}

// Với trình duyệt hiện đại, tương đương bằng fetch:
// const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
// if (!res.ok) throw new Error(`HTTP ${res.status}`);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { FakeXhr, buildRequest, legacyAttach, legacyBuild, legacyHasTraversal, sendForm, settleOnce, traversalReason } from './corsRequest';

describe('corsRequest', () => {
  it('bản gốc bỏ sót ".." ở cuối và mã hoá phần trăm, chặn nhầm query', () => {
    expect(legacyHasTraversal('/v2/me/..')).toBe(false);
    expect(legacyHasTraversal('/v2/%2e%2e/admin')).toBe(false);
    expect(legacyHasTraversal('/v2/feed?next=/a/../b')).toBe(true);
  });

  it('bản mới kiểm từng đoạn của phần đường dẫn sau khi giải mã', () => {
    expect(traversalReason('/v2/me/..')).toContain('..');
    expect(traversalReason('/v2/%252e%252e/x')).toContain('..');
    expect(traversalReason('/v2/..\\x')).toContain('..');
    expect(traversalReason('/v2/feed?next=/a/../b')).toBeNull();
    expect(traversalReason('/v2/%E0%A4%A')).toBe('mã hoá phần trăm hỏng');
  });

  it('bản gốc gọi callback hai lần với mọi status khác 200', () => {
    for (const status of [201, 404, 500]) {
      const x = new FakeXhr();
      const calls: unknown[] = [];
      legacyAttach(x, (r) => calls.push(r));
      x.respond(status, '{"a":1}');
      expect(calls).toHaveLength(2);
    }
  });

  it('bản mới settle đúng một lần và phân loại kết quả', () => {
    const run = (fire: (x: FakeXhr) => void) => {
      const x = new FakeXhr();
      const out: unknown[] = [];
      settleOnce(x, (o) => out.push(o));
      fire(x);
      return out;
    };
    expect(run((x) => x.respond(201, '{"id":1}'))).toEqual([{ kind: 'ok', status: 201, data: { id: 1 } }]);
    expect(run((x) => x.respond(404, 'not json'))).toEqual([{ kind: 'http', status: 404, data: { error: { type: 'parse', status: 404 } } }]);
    expect(run((x) => x.failNetwork())).toEqual([{ kind: 'network' }]);
    expect(run((x) => x.timeOut())).toEqual([{ kind: 'timeout' }]);
  });

  it('không sửa tham số của người gọi, method không phân biệt hoa thường', () => {
    const p = { a: 1 };
    expect(legacyBuild('/x', 'POST', p).url).toBe('/x?a=1&suppress_http_code=1');
    expect(p).toEqual({ a: 1, suppress_http_code: 1 });
    const q = { a: 1 };
    expect(buildRequest('/x', 'POST', q)).toEqual({ method: 'POST', url: '/x', body: 'a=1&suppress_http_code=1' });
    expect(q).toEqual({ a: 1 });
    expect(buildRequest('/x?b=2#h', 'get', {}).url).toBe('/x?b=2&suppress_http_code=1#h');
  });

  it('sendForm từ chối URL xấu và gửi đúng request', () => {
    expect(sendForm({ url: '/me/..', onDone: () => {} })).toEqual({ sent: false, reason: 'có đoạn ".."' });
    let xhr: FakeXhr | undefined;
    const done: unknown[] = [];
    sendForm({ url: '/me', method: 'post', params: { m: 'hi' }, createXhr: () => (xhr = new FakeXhr()), onDone: (o) => done.push(o) });
    expect(xhr!.sent).toEqual({ method: 'POST', url: '/me', body: 'm=hi&suppress_http_code=1' });
    xhr!.respond(200, '{"ok":true}');
    expect(done).toHaveLength(1);
  });
});
```
:::

## So với thư viện và chuẩn web

- **XMLHttpRequest Living Standard** định nghĩa thứ tự: `readystatechange` (DONE) rồi `load` hoặc `error`/`timeout`/`abort`, rồi `loadend`. `load` bắn cho mọi trả lời HTTP, không phân biệt status.
- **WHATWG URL** coi `..`, `.%2e`, `%2e.` và `%2e%2e` (không phân biệt hoa thường) đều là "double-dot segment", và xoá chúng khi phân tích URL.
- **`fetch`** settle một lần, `response.ok` là 2xx, và với `AbortSignal.timeout()` thì phân biệt được hết giờ (`TimeoutError`) với lỗi mạng (`TypeError`).
- **axios** dùng XHR trong trình duyệt và cũng gắn handler cho nhiều sự kiện; theo tôi biết nó dựa vào `onloadend` khi có, và tự huỷ handler sau khi settle, đúng ý "một cờ chung".
- Trong series: [gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher), [gắn token chống CSRF đúng chỗ](/blogs/facebook-csrf-token-attach), [upload video tiếp tục được khi rớt mạng](/blogs/facebook-resumable-upload).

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

- **#308 Callback đúng một lần cho request CORS** (bài này)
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




