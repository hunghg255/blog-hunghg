---
title: 'Học từ Facebook #218: Một request, nhiều phản hồi qua JSONP, iframe ẩn và fetch stream'
description: 'AsyncRequest của facebook.com có một chế độ mà máy chủ trả lời cùng một request nhiều lần. Ba cách vận chuyển (thẻ script JSONP, iframe ẩn, fetch đọc luồng) dùng chung một giao diện, một sổ đăng ký toàn cục theo id, và một quy ước "respond không giữ mở là xong". Bài này đọc JSONPTransport, FetchStreamTransport, rồi viết lại thành một lớp có thể test được.'
date: '2026-12-15T12:00'
series: facebook
seriesOrder: 218
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-multi-response-transport.png
tags: ['facebook', 'jsonp', 'iframe', 'fetch', 'streaming', 'javascript']
---

Một request thường có một phản hồi. Nhưng có những trang muốn máy chủ gửi về từng phần: phần khung trước, nội dung sau, dữ liệu nặng cuối cùng, mỗi phần đến là vẽ ngay. XHR thường không làm được điều đó cho gọn, nên facebook.com có ba đường khác cho cùng một ý: chèn thẻ `<script>` (JSONP), đặt `src` cho một iframe ẩn, hoặc `fetch` rồi đọc `response.body` thành từng khối.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hai module làm việc này là `JSONPTransport` (JSONP và iframe) và `FetchStreamTransport`. `AsyncRequest` chọn chúng theo tuỳ chọn, rồi đánh dấu từng phản hồi là đầu tiên hay cuối cùng.

> [!TIP]
> **Tóm tắt**
> - Ba cách vận chuyển chung một giao diện: `send()`, sự kiện `response` (nhiều lần), sự kiện `abort`, `hasFinished()`.
> - JSONP và iframe: mỗi request có một id trong sổ toàn cục; id đi theo URL (`__adt`), và script hay trang trả về gọi `respond(id, payload, keepOpen)`.
> - `respond` không có `keepOpen` thì xoá id khỏi sổ: đó chính là tín hiệu "xong". Lời gọi tới id đã xoá bị bỏ qua.
> - iframe tải xong mà chưa có phản hồi nào thì coi như lỗi và huỷ. Dữ liệu từ iframe được chép qua JSON để tách khỏi realm của iframe.
> - Fetch stream: đọc luồng tới từng dấu phân cách `/*<!-- fetch-stream -->*/`, mỗi khối là JSON `{ content, finished }`; khối đầu bắt đầu bằng `<` nghĩa là máy chủ trả nhầm HTML.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/multi-response" title="Demo multi response" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/multi-response" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/multiResponse.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/multiResponse.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo không gọi mạng thật: một "máy chủ" giả gọi `respond` theo nhịp 0,45 giây. Bấm "Gửi qua JSONP" để thấy ba phản hồi, hai cái đầu ghi "còn chờ tiếp", ô "Request còn sống" trống lại sau cái thứ ba. Bấm rồi "Huỷ request vừa gửi" ngay: các script tới sau báo "đã xong hoặc đã huỷ, bỏ qua". Bật "iframe lỗi" rồi "Gửi qua iframe": iframe tải xong mà không gọi `respond`, request bị huỷ. Phần dưới đọc một luồng byte cắt ngang giữa khối thứ hai; bộ đọc vẫn ra đúng ba khối và không đọc khối thứ tư vì khối ba có `finished`.

## Facebook làm thế nào?

Phía `AsyncRequest`, lúc gửi:

```js
// AsyncRequest.send (rút gọn)
if (this.getOption('useFetchWithIframeFallback'))
  try {
    const t = new FetchStreamTransport(this.uri);   // ném lỗi nếu trình duyệt thiếu ReadableStream...
    this.setJSONPTransport(t); t.send();
    this.setOption('useIframeTransport', false);
    return true;
  } catch {
    this.setOption('useFetchWithIframeFallback', false);
    this.setOption('useIframeTransport', true);     // rơi xuống iframe
  }
if (this.getOption('jsonp') || this.getOption('useIframeTransport')) {
  requireLazy(['JSONPTransport'], (JSONPTransport) => {
    const t = new JSONPTransport(this.getOption('jsonp') ? 'jsonp' : 'iframe', this.uri);
    this.setJSONPTransport(t); t.send();
  });
  return true;
}

_handleJSONPResponse(_, data) {
  data.bootloadOnly || (this.is_first = this.is_first === undefined);
  const r = this._interpretResponse(data);
  r.asyncResponse.is_first = this.is_first;
  r.asyncResponse.is_last = this.transport.hasFinished();
  this.invokeResponseHandler(r);
  if (this.transport.hasFinished()) delete this.transport;
}
```

Bản thân `JSONPTransport`:

```js
// JSONPTransport (rút gọn)
const live = {}; let nextId = 2;
constructor(type, uri) { live[this.getID()] = this; }
getID()       { return this._id || (this._id = nextId++); }
hasFinished() { return !(this.getID() in live); }
getRequestURI() {
  return new URI(this._uri).addQueryData({ __a: 1, __adt: this.getID(), __req: 'jsonp_' + this.getID() });
}
send() {
  if (this._type === 'jsonp')
    setTimeout(() => document.body.appendChild(script({ src: this.getRequestURI() })), 0);
  else {
    const f = this.getTransportFrame();            // <iframe class="hidden_elem" src="javascript:void(0)">
    f.onload = this._checkForErrors.bind(this);
    f.src = this.getRequestURI();
  }
  this._continuation = TimeSlice.getGuardedContinuation('JSONPTransport: waiting for first response');
}
_checkForErrors() { this._hasResponse || this.abort(); }

static respond(id, payload, keepOpen) {
  const t = live[id]; if (!t) return;
  t._hasResponse = true;
  if (!keepOpen) delete live[id];
  if (t._type == 'iframe')
    payload = typeof payload === 'string' ? JSON.parse(payload) : JSON.parse(JSON.stringify(payload));
  t.handleResponse(payload);    // inform('response'); xong thì setTimeout(_cleanup) gỡ iframe
}
```

Và `FetchStreamTransport`, phần đọc luồng:

```js
// FetchStreamTransport (rút gọn)
constructor(uri) {
  if (!self.ReadableStream || !self.fetch || !Request || !TextDecoder)
    throw new Error('fetch stream transport is not supported here');
}
send() {
  const req = new Request(this.getRequestURI() /* thêm __req: 'fetchstream_N', ajaxpipe_fetch_stream: 1 */,
                          { mode: 'same-origin', credentials: 'include' });
  read(fetch(req, { redirect: 'follow' }));
}
async read(p) {
  const res = await p;  if (!res || !res.body || !res.ok) return this.abort();
  const reader = new StreamBlockReader(res.body); let first = true;
  while (!this.finished && !this.aborted) {
    const block = await reader.readUntilStringOrEnd(FetchStreamConfig.delim);  // '/*<!-- fetch-stream -->*/'
    if (this.aborted) break;
    if (first && block.startsWith('<')) { /* log mustfix, chạy các <script> trong đó */ this.finished = true; return; }
    first = false;
    const parsed = JSON.parse(block);
    if (reader.isDone() || parsed.finished) this.finished = true;
    this.inform('response', parsed.content);
  }
}
```

## Bên trong: sổ đăng ký, keepOpen và realm của iframe

**Id là sợi dây duy nhất.** Một thẻ `<script>` tải xong không trả giá trị gì cho code đã chèn nó. Cách duy nhất để nối kết quả về đúng request là cho máy chủ biết id (`__adt` trong URL) và để script gọi một hàm toàn cục kèm id đó. Sổ `live` giữ các request đang chờ; `respond` tìm theo id. Id bắt đầu từ 2 (tôi không thấy lý do trong dump).

**"Xong" là một trạng thái của sổ, không phải một cờ.** `hasFinished()` chỉ là "id không còn trong sổ". `respond(id, x, true)` giữ id lại, để máy chủ gửi tiếp; `respond(id, x)` thì xoá. `abort()` cũng xoá. Cách này cho một lợi ích phụ: script tới muộn sau khi request đã huỷ sẽ không tìm thấy id và tự bị bỏ, không cần cờ riêng.

**JSONP chèn script trong `setTimeout(0)`.** Tôi đoán là để `send()` trả về trước, cho code gọi kịp đăng ký `subscribe('response')` trong cùng lượt. Với iframe thì không cần, vì phản hồi đến sau khi trang trong iframe tải.

**iframe tải xong mà chưa có phản hồi là lỗi.** Trang trả về cho iframe gọi `parent...respond(...)` trong các thẻ script của nó. Nếu máy chủ trả trang lỗi, các thẻ đó không có, và `onload` của iframe là tín hiệu duy nhất: tải xong mà `_hasResponse` vẫn sai thì huỷ. Với JSONP không có kiểm tra tương đương trong module này.

**Chép qua JSON khi dữ liệu đến từ iframe.** Object tạo trong iframe thuộc về realm của iframe: `Array.isArray` vẫn đúng, nhưng `instanceof Array` thì sai, và khi iframe bị gỡ thì object đó có thể giữ cả document của iframe lại trong bộ nhớ (tôi đoán đây là lý do chính). `JSON.parse(JSON.stringify(x))` tạo object mới trong realm của trang chính.

**Fetch stream là bản hiện đại của cùng ý.** Một request `same-origin`, cookie đi theo, máy chủ ghi từng khối JSON cách nhau bởi `/*<!-- fetch-stream -->*/`. Dấu phân cách đó vừa là comment JS vừa chứa comment HTML, nên tôi đoán nó được chọn để không thể xuất hiện ngẫu nhiên trong JSON và không phá trang nếu bị hiển thị nhầm. Khối đầu bắt đầu bằng `<` là dấu hiệu endpoint trả HTML thô; bản gốc ghi log `mustfix` rồi chạy các thẻ script trong đó, tức là vẫn hỗ trợ kiểu trả lời cũ.

**`is_first` và `is_last` cho code phía trên.** `AsyncRequest` không biết có bao nhiêu phản hồi; nó chỉ đánh dấu phản hồi đầu (bỏ qua các phản hồi chỉ để tải module, `bootloadOnly`) và phản hồi cuối (lúc transport đã xong). Handler dùng hai cờ đó để biết khi nào gỡ trạng thái đang tải.

## Viết lại

::: spoiler `src/lib/multiResponse.ts`: ba cách vận chuyển, một sổ đăng ký, và bộ đọc khối

```ts /**
 * Viết lại ý tưởng của `JSONPTransport` và `FetchStreamTransport` (facebook.com): một request mà máy
 * chủ có thể trả lời NHIỀU LẦN (từng mảnh trang, từng lô dữ liệu), qua ba cách vận chuyển chung một giao
 * diện `send / on('response') / abort / hasFinished`.
 * - JSONP: chèn thẻ `<script src="...&__adt=<id>">`; script trả về gọi `respond(id, payload, keepOpen)`;
 * - iframe: đặt `src` của một iframe ẩn; trang trong iframe gọi `parent...respond(id, json, keepOpen)`;
 *   dữ liệu từ iframe được `JSON.parse(JSON.stringify(...))` để tách khỏi realm của iframe; iframe tải xong
 *   mà chưa có phản hồi nào thì coi như lỗi và huỷ;
 * - fetch stream: đọc `response.body` tới từng dấu phân cách, mỗi khối là JSON `{ content, finished }`.
 * Sổ đăng ký toàn cục giữ request còn sống theo id; `respond` không có `keepOpen` thì xoá khỏi sổ, và đó
 * là dấu hiệu "xong".
 * Khác bản gốc: DOM đi qua một `host` để test được; sự kiện bằng `on()` thay vì ArbiterMixin; bộ đọc khối
 * là async generator; khối đầu là HTML thì báo lỗi thay vì `eval` các thẻ script trong đó.
 */

export type TransportKind = 'jsonp' | 'iframe';
export type TransportEvent = { type: 'response'; payload: unknown } | { type: 'abort' };
export type TransportListener = (e: TransportEvent) => void;

export interface TransportHost {
  /** Chèn một thẻ script (JSONP). */
  injectScript(src: string): void;
  /** Tạo iframe ẩn, gọi `onload` khi nó tải xong. */
  createFrame(name: string, src: string, onload: () => void): { remove(): void };
  /** Mặc định `setTimeout(fn, 0)`. */
  defer?(fn: () => void): void;
}

let nextId = 2; // bản gốc bắt đầu từ 2
const live = new Map<number, MultiResponseTransport>();

/** Tách dữ liệu khỏi realm của iframe: chuỗi thì parse, object thì sao chép sâu qua JSON. */
export function cloneFromOtherRealm(v: unknown): unknown {
  return typeof v === 'string' ? JSON.parse(v) : JSON.parse(JSON.stringify(v));
}

export function liveTransportIds(): number[] {
  return [...live.keys()];
}

export class MultiResponseTransport {
  readonly id: number;
  readonly kind: TransportKind;
  readonly uri: string;
  private readonly host: TransportHost;
  private readonly listeners = new Set<TransportListener>();
  private hasResponse = false;
  private aborted = false;
  private frame: { remove(): void } | null = null;

  constructor(kind: TransportKind, uri: string, host: TransportHost) {
    this.kind = kind;
    this.uri = uri;
    this.host = host;
    this.id = nextId++;
    live.set(this.id, this);
  }

  on(fn: TransportListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get finished(): boolean {
    return !live.has(this.id);
  }

  requestURI(): string {
    const sep = this.uri.includes('?') ? '&' : '?';
    return `${this.uri}${sep}__a=1&__adt=${this.id}&__req=jsonp_${this.id}`;
  }

  send(): void {
    const src = this.requestURI();
    const defer = this.host.defer ?? ((fn: () => void) => void setTimeout(fn, 0));
    if (this.kind === 'jsonp') {
      defer(() => this.host.injectScript(src));
    } else {
      this.frame = this.host.createFrame(`transport_frame_${this.id}`, src, () => this.checkForErrors());
    }
  }

  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.cleanup();
    live.delete(this.id);
    this.emit({ type: 'abort' });
  }

  /** Gọi bởi script JSONP hoặc trang trong iframe. */
  static respond(id: number, payload: unknown, keepOpen = false): boolean {
    const t = live.get(id);
    if (!t) return false; // đã xong hoặc đã huỷ: bỏ qua
    t.hasResponse = true;
    if (!keepOpen) live.delete(id);
    const data = t.kind === 'iframe' ? cloneFromOtherRealm(payload) : payload;
    t.emit({ type: 'response', payload: data });
    if (t.finished) (t.host.defer ?? ((fn: () => void) => void setTimeout(fn, 0)))(() => t.cleanup());
    return true;
  }

  private checkForErrors(): void {
    if (!this.hasResponse) this.abort();
  }

  private cleanup(): void {
    this.frame?.remove();
    this.frame = null;
  }

  private emit(e: TransportEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }
}

/** Đọc luồng byte tới từng dấu phân cách (như StreamBlockReader.readUntilStringOrEnd). */
export async function* readBlocks(body: ReadableStream<Uint8Array>, delim: string): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    let i: number;
    while ((i = buf.indexOf(delim)) !== -1) {
      yield buf.slice(0, i);
      buf = buf.slice(i + delim.length);
    }
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
  }
  buf += decoder.decode();
  if (buf) yield buf;
}

export type StreamEvent =
  | { type: 'response'; payload: unknown; finished: boolean }
  | { type: 'html'; text: string }
  | { type: 'abort'; reason: string };

/** Đọc các khối JSON `{ content, finished }`; dừng khi `finished`, khi hết luồng hoặc khi bị huỷ. */
export async function consumeStream(
  body: ReadableStream<Uint8Array>,
  delim: string,
  onEvent: (e: StreamEvent) => void,
  signal?: { aborted: boolean },
): Promise<number> {
  let n = 0;
  let first = true;
  try {
    for await (const block of readBlocks(body, delim)) {
      if (signal?.aborted) return n;
      if (first && block.trimStart().startsWith('<')) {
        onEvent({ type: 'html', text: block });
        return n;
      }
      first = false;
      const parsed = JSON.parse(block) as { content: unknown; finished?: boolean };
      n++;
      onEvent({ type: 'response', payload: parsed.content, finished: !!parsed.finished });
      if (parsed.finished) return n;
    }
  } catch (err) {
    onEvent({ type: 'abort', reason: String(err) });
  }
  return n;
}

/** Tạo luồng byte từ các chuỗi, mỗi chuỗi cách nhau `ms` (để demo và test). */
export function streamFromChunks(chunks: string[], ms = 0): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (i >= chunks.length) return ctrl.close();
      if (ms) await new Promise((r) => setTimeout(r, ms));
      ctrl.enqueue(enc.encode(chunks[i++]));
    },
  });
}
```

:::

## Đi qua code

- **`TransportHost`** gom phần đụng DOM (chèn script, tạo iframe, hoãn một lượt) để test và demo thay bằng bản giả. Bản gốc gọi `DOM.appendContent` thẳng.
- **`MultiResponseTransport`** là `JSONPTransport` với `on()` thay cho `ArbiterMixin`. `finished` vẫn là "id không còn trong `live`", đúng như bản gốc.
- **`respond`** trả về `true`/`false` để biết lời gọi có được nhận không; bản gốc không trả gì. Dọn iframe sau một lượt, như `setTimeout(_cleanup, 0)`.
- **`cloneFromOtherRealm`** giữ đúng hai nhánh: chuỗi thì `JSON.parse`, object thì chép qua JSON.
- **`readBlocks`** là async generator thay cho `StreamBlockReader.readUntilStringOrEnd`: giữ phần thừa sau dấu phân cách cho lần đọc sau, giải mã UTF-8 với `stream: true` để không cắt đôi một ký tự nhiều byte.
- **`consumeStream`** trả sự kiện `html` thay vì chạy script trong khối HTML. Chạy `eval` trên nội dung máy chủ trả về là việc một ứng dụng mới không nên chép.

## Tại sao không làm cách khác?

**Tại sao không dùng Server-Sent Events?** SSE là luồng sự kiện cho cả phiên, chỉ hỗ trợ GET, và mỗi kết nối chiếm một kết nối HTTP/1.1 (giới hạn 6 mỗi tên miền). Ở đây mỗi request có điểm kết thúc rõ ràng và thường là POST trong `AsyncRequest`; một luồng fetch theo request khớp hơn.

**Tại sao giữ JSONP khi đã có fetch?** Chế độ fetch ném lỗi ngay trong constructor nếu thiếu `ReadableStream`, `fetch`, `Request` hoặc `TextDecoder`, và `AsyncRequest` bắt lỗi đó để rơi xuống iframe. JSONP còn dùng được cho request khác tên miền mà không cần CORS (đổi lại là tin tưởng hoàn toàn máy chủ kia, vì script của nó chạy trong trang của bạn).

**Tại sao không dùng `postMessage` cho iframe?** Trang trong iframe cùng origin với trang chính, nên gọi thẳng hàm của cửa sổ cha nhanh hơn và đồng bộ. `postMessage` cần khi khác origin, như ở [#221](/blogs/facebook-xd-arbiter-buffer-handshake).

## Edge case và cạm bẫy

- **Không có hạn giờ.** Cả hai module không tự huỷ sau một khoảng thời gian: một script JSONP lỗi mạng sẽ để request treo trong sổ mãi. Phần hạn giờ (nếu có) nằm ở `AsyncRequest`. Bản viết lại cũng không có; nên thêm ở code gọi.
- **Script JSONP lỗi không được phát hiện.** Thẻ `<script>` có sự kiện `error`, nhưng module không nghe. Nếu tự viết, gắn `onerror` để gọi `abort()`.
- **Fetch stream hết luồng không có `finished`.** Bản gốc coi `reader.isDone()` là xong, kể cả khi khối cuối không ghi `finished`. Bản viết lại cũng dừng khi hết luồng; nếu cần phân biệt "máy chủ đóng giữa chừng" với "xong", hãy so khối cuối.
- **Khối không phải JSON.** `JSON.parse` ném lỗi; trong bản gốc lỗi đó thoát khỏi vòng đọc. Bản viết lại bắt và phát `abort` với lý do.
- **`src` ban đầu của iframe.** Bản gốc tạo iframe với `src="javascript:void(0)"` để có một document trống mà không tải gì, rồi mới đổi sang URL thật. Nếu trang có Content-Security-Policy cấm URL `javascript:`, dùng `about:blank` thay vào.
- **`respond` lặp cùng id sau khi xong.** Bị bỏ qua, nên máy chủ gửi thừa không gây lỗi. Ngược lại, quên `keepOpen` ở phản hồi giữa sẽ làm các phản hồi sau bị bỏ mà không có cảnh báo nào.

## Dùng trong dự án

```ts
const t = new MultiResponseTransport('jsonp', 'https://api.example.com/feed', {
  injectScript(src) {
    const s = document.createElement('script');
    s.src = src;
    s.onerror = () => t.abort();                    // phần bản gốc thiếu
    document.body.appendChild(s);
  },
  createFrame() { throw new Error('không dùng'); },
});
(window as any).__respond = MultiResponseTransport.respond;   // máy chủ trả: __respond(<id>, {...}, true)
t.on((e) => e.type === 'response' && render(e.payload));
t.send();

// hoặc đọc luồng
const res = await fetch('/feed?stream=1', { credentials: 'include' });
await consumeStream(res.body!, '/*<!-- fetch-stream -->*/', (e) => {
  if (e.type === 'response') render(e.payload);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { MultiResponseTransport, consumeStream, liveTransportIds, streamFromChunks, type TransportHost } from './multiResponse';

function host(log: string[]): TransportHost & { load?: () => void } {
  const h: TransportHost & { load?: () => void } = {
    defer: (fn) => fn(),
    injectScript: (src) => log.push(src),
    createFrame: (_name, src, onload) => {
      log.push(src);
      h.load = onload;
      return { remove: () => log.push('removed') };
    },
  };
  return h;
}

describe('MultiResponseTransport', () => {
  it('nhận nhiều phản hồi, phản hồi không giữ mở thì xong', () => {
    const log: string[] = [];
    const t = new MultiResponseTransport('jsonp', '/feed?x=1', host(log));
    const got: unknown[] = [];
    t.on((e) => e.type === 'response' && got.push(e.payload));
    t.send();
    expect(log[0]).toContain(`__adt=${t.id}`);
    MultiResponseTransport.respond(t.id, 1, true);
    expect(t.finished).toBe(false);
    MultiResponseTransport.respond(t.id, 2);
    expect(t.finished).toBe(true);
    expect(MultiResponseTransport.respond(t.id, 3)).toBe(false);
    expect(got).toEqual([1, 2]);
  });

  it('iframe tải xong mà chưa trả gì thì bị huỷ', () => {
    const log: string[] = [];
    const h = host(log);
    const t = new MultiResponseTransport('iframe', '/x', h);
    let aborted = false;
    t.on((e) => e.type === 'abort' && (aborted = true));
    t.send();
    h.load!();
    expect(aborted).toBe(true);
    expect(liveTransportIds()).not.toContain(t.id);
    expect(log).toContain('removed');
  });

  it('dữ liệu từ iframe được chép, chuỗi thì được parse', () => {
    const t = new MultiResponseTransport('iframe', '/x', host([]));
    const got: unknown[] = [];
    t.on((e) => e.type === 'response' && got.push(e.payload));
    t.send();
    const obj = { a: [1] };
    MultiResponseTransport.respond(t.id, obj, true);
    MultiResponseTransport.respond(t.id, '{"b":2}');
    expect(got[0]).toEqual(obj);
    expect(got[0]).not.toBe(obj);
    expect(got[1]).toEqual({ b: 2 });
  });
});

describe('consumeStream', () => {
  const D = '/*<!-- fetch-stream -->*/';
  it('ghép khối bị cắt ngang và dừng ở finished', async () => {
    const a = JSON.stringify({ content: 'B' });
    const chunks = [JSON.stringify({ content: 'A' }) + D + a.slice(0, 5), a.slice(5) + D, JSON.stringify({ content: 'C', finished: true }) + D + '{"content":"Z"}'];
    const got: unknown[] = [];
    const n = await consumeStream(streamFromChunks(chunks), D, (e) => e.type === 'response' && got.push(e.payload));
    expect(n).toBe(3);
    expect(got).toEqual(['A', 'B', 'C']);
  });

  it('khối đầu là HTML thì báo và dừng', async () => {
    const types: string[] = [];
    await consumeStream(streamFromChunks(['<html>lỗi</html>' + D]), D, (e) => types.push(e.type));
    expect(types).toEqual(['html']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Server-Sent Events (`EventSource`).** Luồng sự kiện dài hạn, tự kết nối lại, chỉ GET. Hợp cho thông báo; không hợp cho "một request, vài phản hồi rồi xong".
- **`fetch` + `ReadableStream`, NDJSON.** Chuẩn hiện nay cho phản hồi từng phần: mỗi dòng một JSON. Dấu phân cách dài của Facebook làm cùng việc với ký tự xuống dòng.
- **React Server Components, `renderToReadableStream`.** Cũng gửi trang từng phần qua một luồng, kèm các thẻ script chèn dữ liệu, tức là cùng ý "máy chủ gửi script gọi hàm của client" như JSONP.
- **jQuery `$.ajax({ dataType: 'jsonp' })`.** JSONP một phản hồi, với tên callback ngẫu nhiên thay cho id.
- Trong series: [#76 tiền tố for(;;) và đọc stream](/blogs/facebook-csrf-prefix-streaming), [#203 iframe trống để ảnh không giữ sự kiện load](/blogs/facebook-async-signal-nonblocking-iframe), [#221 cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake).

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

- **#218 Một request, nhiều phản hồi** (bài này)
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




