---
title: 'Học từ Facebook #274: JSON-RPC hai chiều giữa trang và iframe, một lớp cho cả hai đầu, và vì sao một request có thể nhận hai trả lời'
description: 'Ứng dụng canvas của Facebook chạy trong iframe và nói chuyện với trang bằng JSON-RPC 2.0: trang cho iframe gọi setSize, scrollTo, showDialog; iframe cho trang gọi navigate, enterFullScreen. Lớp JSONRPC dùng cho cả hai đầu: stub tạo hàm gọi xa, local chứa hàm cho bên kia gọi, read nhận tin. Bài này đọc nó, ba chỗ dễ vấp (hàm vừa return vừa gọi resolve sinh hai trả lời, đích gửi dính cho mọi lần sau, thiếu params làm read ném lỗi), và viết lại có test.'
date: '2026-12-22T17:20'
series: facebook
seriesOrder: 274
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-json-rpc-peer.png
tags: ['facebook', 'json-rpc', 'iframe', 'postmessage', 'javascript']
---

Một ứng dụng trên nền tảng Facebook (game, ứng dụng canvas) chạy trong iframe ở domain của nhà phát triển. Iframe cần nhờ trang làm vài việc mà nó không tự làm được: đổi chiều cao khung, cuộn trang cha, mở hộp thoại của Facebook. Trang cũng cần nhờ iframe: báo chuyển trang, vào toàn màn hình, phát sự kiện. Kênh giữa hai bên chỉ là chuỗi qua `postMessage`.

Facebook đặt lên kênh đó một lớp `JSONRPC` rất nhỏ, theo chuẩn JSON-RPC 2.0. Điểm hay là cùng một lớp dùng cho cả hai đầu: mỗi bên vừa là client vừa là server. [#221](/blogs/facebook-xd-arbiter-buffer-handshake) đã đọc tầng vận chuyển `XdArbiter` bên dưới; bài này đọc tầng gọi hàm bên trên.

> [!TIP]
> **Tóm tắt**
> - `new JSONRPC(send)`: `send(chuỗi, đích)` là cách gửi một tin; lớp không biết gì về `postMessage`.
> - `stub('tên')` tạo `remote.tên(...params, callback?)`. Có callback ở cuối thì gửi request có `id` và nhớ callback; không có thì là notification.
> - `local.tên = (...params, resolve, reject) => giáTrị`: hàm cho bên kia gọi. Trả giá trị khác `undefined` là trả lời ngay; không thì gọi `resolve`/`reject` sau.
> - `read(chuỗi, ngữCảnh)`: tin không có `method` là trả lời, tìm callback theo `id`; có `method` là request, gọi hàm local và gửi trả lời ở lượt sau (`setTimeout(…, 0)`).
> - Lỗi chuẩn: không có hàm thì `-32601 Method not found`, hàm ném lỗi thì `-32603 Internal error`.
> - Ba chỗ dễ vấp: hàm vừa `return` vừa gọi `resolve` gửi hai trả lời cho một `id`; `remote(đích)` đổi đích cho mọi lần gọi sau; request thiếu `params` làm `read` ném lỗi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/json-rpc" title="Demo JSON-RPC hai chiều" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/json-rpc" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/jsonRpc.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/jsonRpc.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một trang và một iframe thanh toán giả, nối bằng kênh chuỗi có độ trễ 120 ms; nhật ký in từng tin JSON. "Hỏi tiêu đề" là request trả lời ngay. "Kiểm mã giảm giá (trả lời sau)" là hàm gọi `resolve` sau 300 ms; ô "Đang chờ trả lời" lên 1 rồi về 0. "Gọi hàm ném lỗi" và "Gọi hàm không có" trả về lỗi -32603 và -32601. "Iframe báo resize (không chờ)" là notification theo chiều ngược lại, không có `id`, không có trả lời. "Hỏi tổng tiền" gọi một hàm vừa gọi `resolve` vừa `return`: ở bản sửa chỉ có một trả lời; bấm "Bật lỗi gốc" rồi bấm lại để thấy hai trả lời, cảnh báo "Không tìm thấy callback" ở phía trang, và ô "Trả lời thừa" tăng.

## Facebook làm thế nào?

Rút gọn, đặt lại tên:

```js
// JSONRPC (rút gọn, tên đặt lại)
class JSONRPC {
  constructor(send) {
    this.counter = 0;
    this.callbacks = {};
    this.local = {};
    this.send = send;
    this.remote = (target) => { this.target = target; return this.remote; }; // đặt đích, dính cho các lần sau
  }
  stub(method) {
    this.remote[method] = (...params) => {
      const msg = { jsonrpc: '2.0', method };
      if (typeof params[params.length - 1] === 'function') {
        msg.id = ++this.counter;
        this.callbacks[msg.id] = params.pop();
      }
      msg.params = params;
      this.send(JSON.stringify(msg), this.target || { method });
    };
  }
  read(raw, context) {
    const msg = JSON.parse(raw);
    if (!msg.method) {                      // là trả lời
      const cb = this.callbacks[msg.id];
      if (!cb) return log.warn('Could not find callback %s', msg.id);
      delete this.callbacks[msg.id];
      delete msg.id; delete msg.jsonrpc;
      return cb(msg);                       // { result } hoặc { error }
    }
    const reply = msg.id
      ? (kind, value) => setTimeout(() => this.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, [kind]: value }), context), 0)
      : () => {};
    const fn = this.local[msg.method];
    if (!fn) return reply('error', { code: -32601, message: 'Method not found', data: msg.method });
    msg.params.push(reply.bind(null, 'result'), reply.bind(null, 'error'));
    try {
      const value = fn.apply(context || null, msg.params);
      if (value !== undefined) reply('result', value);
    } catch (e) {
      reply('error', { code: -32603, message: 'Internal error', data: e.message });
    }
  }
}
```

Ở trang chứa ứng dụng canvas, hàm `send` thêm tiền tố `FB_RPC:` và gửi qua `XdArbiter` tới cửa sổ của iframe, với origin của ứng dụng; origin này chỉ được đổi sau khi máy chủ xác nhận URL thuộc về ứng dụng. Phía trang khai báo các hàm local như `setSize`, `getPageInfo`, `scrollTo`, `showDialog`, và stub các hàm của iframe như `navigate`, `enterFullScreen`, `fireEvent`.

## Bên trong: một tin, hai vai

JSON-RPC 2.0 có ba loại tin, phân biệt bằng hai trường:

| Tin | Có `method` | Có `id` |
| --- | --- | --- |
| Request | có | có |
| Notification | có | không |
| Response | không | có (kèm `result` hoặc `error`) |

`read` chỉ cần xem `method` để biết mình đang đóng vai nào. Vai client: tìm callback theo `id`, xoá nó (mỗi request chỉ chờ một trả lời), gọi với `{ result }` hoặc `{ error }`. Vai server: tìm hàm local, gọi nó, gửi trả lời nếu tin có `id`.

**Callback cuối cùng là cách đánh dấu request.** `remote.getTitle(cb)` gửi request; `remote.resize(640)` gửi notification. Không cần hai API. Cái giá: một tham số thật sự là hàm ở cuối sẽ bị hiểu nhầm là callback, nhưng hàm vốn không gửi qua JSON được, nên trường hợp này không có ý nghĩa.

**Trả lời đồng bộ hay bất đồng bộ cùng một chữ ký.** Hàm local nhận thêm `resolve` và `reject` ở cuối danh sách tham số. Hàm nhanh chỉ cần `return`; hàm phải chờ thì gọi `resolve` sau. Quy ước "khác `undefined` là trả lời" gọn, nhưng có cạm bẫy: hàm nào vừa `return` vừa gọi `resolve` sẽ gửi hai trả lời, vì `reply` không nhớ đã trả lời chưa. Bên nhận xoá callback sau trả lời đầu, nên trả lời thứ hai rơi vào cảnh báo "Could not find callback". Hàm muốn trả `undefined` làm kết quả thì phải gọi `resolve(undefined)`.

**Trả lời ở lượt sau.** `setTimeout(…, 0)` làm trả lời không bao giờ tới trước khi hàm gọi xong, kể cả khi kênh đồng bộ. Phía gọi cũng không bị gọi callback lồng trong chính lời gọi của mình.

**Đích gửi.** `remote` vừa là object chứa stub vừa là một hàm: `remote(đích)` lưu đích rồi trả về chính `remote`, để viết `rpc.remote(cửaSổ).navigate(url)`. Nhưng đích được lưu vào instance, nên mọi lần gọi sau (kể cả `rpc.remote.navigate(url)` không truyền đích) vẫn đi tới đích cũ. Khi không có đích, bản gốc truyền `{ method }` cho `send`, để tầng dưới tự chọn.

**`params` thiếu.** JSON-RPC cho phép bỏ `params`, và cho phép `params` là object. `msg.params.push(...)` nằm ngoài `try`, nên tin `{ "jsonrpc": "2.0", "method": "ping", "id": 1 }` làm `read` ném `TypeError` và bên gọi không bao giờ được trả lời. Với hai đầu cùng dùng lớp này thì không xảy ra (stub luôn gửi mảng), nhưng một đầu viết bằng thư viện khác thì có.

## Viết lại

::: spoiler `src/lib/jsonRpc.ts`: một đầu JSON-RPC 2.0, mỗi request một trả lời
```ts /**
 * Một đầu JSON-RPC 2.0 dùng được cho cả hai phía của một kênh chuỗi (postMessage giữa iframe, WebSocket...).
 *
 * - `stub(tên)` tạo `remote[tên](...params, callback?)`. Có callback ở cuối thì gửi request có `id` và chờ trả lời;
 *   không có thì là notification, không chờ gì.
 * - `local[tên] = (...params, resolve, reject) => giáTrị` là hàm cho phía kia gọi. Trả về giá trị khác `undefined`
 *   thì giá trị đó là kết quả; không thì gọi `resolve`/`reject` sau.
 * - `read(chuỗi, ngữCảnh)` nhận một tin: là trả lời thì gọi callback theo `id`; là request thì gọi hàm local và gửi
 *   trả lời ở lượt sau (`defer`). Không có hàm: lỗi -32601; hàm ném lỗi: -32603.
 *
 * Khác bản gốc:
 * - Bản gốc gửi trả lời mỗi lần có kết quả, nên hàm vừa trả giá trị vừa gọi `resolve` sinh hai trả lời cho một id
 *   (phía gọi thấy cảnh báo "không tìm thấy callback"). Ở đây mỗi request chỉ trả lời một lần
 *   (`legacyMultipleReplies` giữ cách cũ).
 * - Bản gốc đặt đích gửi bằng `remote(target)` và đích đó dính cho mọi lần gọi sau. Ở đây có `to(target)` trả về
 *   bộ stub gắn sẵn đích, không đổi trạng thái chung.
 * - `params` thiếu hoặc là object (JSON-RPC cho phép) làm bản gốc ném lỗi ngoài `try`. Ở đây coi thiếu là mảng rỗng,
 *   object là một tham số.
 * - Thêm `call()` trả Promise.
 *
 * Ý tưởng từ JSONRPC của Facebook. Đây là bản viết lại.
 */

export type RpcCallback = (reply: { result?: unknown; error?: RpcError }) => void;
export type RpcHandler = (...args: unknown[]) => unknown;
export interface RpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface RpcOptions {
  defer?: (fn: () => void) => void;
  onWarn?: (msg: string) => void;
  legacyMultipleReplies?: boolean;
}

type Stub = (...args: unknown[]) => void;

export class JsonRpcPeer<T = unknown> {
  local: Record<string, RpcHandler> = {};
  remote: Record<string, Stub> = {};
  private nextId = 0;
  private callbacks = new Map<number, RpcCallback>();
  private methods: string[] = [];
  private send: (msg: string, target: T | undefined) => void;
  private o: RpcOptions;
  /** Số trả lời bị gửi thừa (chỉ xảy ra khi `legacyMultipleReplies`). */
  extraReplies = 0;

  constructor(send: (msg: string, target: T | undefined) => void, o: RpcOptions = {}) {
    this.send = send;
    this.o = o;
  }

  stub(method: string) {
    if (!this.methods.includes(method)) this.methods.push(method);
    this.remote[method] = (...args) => this.invoke(method, args, undefined);
  }

  to(target: T): Record<string, Stub> {
    const out: Record<string, Stub> = {};
    for (const m of this.methods) out[m] = (...args) => this.invoke(m, args, target);
    return out;
  }

  call(method: string, params: unknown[] = [], target?: T): Promise<unknown> {
    return new Promise((resolve, reject) => {
      this.invoke(method, [...params, (r: { result?: unknown; error?: RpcError }) => (r.error ? reject(r.error) : resolve(r.result))], target);
    });
  }

  pending() {
    return this.callbacks.size;
  }

  private invoke(method: string, args: unknown[], target: T | undefined) {
    const msg: { jsonrpc: '2.0'; method: string; params: unknown[]; id?: number } = { jsonrpc: '2.0', method, params: args };
    if (typeof args[args.length - 1] === 'function') {
      msg.id = ++this.nextId;
      this.callbacks.set(msg.id, args.pop() as RpcCallback);
    }
    this.send(JSON.stringify(msg), target);
  }

  read(raw: string, context?: T) {
    const msg = JSON.parse(raw) as { id?: number; method?: string; params?: unknown; result?: unknown; error?: RpcError };
    const id = msg.id;
    if (!msg.method) {
      const cb = id != null ? this.callbacks.get(id) : undefined;
      if (!cb) {
        this.o.onWarn?.(`Không tìm thấy callback cho id ${id}`);
        return;
      }
      this.callbacks.delete(id!);
      cb('error' in msg ? { error: msg.error } : { result: msg.result });
      return;
    }
    const defer = this.o.defer ?? ((f: () => void) => setTimeout(f, 0));
    let replied = false;
    const reply = (kind: 'result' | 'error', value: unknown) => {
      if (id == null) return;
      if (replied) {
        if (!this.o.legacyMultipleReplies) return;
        this.extraReplies++;
      }
      replied = true;
      defer(() => this.send(JSON.stringify({ jsonrpc: '2.0', id, [kind]: value }), context));
    };
    const handler = this.local[msg.method];
    if (!handler) {
      this.o.onWarn?.(`Chưa định nghĩa hàm "${msg.method}"`);
      reply('error', { code: -32601, message: 'Method not found', data: msg.method });
      return;
    }
    const params = msg.params == null ? [] : Array.isArray(msg.params) ? [...msg.params] : [msg.params];
    params.push((v: unknown) => reply('result', v), (e: unknown) => reply('error', e));
    try {
      const value = handler.apply(context ?? null, params);
      if (value !== undefined) reply('result', value);
    } catch (e) {
      reply('error', { code: -32603, message: 'Internal error', data: e instanceof Error ? e.message : String(e) });
    }
  }
}
```
:::

## Đi qua code

- Các trường được khai báo rõ: `local`, `remote`, `nextId`, `callbacks` (một `Map`), danh sách `methods` đã stub, `send`, tuỳ chọn `o`, và bộ đếm `extraReplies`.
- `remote` chỉ là object chứa stub, không còn là hàm. `to(target)` trả về một bộ stub mới gắn sẵn đích, không đổi trạng thái chung: `rpc.to(cửaSổ).navigate(url)`.
- `call(method, params, target)` bọc callback thành Promise: `await rpc.call('getTitle')`.
- `invoke` tạo tin, gắn `id` nếu tham số cuối là hàm, rồi gửi.
- `read` vai client giống bản gốc, nhưng gọi callback với object mới thay vì xoá trường trên tin nhận được.
- `read` vai server: `reply` nhớ đã trả lời chưa bằng cờ `replied`; lần thứ hai bị bỏ (hoặc được đếm và gửi khi `legacyMultipleReplies`). `defer` thay được để test không cần hẹn giờ thật. `params` thiếu thành mảng rỗng, object thành một tham số.
- `onWarn` nhận cảnh báo thay cho logger của Facebook.

## Tại sao không làm cách khác?

- **Promise ngay từ đầu** thay cho callback cuối: dễ dùng hơn ở phía gọi, nhưng mất cách phân biệt request với notification bằng chữ ký hàm. Bản viết lại giữ callback và thêm `call()` trả Promise.
- **`MessageChannel`** thay cho `postMessage` lên `window`: có cổng riêng cho hai bên, không phải lọc tin của người khác. Nhưng iframe khác origin cần một bước bắt tay để nhận cổng, và trình duyệt cũ mà code nền tảng phải chạy không đều có nó; tầng vận chuyển của Facebook lúc đó còn có đường đi qua một iframe trung gian.
- **Thư viện có sẵn** như Comlink (bọc cả object thành proxy) hay Penpal (bắt tay, kiểm origin, Promise): đầy đủ hơn, nhưng mang theo nhiều mã hơn một lớp vài chục dòng chỉ cần gọi hàm theo tên.
- **Trả lời đồng bộ** không qua `setTimeout`: nhanh hơn một lượt, nhưng callback có thể chạy lồng trong lời gọi khi kênh đồng bộ (như trong test), khó đoán thứ tự.

## Edge case và cạm bẫy

- **Kiểm origin không phải việc của lớp này.** `read` tin mọi chuỗi được đưa vào. Tầng gọi `read` phải lọc `event.origin` và `event.source` trước; nếu không, bất kỳ trang nào nhúng hay mở cửa sổ đều gọi được hàm local.
- **Callback không bao giờ được gọi** nếu bên kia không trả lời (hàm local quên `resolve`, tin bị mất). Bản gốc không có hết hạn; `pending()` cho biết số request đang chờ để tự thêm timeout.
- **`id` trùng giữa nhiều kênh**: bộ đếm theo instance, nên một instance nói với hai iframe dùng chung dãy `id`; trả lời phải quay về đúng instance đã hỏi.
- **Lỗi không phải `Error`**: `throw 'hỏng'` có `message` là `undefined` ở bản gốc. Bản viết lại dùng `String(e)` khi không phải `Error`.
- **Giá trị không serialize được** (`Map`, `Date`, hàm) đi qua `JSON.stringify` thành `{}`, chuỗi, hoặc mất hẳn.
- **Thứ tự**: hai request gửi liền nhau có thể nhận trả lời theo thứ tự khác nếu một hàm chờ lâu hơn; đừng dựa vào thứ tự trả lời.

## Dùng trong dự án

Trang và một iframe widget, kiểm origin trước khi đọc:

```ts
import { JsonRpcPeer } from './lib/jsonRpc';

const frame = document.querySelector<HTMLIFrameElement>('#widget')!;
const ORIGIN = 'https://widget.example.com';
const rpc = new JsonRpcPeer<MessageEventSource>((msg) => frame.contentWindow!.postMessage(msg, ORIGIN));

rpc.local.setHeight = (h) => {
  frame.style.height = `${Number(h)}px`;
  return true;
};
rpc.stub('getSelection');

window.addEventListener('message', (e) => {
  if (e.origin !== ORIGIN || e.source !== frame.contentWindow || typeof e.data !== 'string') return;
  rpc.read(e.data, e.source ?? undefined);
});

const selected = await rpc.call('getSelection');
```

Thêm hết hạn cho mọi lời gọi:

```ts
function callWithTimeout(peer: JsonRpcPeer, method: string, params: unknown[] = [], ms = 5000) {
  return Promise.race([peer.call(method, params), new Promise((_, reject) => setTimeout(() => reject(new Error(`${method} quá ${ms} ms`)), ms))]);
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { JsonRpcPeer } from './jsonRpc';

function pair(legacy = false) {
  const queue: (() => void)[] = [];
  const warns: string[] = [];
  const defer = (f: () => void) => queue.push(f);
  const a: JsonRpcPeer = new JsonRpcPeer((m) => b.read(m), { defer, onWarn: (w) => warns.push(w), legacyMultipleReplies: legacy });
  const b: JsonRpcPeer = new JsonRpcPeer((m) => a.read(m), { defer, onWarn: (w) => warns.push(w), legacyMultipleReplies: legacy });
  const drain = () => {
    while (queue.length) queue.shift()!();
  };
  return { a, b, drain, warns };
}

describe('JsonRpcPeer', () => {
  it('request trả lời qua callback ở lượt sau', () => {
    const { a, b, drain } = pair();
    b.local.add = (x, y) => (x as number) + (y as number);
    a.stub('add');
    const got: unknown[] = [];
    a.remote.add(2, 3, (r: unknown) => got.push(r));
    expect(got).toEqual([]);
    expect(a.pending()).toBe(1);
    drain();
    expect(got).toEqual([{ result: 5 }]);
    expect(a.pending()).toBe(0);
  });

  it('lỗi chuẩn -32601 và -32603', () => {
    const { a, b, drain } = pair();
    b.local.boom = () => {
      throw new Error('hỏng');
    };
    a.stub('boom');
    a.stub('nope');
    const got: { error?: { code: number } }[] = [];
    a.remote.boom((r: { error?: { code: number } }) => got.push(r));
    a.remote.nope((r: { error?: { code: number } }) => got.push(r));
    drain();
    expect(got.map((r) => r.error?.code)).toEqual([-32603, -32601]);
  });

  it('return kèm resolve: một trả lời ở bản sửa, hai ở bản gốc', () => {
    for (const legacy of [false, true]) {
      const { a, b, drain, warns } = pair(legacy);
      b.local.total = (resolve) => {
        (resolve as (v: unknown) => void)(1);
        return 1;
      };
      a.stub('total');
      a.remote.total(() => {});
      drain();
      expect(b.extraReplies).toBe(legacy ? 1 : 0);
      expect(warns.some((w) => w.includes('callback'))).toBe(legacy);
    }
  });

  it('notification không có id và không có trả lời', () => {
    const sent: string[] = [];
    const a = new JsonRpcPeer((m) => sent.push(m));
    a.stub('resize');
    a.remote.resize(640);
    expect(JSON.parse(sent[0])).toEqual({ jsonrpc: '2.0', method: 'resize', params: [640] });
    expect(a.pending()).toBe(0);
  });

  it('params thiếu hoặc là object', () => {
    const sent: string[] = [];
    const b = new JsonRpcPeer((m) => sent.push(m), { defer: (f) => f() });
    b.local.ping = () => 'pong';
    b.local.echo = (p) => p;
    b.read('{"jsonrpc":"2.0","method":"ping","id":1}');
    b.read('{"jsonrpc":"2.0","method":"echo","params":{"x":1},"id":2}');
    expect(sent.map((s) => JSON.parse(s).result)).toEqual(['pong', { x: 1 }]);
  });

  it('to(target) không đổi đích của remote', () => {
    const targets: unknown[] = [];
    const a = new JsonRpcPeer<string>((_, t) => targets.push(t));
    a.stub('navigate');
    a.to('khung-1').navigate('/a');
    a.remote.navigate('/b');
    expect(targets).toEqual(['khung-1', undefined]);
  });

  it('call trả Promise', async () => {
    const { a, b, drain } = pair();
    b.local.title = () => 'Trang con';
    const p = a.call('title');
    drain();
    expect(await p).toBe('Trang con');
  });
});
```
:::

## So với thư viện và chuẩn web

- **Đặc tả JSON-RPC 2.0** còn có batch (gửi một mảng request) và mã lỗi `-32700` (JSON hỏng), `-32600` (request sai), `-32602` (tham số sai); lớp của Facebook không dùng tới.
- **Comlink** biến một object trong worker hay iframe thành proxy, gọi bằng `await proxy.method()`, chuyển được `MessagePort` và object transferable.
- **Penpal** chuyên cho iframe: bắt tay, kiểm origin, Promise, hết hạn lời gọi.
- **`MessageChannel`** và `postMessage(msg, targetOrigin)` là tầng vận chuyển chuẩn; `structuredClone` bên trong cho phép gửi `Map`, `Date`, `Blob` mà không cần JSON.
- **Language Server Protocol** và **Model Context Protocol** là hai giao thức lớn dựng trên JSON-RPC 2.0 hai chiều, đúng mô hình "mỗi đầu vừa là client vừa là server" như ở đây.
- Trong series: [#221 cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake), [#218 một request, nhiều phản hồi](/blogs/facebook-multi-response-transport), [#233 popup tự đổi kích thước](/blogs/facebook-popup-window-auto-size).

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
- **#274 JSON-RPC hai chiều với iframe** (bài này)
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




