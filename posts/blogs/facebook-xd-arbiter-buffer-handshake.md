---
title: 'Học từ Facebook #221: Cầu postMessage có bản giả chạy sớm, bắt tay đăng ký và hàng đợi RPC chờ người xử lý'
description: 'Ứng dụng canvas trên facebook.com chạy trong iframe khác tên miền và nói chuyện với trang chính qua XdArbiter. Một đoạn script vài dòng (XdArbiterBuffer) đặt sẵn window.XdArbiter giả để cất lời gọi tới sớm; module thật tải sau thì phát lại. Bài này đọc cả hai, chỉ ra chỗ bản giả làm mất origin thật, cách chọn gửi thẳng hay gửi qua khung cha, rồi viết lại thành lớp test được.'
date: '2026-12-15T12:30'
series: facebook
seriesOrder: 221
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-xd-arbiter-buffer-handshake.png
tags: ['facebook', 'postmessage', 'iframe', 'cross-origin', 'javascript']
---

Ứng dụng canvas (game, ứng dụng của bên thứ ba chạy trong facebook.com) là một iframe trỏ tới tên miền của nhà phát triển. Nó cần gọi về trang chính: đổi cỡ iframe, mở hộp thoại chia sẻ, hỏi trạng thái đăng nhập. Hai cửa sổ khác origin chỉ nói chuyện được qua `postMessage`. Vấn đề là module xử lý tin nhắn ở trang chính tải khá muộn, còn iframe thì có thể gửi tin ngay khi nó tải xong.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), lời giải chia làm hai module. `XdArbiterBuffer` vài dòng, được `CanvasIFrameLoader` (thứ tải iframe ứng dụng) kéo vào sớm. `XdArbiter` là module thật, được `PlatformAppController` dùng.

> [!TIP]
> **Tóm tắt**
> - Bản giả đặt `window.XdArbiter = { _p: [], _m: [], register, handleMessage }`, chỉ biết đẩy tham số vào hai mảng. Module thật tải xong thì thay chỗ và phát lại cả hai mảng, đăng ký trước, tin sau.
> - Bắt tay qua `postMessage`: khung gửi `xdArbiterSyn`, nhận `xdArbiterAck`; gửi `xdArbiterRegister` kèm tên proxy và origin nó tự khai, nhận lại tên đã đăng ký.
> - Origin tự khai trùng origin thật của sự kiện thì sau này gửi thẳng cho khung đó; không thì gửi cho khung cha của nó, vẫn với `targetOrigin` là origin tự khai.
> - Tin `FB_RPC:...` vào một hàng đợi, chỉ chảy khi đã có hàm xử lý. Tin JSON `{ method, params }` được phát thành sự kiện `Connect.Unsafe.<method>`.
> - Bản giả chỉ cất ba tham số của `register` và hai của `handleMessage`, nên mất origin thật và khung gửi tin: một đăng ký tới sớm không bao giờ được gửi thẳng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/xd-arbiter" title="Demo xd arbiter" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/xd-arbiter" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/xdArbiter.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/xdArbiter.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có hai khung giả: `app.example` khai đúng origin của nó, `proxy.example` khai là `partner.example`. Lúc đầu chỉ có bản giả. Bấm "app đăng ký" và "Gửi tin RPC" vài lần, các ô "Đăng ký đã cất" và "Tin đã cất" tăng. Bấm "Tải module thật": log ghi lại các đăng ký được phát lại, và với bản giả như bản gốc, `app.example` bị ghi là "gửi qua khung cha" dù nó khai đúng. Bấm "Gửi tới app.example" để thấy tin đi tới khung cha. Bật "Bản giả giữ đủ thông tin" rồi làm lại: lần này nó được gửi thẳng. Tin RPC nằm trong "RPC đang chờ" cho tới khi bấm "Gắn hàm xử lý RPC".

## Facebook làm thế nào?

```js
// XdArbiterBuffer (rút gọn): chạy sớm, chỉ cất lời gọi
window.XdArbiter ||
  (window.XdArbiter = {
    _m: [], _p: [],
    register(win, proxyName, origin) {
      proxyName = proxyName || (/^apps\./.test(location.hostname) ? 'canvas' : 'tab');
      this._p.push([win, proxyName, origin]);
      return proxyName;
    },
    handleMessage(msg, origin) { this._m.push([msg, origin]); },
  });
```

```js
// XdArbiter (rút gọn)
const DEFAULT = /^apps\./.test(location.hostname) ? 'canvas' : 'tab';
const proxies = {}, direct = {}, rpc = new Queue();

const XdArbiter = {
  setRpcHandler(fn) { rpc.start(fn); },
  handleMessage(msg, origin, source) {
    if (typeof msg === 'string' && /^FB_RPC:/.test(msg)) {
      rpc.enqueue([msg.substring(7), { origin, source: source || proxies[DEFAULT] }]);
      return;
    }
    try {
      const m = typeof msg === 'string' ? JSON.parse(msg) : msg;
      if (typeof m.method !== 'string' || m.method === '') return;
      if (typeof m.params === 'string') m.params = JSON.parse(m.params);
      Arbiter.inform('Connect.Unsafe.' + m.method, m.params, 'persistent');
    } catch {}
  },
  register(win, proxyName, claimedOrigin, actualOrigin) {
    proxyName = proxyName || DEFAULT;
    Arbiter.inform('XdArbiter/register', { origin: claimedOrigin });
    proxies[proxyName] = win;
    proxies[claimedOrigin] = win;
    if (claimedOrigin === actualOrigin) direct[claimedOrigin] = true;
    return proxyName;
  },
  useDirectDispatch(origin) { return !!direct[origin]; },
  send(msg, target, origin) {
    const key = origin in proxies ? origin : DEFAULT;
    msg = typeof msg === 'string' ? msg : QueryString.encode(msg);
    const to = direct[origin] ? target : target.parent;
    try { SecurePostMessage.sendMessageToSpecificOrigin(to, msg, origin); }
    catch (e) { delete proxies[key]; }                  // trang đã chuyển đi
    return true;
  },
};

const stub = window.XdArbiter;
window.XdArbiter = XdArbiter;
if (stub) {
  while (stub._p.length) XdArbiter.register.apply(XdArbiter, stub._p.shift());
  while (stub._m.length) XdArbiter.handleMessage.apply(XdArbiter, stub._m.shift());
}

window.addEventListener('message', (e) => {
  if (e.data.xdArbiterSyn) SecurePostMessage.sendMessageAllowAnyOrigin_UNSAFE(e.source, { xdArbiterAck: true });
  else if (e.data.xdArbiterRegister) {
    const name = XdArbiter.register(e.source, e.data.xdProxyName, e.data.origin, e.origin);
    SecurePostMessage.sendMessageAllowAnyOrigin_UNSAFE(e.source, { xdArbiterRegisterAck: name });
  } else if (e.data.xdArbiterHandleMessage)
    XdArbiter.handleMessage(e.data.message, e.data.origin, e.source);
});
```

Phía dùng, trong `PlatformAppController`:

```js
// PlatformAppController (rút gọn)
// gửi về ứng dụng: không có cửa sổ nguồn thì tự tìm
const frame = ge(canvasIframeId);
const target = XdArbiter.useDirectDispatch(origin)
  ? frame.contentWindow
  : frame.contentWindow.frames.fb_xdm_frame_https;      // khung proxy nằm TRONG trang ứng dụng
XdArbiter.send('FB_RPC:' + payload, target, origin);

Arbiter.subscribe('XdArbiter/register', (_, { origin }) => {
  // hỏi máy chủ: origin này có thuộc ứng dụng không?
  new AsyncRequest().setURI('/platform/app_owned_url_check/').setData({ appid, url: origin }) /* ... */ .send();
});
XdArbiter.setRpcHandler((args) => rpcHub.read(...args));  // từ đây hàng đợi mới chảy
```

## Bên trong: hai kiểu khung, một quy tắc gửi

**Vì sao cần bản giả.** `window.addEventListener('message')` chỉ có trong module thật. Bản giả không nghe sự kiện nào; nó chỉ là một object có hai hàm trên `window`. Tôi đoán lời gọi tới sớm đến từ những khung **cùng origin** với trang chính (khung proxy của Facebook nằm trong trang ứng dụng), gọi thẳng `parent.parent.XdArbiter.register(...)` mà không qua `postMessage`. Với các lời gọi đó, chỉ cần có một object ở đúng chỗ là đủ, và bản giả rất nhỏ nên có thể tải cùng `CanvasIFrameLoader` từ đầu.

**Gửi thẳng hay gửi qua khung cha.** Có hai kiểu khung đăng ký. Kiểu một là chính trang ứng dụng, dùng SDK gửi `xdArbiterRegister` qua `postMessage`: origin nó tự khai trùng `event.origin`, nên trang chính có thể trả lời thẳng vào cửa sổ đó. Kiểu hai là khung proxy của Facebook (`fb_xdm_frame_https`) nằm bên trong trang ứng dụng: origin của khung là tên miền Facebook, nhưng nó khai origin của trang ứng dụng chứa nó. Khi đó trang chính gửi cho `target.parent`, tức là trang ứng dụng, với `targetOrigin` là origin đã khai. Đoạn `PlatformAppController` ở trên cho thấy đúng hai đường đó.

**Khai sai thì sao?** `sendMessageToSpecificOrigin` dùng origin đã khai làm `targetOrigin`. Nếu cửa sổ nhận không ở origin đó, trình duyệt không giao tin. Vậy một khung khai sai chỉ làm chính nó không nhận được gì. Thêm vào đó, mỗi lần đăng ký phát sự kiện `XdArbiter/register`, và `PlatformAppController` hỏi máy chủ xem origin có thuộc ứng dụng không trước khi tin nó cho một số việc.

**Bắt tay trả lời với `*`.** `xdArbiterAck` và `xdArbiterRegisterAck` được gửi bằng `sendMessageAllowAnyOrigin_UNSAFE`, vì lúc đó trang chính chưa biết origin của khung. Nội dung hai tin này chỉ là "đã nhận" và tên proxy, không có gì bí mật; tên hàm có chữ `_UNSAFE` để người đọc code thấy ngay đây là ngoại lệ có chủ ý.

**Hàng đợi RPC.** `Queue` cất mọi phần tử cho tới khi `start(fn)` được gọi, rồi đẩy hết cho `fn` và từ đó gọi `fn` ngay với phần tử mới. `PlatformAppController` chỉ gọi `setRpcHandler` lúc `init`; mọi tin RPC tới trước đó (kể cả tin được phát lại từ bản giả) đều nằm chờ, không mất.

**Sự kiện "persistent".** Tin JSON được phát qua `Arbiter.inform(..., 'persistent')`: ai đăng ký nghe sau vẫn nhận được sự kiện đã phát (xem bài về Arbiter, [#193](/blogs/facebook-callback-dependency-arbiter)). Đây là lớp đệm thứ ba, cho trường hợp module xử lý `Connect.Unsafe.share` tải sau khi tin đã tới.

## Viết lại

::: spoiler `src/lib/xdArbiter.ts`: bản giả, hàng đợi chờ, và cầu postMessage

```ts /**
 * Viết lại ý tưởng của `XdArbiter` và `XdArbiterBuffer` (cầu postMessage giữa facebook.com và các khung
 * khác tên miền của nền tảng ứng dụng):
 * - một đoạn script RẤT NHỎ chạy sớm đặt sẵn `window.XdArbiter` giả, chỉ biết cất lời gọi `register` và
 *   `handleMessage` vào hai mảng `_p`, `_m`; khi module thật tải xong, nó thay chỗ và phát lại cả hai mảng;
 * - bắt tay bằng postMessage: khung con gửi `xdArbiterSyn`, nhận `xdArbiterAck`; gửi `xdArbiterRegister`
 *   kèm tên proxy và origin nó tự khai, nhận lại tên đã đăng ký;
 * - tin dạng chuỗi `FB_RPC:...` đi vào một hàng đợi, chờ tới khi có hàm xử lý RPC thì mới chảy; tin JSON
 *   `{ method, params }` được phát thành sự kiện `Connect.Unsafe.<method>`;
 * - gửi: nếu origin khung tự khai TRÙNG origin thật của tin thì gửi thẳng cho khung đó, không thì gửi cho
 *   khung cha của nó; gửi lỗi (khung đã chuyển trang) thì quên proxy.
 * Bản giả của bản gốc chỉ cất ba tham số của `register` (mất origin thật) và hai tham số của
 * `handleMessage` (mất khung gửi); `createStub(_, true)` giữ đủ.
 * Khác bản gốc: không có biến toàn cục, cửa sổ là đối tượng có `postMessage` để test được; hàng đợi
 * `scheduleDispatch` của bản gốc không có chỗ nào thêm vào nên bỏ.
 */

export interface WindowLike {
  postMessage(data: unknown, targetOrigin: string): void;
  parent?: WindowLike;
}

/** Bản giả chạy sớm: chỉ cất lời gọi. */
export interface ArbiterStub {
  readonly _p: [WindowLike, string, string, string | undefined][];
  readonly _m: [unknown, string, WindowLike | undefined][];
  register(source: WindowLike, proxyName: string | undefined, claimedOrigin: string, actualOrigin?: string): string;
  handleMessage(data: unknown, origin: string, source?: WindowLike): void;
}

/**
 * `keepAll = false` làm như bản gốc: cất (khung, tên, origin tự khai) và (tin, origin), bỏ origin thật và
 * khung gửi tin. Khi phát lại, đăng ký đó không bao giờ được "gửi thẳng", và tin RPC đi về proxy mặc định.
 */
export function createStub(defaultProxy = 'tab', keepAll = false): ArbiterStub {
  const _p: ArbiterStub['_p'] = [];
  const _m: ArbiterStub['_m'] = [];
  return {
    _p,
    _m,
    register(source, proxyName, claimedOrigin, actualOrigin) {
      const name = proxyName || defaultProxy;
      _p.push([source, name, claimedOrigin, keepAll ? actualOrigin : undefined]);
      return name;
    },
    handleMessage(data, origin, source) {
      _m.push([data, origin, keepAll ? source : undefined]);
    },
  };
}

/** Hàng đợi chờ người tiêu thụ: tin tới trước `start` được giữ lại, `start` thì chảy hết. */
export class WaitingQueue<T> {
  private items: T[] = [];
  private handler: ((item: T) => void) | null = null;
  enqueue(item: T): void {
    if (this.handler) this.handler(item);
    else this.items.push(item);
  }
  start(handler: (item: T) => void): void {
    this.handler = handler;
    const pending = this.items;
    this.items = [];
    pending.forEach(handler);
  }
  get size(): number {
    return this.items.length;
  }
}

export interface RpcItem {
  payload: string;
  origin: string;
  source: WindowLike | undefined;
}

export class XdArbiter {
  readonly defaultProxy: string;
  private readonly proxies = new Map<string, WindowLike>();
  private readonly direct = new Set<string>();
  readonly rpc = new WaitingQueue<RpcItem>();
  private readonly listeners = new Map<string, Set<(params: unknown) => void>>();
  readonly log: string[] = [];

  constructor(defaultProxy = 'tab') {
    this.defaultProxy = defaultProxy;
  }

  on(event: string, fn: (params: unknown) => void): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  setRpcHandler(fn: (item: RpcItem) => void): void {
    this.rpc.start(fn);
  }

  register(source: WindowLike, proxyName: string | undefined, claimedOrigin: string, actualOrigin?: string): string {
    const name = proxyName || this.defaultProxy;
    this.proxies.set(name, source);
    this.proxies.set(claimedOrigin, source);
    if (claimedOrigin === actualOrigin) this.direct.add(claimedOrigin);
    this.log.push(`register ${name} (${claimedOrigin}${claimedOrigin === actualOrigin ? ', gửi thẳng' : ', gửi qua khung cha'})`);
    return name;
  }

  hasProxy(name?: string): boolean {
    return this.proxies.has(name || this.defaultProxy);
  }

  handleMessage(data: unknown, origin: string, source?: WindowLike): void {
    if (typeof data === 'string' && data.startsWith('FB_RPC:')) {
      this.rpc.enqueue({ payload: data.slice(7), origin, source: source ?? this.proxies.get(this.defaultProxy) });
      return;
    }
    try {
      const msg = (typeof data === 'string' ? JSON.parse(data) : data) as { method?: unknown; params?: unknown };
      if (typeof msg.method !== 'string' || msg.method === '') return;
      const params = typeof msg.params === 'string' ? JSON.parse(msg.params) : msg.params;
      this.listeners.get(`Connect.Unsafe.${msg.method}`)?.forEach((fn) => fn(params));
    } catch {
      // như bản gốc: tin hỏng bị bỏ qua
    }
  }

  send(message: string | Record<string, string>, target: WindowLike, origin: string): boolean {
    const key = this.proxies.has(origin) ? origin : this.defaultProxy;
    const text = typeof message === 'string' ? message : new URLSearchParams(message).toString();
    const to = this.direct.has(origin) ? target : target.parent;
    try {
      if (!to) throw new Error('không có khung cha');
      to.postMessage(text, origin);
      return true;
    } catch (err) {
      this.log.push(`proxy ${key} không còn: ${(err as Error).message}`);
      this.proxies.delete(key);
      return false;
    }
  }

  /** Thay bản giả: phát lại các lời gọi đã cất, theo thứ tự đăng ký trước, tin sau. */
  adopt(stub: ArbiterStub): number {
    let n = 0;
    while (stub._p.length) {
      const [s, name, claimed, actual] = stub._p.shift()!;
      this.register(s, name, claimed, actual);
      n++;
    }
    while (stub._m.length) {
      const [data, origin, source] = stub._m.shift()!;
      this.handleMessage(data, origin, source);
      n++;
    }
    return n;
  }

  /** Xử lý một sự kiện `message` của cửa sổ: bắt tay, đăng ký, hoặc chuyển tin. */
  onWindowMessage(e: { data: any; origin: string; source: WindowLike }): void {
    const d = e.data ?? {};
    if (d.xdArbiterSyn) {
      e.source.postMessage({ xdArbiterAck: true }, '*');
    } else if (d.xdArbiterRegister) {
      const name = this.register(e.source, d.xdProxyName, d.origin, e.origin);
      e.source.postMessage({ xdArbiterRegisterAck: name }, '*');
    } else if (d.xdArbiterHandleMessage) {
      this.handleMessage(d.message, d.origin, e.source);
    }
  }
}
```

:::

## Đi qua code

- **`createStub(defaultProxy, keepAll)`**: `keepAll = false` làm đúng như bản gốc (bỏ origin thật và khung gửi); `true` giữ đủ, để demo so sánh.
- **`WaitingQueue`** là `Queue` của bản gốc: `enqueue` trước `start` thì giữ, `start` thì chảy hết.
- **`XdArbiter`** không đụng `window`: proxy, tập "gửi thẳng" và người nghe là trường của lớp, cửa sổ là bất cứ object nào có `postMessage`. `log` ghi lại từng đăng ký và từng lần quên proxy.
- **`send`** trả `false` khi gửi lỗi (bản gốc luôn trả `true`), và bỏ `QueryString.encode` thay bằng `URLSearchParams`.
- **`adopt(stub)`** là đoạn phát lại ở cuối module gốc.
- **`onWindowMessage`** là trình nghe sự kiện `message`. Hàng đợi `scheduleDispatch` của bản gốc (mảng `j`, nhịp 42 ms) bị bỏ: tôi không thấy chỗ nào thêm phần tử vào mảng đó, nên nó luôn rỗng.

## Tại sao không làm cách khác?

**Tại sao không tải module thật sớm hơn?** Module thật kéo theo `Arbiter`, `Log`, `QueryString`, `Queue`, `SecurePostMessage`. Đưa tất cả vào phần tải đầu chỉ để không lỡ vài tin nhắn là đắt. Bản giả vài dòng làm được việc đó với giá gần như bằng không. Đây là cùng ý với `window.dataLayer = window.dataLayer || []` của Google Tag Manager, hay `fbq.queue` của Meta Pixel.

**Tại sao không dùng `MessageChannel`?** Kênh riêng giữa hai cửa sổ an toàn hơn (không ai khác nghe được), nhưng cần một bước trao cổng, mà bước đó vẫn là một `postMessage` có `targetOrigin`. Với nhiều khung, nhiều tên proxy và code cũ, một bảng proxy theo tên dễ thay hơn.

**Tại sao proxy được lưu hai lần, theo tên và theo origin?** Người gửi có lúc biết tên (`canvas`, `tab`), có lúc chỉ biết origin. `send` tra theo origin, không có thì rơi về proxy mặc định.

## Edge case và cạm bẫy

- **Đăng ký tới sớm mất quyền gửi thẳng.** Bản giả không cất origin thật, nên khi phát lại `register(win, name, claimed)` thì `actualOrigin` là `undefined` và `claimed === undefined` luôn sai. Nếu khung đăng ký sớm là chính trang ứng dụng, mọi tin gửi về sau sẽ đi tới `win.parent` (chính facebook.com) thay vì trang ứng dụng, và `targetOrigin` không khớp nên bị trình duyệt bỏ. Tôi đoán trong thực tế khung đăng ký sớm luôn là khung proxy, nên không ai thấy lỗi này. Bản viết lại cho phép giữ đủ.
- **Tin RPC tới sớm mất khung gửi.** Tương tự, bản giả bỏ tham số thứ ba của `handleMessage`; khi phát lại, `source` rơi về `proxies[DEFAULT]`.
- **Tin JSON hỏng bị nuốt.** `catch {}` rỗng: một khung gửi sai định dạng sẽ không bao giờ biết. Bản viết lại cũng nuốt, để giữ hành vi; nếu tự viết, ghi log ở môi trường phát triển.
- **Gửi lỗi thì quên proxy, nhưng chỉ một khoá.** `delete proxies[key]` xoá theo origin (hoặc tên mặc định); khoá theo tên còn lại vẫn trỏ tới cửa sổ cũ. `hasProxy(name)` có thể vẫn trả `true`.
- **Thứ tự phát lại.** Mọi đăng ký được phát trước mọi tin, bất kể thứ tự ban đầu. Một tin RPC gửi trước khi khung đăng ký vẫn tìm được proxy khi phát lại, nhờ đúng thứ tự này.
- **`event.data` không phải object.** Trình nghe gốc đọc `a.data.xdArbiterSyn` thẳng; tin nhắn là `null` (một số thư viện gửi vậy) sẽ ném lỗi trong trình nghe. Bản viết lại dùng `e.data ?? {}`.

## Dùng trong dự án

```html
<!-- trong <head>: vài dòng, chạy trước mọi thứ, cùng hình dạng với createStub -->
<script>
  window.Bridge ||
    (window.Bridge = {
      _p: [], _m: [],
      register: function (w, name, claimed, actual) { this._p.push([w, name || 'tab', claimed, actual]); return name || 'tab'; },
      handleMessage: function (data, origin, source) { this._m.push([data, origin, source]); },
    });
</script>
```

```ts
import { XdArbiter, type ArbiterStub } from './xdArbiter';

const bridge = new XdArbiter('tab');
bridge.adopt((window as any).Bridge as ArbiterStub);   // phát lại những gì đã cất
(window as any).Bridge = bridge;
window.addEventListener('message', (e) => bridge.onWindowMessage(e as any));
bridge.on('Connect.Unsafe.resize', (p) => resizeIframe(p));

// khi phần còn lại của ứng dụng đã sẵn sàng
bridge.setRpcHandler(({ payload, origin }) => handleRpc(JSON.parse(payload), origin));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { WaitingQueue, XdArbiter, createStub, type WindowLike } from './xdArbiter';

function win(log: string[], name: string, parent?: WindowLike): WindowLike {
  return { parent, postMessage: (d, o) => log.push(`${name}<-${String(d)}@${o}`) };
}

describe('XdArbiter', () => {
  it('khai đúng origin thì gửi thẳng, khai khác thì gửi cho khung cha', () => {
    const log: string[] = [];
    const a = new XdArbiter();
    const app = win(log, 'app');
    const proxy = win(log, 'proxy', win(log, 'partner-page'));
    a.register(app, 'app', 'https://app.example', 'https://app.example');
    a.register(proxy, undefined, 'https://partner.example', 'https://fb.example');
    a.send('hi', app, 'https://app.example');
    a.send('yo', proxy, 'https://partner.example');
    expect(log).toEqual(['app<-hi@https://app.example', 'partner-page<-yo@https://partner.example']);
  });

  it('bản giả như bản gốc làm mất quyền gửi thẳng khi phát lại', () => {
    const log: string[] = [];
    const app = win(log, 'app', win(log, 'top'));
    const stub = createStub();
    stub.register(app, 'app', 'https://app.example', 'https://app.example');
    const a = new XdArbiter();
    expect(a.adopt(stub)).toBe(1);
    a.send('hi', app, 'https://app.example');
    expect(log).toEqual(['top<-hi@https://app.example']);
  });

  it('tin RPC chờ tới khi có hàm xử lý, tin JSON thành sự kiện', () => {
    const a = new XdArbiter();
    const got: string[] = [];
    a.handleMessage('FB_RPC:one', 'https://app.example');
    a.handleMessage('FB_RPC:two', 'https://app.example');
    expect(a.rpc.size).toBe(2);
    a.setRpcHandler((item) => got.push(item.payload));
    a.handleMessage('FB_RPC:three', 'https://app.example');
    expect(got).toEqual(['one', 'two', 'three']);
    let shared: unknown = null;
    a.on('Connect.Unsafe.share', (p) => (shared = p));
    a.handleMessage(JSON.stringify({ method: 'share', params: '{"url":"/p/1"}' }), 'https://app.example');
    expect(shared).toEqual({ url: '/p/1' });
  });

  it('gửi lỗi thì quên proxy theo origin', () => {
    const a = new XdArbiter();
    const gone: WindowLike = { postMessage() { throw new Error('navigated'); } };
    a.register(gone, 'app', 'https://app.example', 'https://app.example');
    expect(a.send('x', gone, 'https://app.example')).toBe(false);
    expect(a.hasProxy('https://app.example')).toBe(false);
    expect(a.hasProxy('app')).toBe(true);
  });
});

describe('WaitingQueue', () => {
  it('giữ phần tử tới khi start', () => {
    const q = new WaitingQueue<number>();
    const got: number[] = [];
    q.enqueue(1);
    q.start((n) => got.push(n));
    q.enqueue(2);
    expect(got).toEqual([1, 2]);
    expect(q.size).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`window.postMessage` và `targetOrigin`.** Nền tảng của mọi thứ ở đây. Luôn đặt `targetOrigin` cụ thể khi nội dung có gì riêng tư, và luôn kiểm tra `event.origin` ở phía nhận.
- **`MessageChannel` / `MessagePort`.** Kênh riêng hai chiều giữa hai cửa sổ sau một lần trao cổng.
- **Comlink, Penpal, post-robot.** Thư viện RPC trên `postMessage` cho iframe và worker; Penpal có bước bắt tay (SYN, ACK) rất giống `xdArbiterSyn`.
- **Bản giả cất lời gọi: `dataLayer`, `fbq`, `gtag`.** Cùng mẫu "đặt một hàng đợi trên `window` trước, thư viện thật tải sau thì phát lại".
- Trong series: [#193 Arbiter và ba kiểu giữ sự kiện](/blogs/facebook-callback-dependency-arbiter), [#203 iframe trống để ảnh không giữ sự kiện load](/blogs/facebook-async-signal-nonblocking-iframe), [#218 một request nhiều phản hồi](/blogs/facebook-multi-response-transport).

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
- **#221 Cầu postMessage có bản giả chạy sớm** (bài này)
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




