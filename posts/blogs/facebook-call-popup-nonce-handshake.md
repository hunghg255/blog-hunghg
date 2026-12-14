---
title: 'Học từ Facebook #245: Cửa sổ cuộc gọi bắt tay với tab chính bằng hai nonce xoay vòng'
description: 'Khi bạn nhận cuộc gọi video trên Facebook, một cửa sổ nhỏ bật ra, nhưng tín hiệu WebRTC lại tới tab chính qua MQTT. Hai cửa sổ nói chuyện bằng postMessage, mỗi bên giữ một nonce riêng, đổi nonce sau mỗi lần bắt tay, và tab chính giữ một hàng chờ tín hiệu để phát lại khi cửa sổ con sẵn sàng. Bài này đọc FBRTCMessageListener và FBRTCLocalMessageQueue: thứ tự bắt tay, phép kiểm origin và nonce, hàng chờ theo khoá để không trùng, và offer cất trong localStorage có hạn 30 giây.'
date: '2026-12-17T14:30'
series: facebook
seriesOrder: 245
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-call-popup-nonce-handshake.png
tags: ['facebook', 'webrtc', 'postmessage', 'security', 'messenger']
---

Cuộc gọi video trên facebook.com chạy trong một cửa sổ riêng. Lý do dễ hiểu: bạn có thể chuyển trang, đóng tab bảng tin, mà cuộc gọi vẫn tiếp tục. Nhưng tín hiệu để dựng cuộc gọi (offer, answer, ICE candidate) tới qua kết nối MQTT của tab chính, có khi trước cả lúc cửa sổ gọi được mở. Vậy cần một đường ống giữa hai cửa sổ, với hai yêu cầu: không để mất tín hiệu tới sớm, và không để trang khác chen vào đường ống đó.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `FBRTCMessageListener` lo cả hai vai: chạy ở tab chính thì nhận tín hiệu MQTT và chuyển sang cửa sổ con, chạy ở cửa sổ con thì bắt tay với tab đã mở nó. `FBRTCLocalMessageQueue` giữ hàng chờ tín hiệu theo từng người gọi.

> [!TIP]
> **Tóm tắt**
> - Mỗi bên giữ nonce của mình (`p`, sinh bằng `guid()`) và nonce của bên kia (`o`). Tin gửi đi mang nonce của bên nhận; tin tới chỉ được nhận khi đúng origin (cùng origin, hoặc cả hai đều thuộc họ tên miền Facebook) và mang đúng nonce của mình.
> - Cửa sổ con gửi `CHILD_WINDOW_READY` kèm nonce của tab chính và một nonce mới của chính nó. Nonce của tab chính tới cửa sổ con bằng cách nào thì không có trong bundle; tôi đoán qua URL lúc mở, demo và bản viết lại làm như vậy.
> - Tab chính nhận READY: ghi nhận nonce của con, giữ tham chiếu cửa sổ con 45 giây, gửi `START_CALL` (kèm offer nếu có), sinh nonce mới cho mình rồi phát lại hàng chờ.
> - Hàng chờ là `Map` theo người gọi, khoá `data_<id>` hoặc `offer`: tín hiệu trùng id ghi đè nhau, và chỉ giữ một offer mới nhất.
> - Offer còn được cất trong localStorage dưới dạng `{__t, __d}` với hạn 30 giây, đọc thấy cũ thì xoá.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/popup-handshake" title="Demo bắt tay cửa sổ cuộc gọi bằng nonce" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/popup-handshake" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/popupHandshake.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/popupHandshake.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo giả lập hai cửa sổ trong cùng một trang. Bấm "Tín hiệu offer tới" rồi "Tín hiệu ICE tới" vài lần: tín hiệu vào hàng chờ (ô "Hàng chờ" tăng). Bấm "Mở cửa sổ gọi": nhật ký in nonce trên URL, tin READY, rồi lệnh bắt đầu gọi có offer và các tín hiệu được phát lại. Bấm "Phát lại READY cũ": tab chính bỏ qua vì đã đổi nonce. "Trang lạ gửi tin" gửi từ origin khác, kể cả mang đúng nonce cũng bị bỏ qua; "Gửi sai nonce" thử điều ngược lại. "Đợi 45 giây" làm tab chính quên cửa sổ gọi, tín hiệu mới lại chỉ vào hàng chờ. "Làm lại" đưa về đầu.

## Facebook làm thế nào?

Phía cửa sổ con gửi READY ngay khi chạy:

```js
// FBRTCMessageListener, cửa sổ con (rút gọn)
connectToParentWindow(peerID) {
  const msg = { type: CHILD_WINDOW_READY, nonce: parentNonce /* o, đặt sẵn qua setParentWindowNonce */,
                childNonce: this.generateNewNonce() /* p = guid() */, peerID };
  const channel = new MessageChannel();
  channel.port1.onmessage = (e) => this.handleWindowMessageToChild(e, true);
  let target = location.origin;
  // nếu document.referrer khác origin nhưng là tên miền Facebook thì gửi tới referrer
  window.opener.postMessage(msg, target, [channel.port2]);
}
```

Phép kiểm cho tin tới qua `window` và qua cổng `MessageChannel`:

```js
// FBRTCMessageListener (rút gọn)
verifyWindowMessage: (e) => Boolean(
  (e.origin === location.origin || (isFacebookishURI(e.origin) && isFacebookishURI(location.origin))) &&
  e.data && p !== null && e.data.nonce === p),
verifyPortMessage: (e) => Boolean(p !== null && e?.data?.nonce === p),
```

Tab chính nhận READY:

```js
// FBRTCMessageListener, tab chính (rút gọn)
handleWindowMessageToParent(e) {
  if (!this.verifyWindowMessage(e)) return;
  if (e.data.type === CHILD_WINDOW_READY) {
    const { childNonce, peerID } = e.data;
    o = childNonce;                      // từ giờ gửi cho con thì mang nonce của con
    this.setChildWindow(e.source);       // giữ 45 giây
    this.startCallInChildWindow(peerID); // START_CALL, offer chỉ có khi bật thử nghiệm
    this.generateNewNonce();             // READY cũ hết hiệu lực
    this.replayQueuedMessagesToChild(peerID, child);
  }
}
setChildWindow(w) {
  child = w;
  clearTimeout(timer);
  timer = setTimeout(() => { child = null; }, 45 * 1000);
}
```

Tín hiệu MQTT tới tab chính:

```js
// FBRTCMessageListener (rút gọn)
onMessage(msg) {
  if (msg.from && typeof msg.from !== 'string') {
    FBLogger('FBRTCMessageListener', 'unexpected_peer_id_type').debug('...');
    msg.from = msg.from.toString();
  }
  handler ? handler(msg) : pending.push(msg);
  if (!isChildWindow) {
    child && postToChild(child, { type: CHILD_WINDOW_MESSAGE, nonce: o, message: msg });
    if (RTWebExperiments.enableCallCollisionFix()) LocalMessageQueue.enqueueMessage(msg.from, msg.id, msg);
  }
}
setMessageHandler(fn) {
  handler && invariant(false, '...');   // chỉ một trình xử lý
  handler = fn;
  while (pending.length) handler(pending.shift());
}
```

Hàng chờ và chỗ cất offer:

```js
// FBRTCLocalMessageQueue (rút gọn)
const queues = new Map();   // peer → Map(khoá → tín hiệu)
function enqueueMessage(peer, id, msg) {
  const q = queues.get(peer) ?? new Map();
  q.set(msg.msg_type === OFFER ? 'offer' : 'data_' + id, msg);
  queues.set(peer, q);
}
function drainQueue(peer, fn) {
  for (const [, msg] of queues.get(peer) ?? new Map()) fn(msg);
  queues.set(peer, new Map());
}
// offer trong localStorage, tiền tố "RTC_<peer>_offer_msg_"
const store = (s, k, v) => s.set(k, { __t: Date.now(), __d: v });
const read = (s, k) => { const v = s.get(k); if (v && Date.now() - v.__t < 30_000) return v.__d; v && s.remove(k); return null; };
```

## Bên trong: hai nonce, hai chiều

**Nonce của ai thì người đó kiểm.** Mỗi bên chỉ cần nhớ hai giá trị: nonce mình đang chờ nhận (`p`) và nonce bên kia đang chờ nhận (`o`). Gửi thì gắn `o`, nhận thì so với `p`. Không có "nonce chung" để lộ một lần là hỏng cả hai chiều.

**Nonce ban đầu chỉ dùng một lần.** Bundle không cho thấy nonce đầu tiên được trao cho cửa sổ con thế nào; nếu qua URL như tôi đoán, URL có thể nằm lại trong lịch sử trình duyệt hay log. Dù trao bằng cách nào, ngay sau khi nhận READY, tab chính sinh nonce mới, nên ai phát lại đúng tin READY đó (hoặc mở lại đúng URL đó) cũng không bắt tay được nữa.

**Origin và nonce, cần cả hai.** Kiểm origin chặn trang khác gửi tin vào; kiểm nonce chặn một trang cùng họ tên miền (hoặc một cửa sổ con cũ còn sót) chen vào cuộc gọi hiện tại. Facebook cho phép origin khác nếu cả hai đều thuộc họ tên miền của mình, có vẻ để cửa sổ gọi chạy được trên tên miền phụ khác với tab chính.

**Tín hiệu tới trước cửa sổ.** Bạn bấm "Trả lời", tab chính mở cửa sổ; trong lúc cửa sổ tải, offer và ICE candidate vẫn tới qua MQTT. Hàng chờ giữ chúng theo người gọi. Khoá theo id làm tín hiệu gửi lại (MQTT có thể giao lại) không bị nhân đôi, còn khoá `offer` chỉ giữ offer mới nhất, vì một offer cũ không còn dùng được.

**Hai đường giao offer.** Theo cách cũ, tab chính cất offer vào localStorage, cửa sổ con đọc ra khi nhận `START_CALL` không kèm offer. Thử nghiệm `passOfferWithWindowMessages` gửi offer thẳng trong `START_CALL`. Hạn 30 giây theo tôi đoán là để một offer của cuộc gọi đã kết thúc không bị cửa sổ mở sau dùng nhầm.

**Giữ cửa sổ con 45 giây.** Tab chính không biết khi nào cửa sổ con đóng (không có sự kiện tin cậy cho việc đó giữa hai cửa sổ). Tham chiếu tự hết sau 45 giây; tôi không thấy trong đoạn code này chỗ nào gia hạn nó ngoài lần READY tiếp theo, nên cách hiểu hợp lý nhất là sau giai đoạn dựng cuộc gọi, cửa sổ con tự nhận tín hiệu MQTT của nó (cửa sổ con cũng đăng ký các topic `/webrtc`, `/rtc_multi`, `/onevc`).

## Viết lại

::: spoiler `src/lib/popupHandshake.ts`: hàng chờ theo người gọi, chỗ cất có hạn, bắt tay hai nonce
```ts /**
 * Tab chính nhận tín hiệu cuộc gọi qua kênh realtime rồi mở một cửa sổ cuộc gọi riêng. Hai cửa sổ
 * bắt tay bằng `postMessage` với nonce xoay vòng, và tín hiệu tới trước khi cửa sổ con sẵn sàng được
 * xếp hàng theo từng người gọi để phát lại.
 *
 * - Mỗi bên giữ hai nonce: `own` là nonce mình phát ra và đòi mọi tin tới phải mang; `peer` là nonce
 *   của bên kia, gắn vào mọi tin mình gửi đi.
 * - Cửa sổ con mở bằng một nonce do tab chính đặt vào URL. Nó gửi `READY` mang nonce đó cùng nonce
 *   mới của chính nó (và một cổng `MessageChannel`). Tab chính kiểm nguồn và nonce, nhớ nonce của con,
 *   rồi đổi nonce của chính mình ngay, nên tin `READY` đó không dùng lại được.
 * - Tham chiếu tới cửa sổ con hết hạn sau 45 giây; sau đó tín hiệu chỉ còn được xếp hàng.
 * - `PeerQueue`: hàng chờ theo từng người gọi, khoá theo id tin nên tin lặp lại chỉ giữ một bản; tin
 *   `offer` luôn nằm ở khoá riêng, offer sau thay offer trước.
 * - `TtlStore`: giá trị kèm mốc ghi, quá 30 giây thì coi như không có và xoá khi đọc.
 * - Trình xử lý tín hiệu đặt muộn thì nhận lại các tin đã tới trước đó.
 *
 * Ý tưởng từ FBRTCMessageListener và FBRTCLocalMessageQueue của Facebook. Đây là bản viết lại, không
 * có phần WebRTC.
 */

export type MsgType = 'READY' | 'MESSAGE' | 'START_CALL';

export interface Signal {
  id: string | number;
  from: string | number;
  msg_type?: string;
  [k: string]: unknown;
}

export interface WindowMessage {
  type: MsgType;
  nonce: string | null;
  childNonce?: string;
  peerID?: string;
  message?: Signal;
  offer?: Signal | null;
}

export interface WindowLike {
  postMessage(data: WindowMessage, targetOrigin: string): void;
}

export interface IncomingEvent {
  origin: string;
  data: WindowMessage | null | undefined;
  source?: WindowLike | null;
}

export class PeerQueue {
  private byPeer = new Map<string, Map<string, Signal>>();

  enqueue(peer: string, msg: Signal) {
    const q = this.byPeer.get(peer) ?? new Map<string, Signal>();
    q.set(msg.msg_type === 'offer' ? 'offer' : 'data_' + String(msg.id), msg);
    this.byPeer.set(peer, q);
  }

  /** Lấy offer ra khỏi hàng (để gửi kèm lệnh bắt đầu cuộc gọi). */
  pluckOffer(peer: string): Signal | null {
    const q = this.byPeer.get(peer);
    const offer = q?.get('offer') ?? null;
    q?.delete('offer');
    return offer;
  }

  drain(peer: string, fn: (msg: Signal) => void) {
    const q = this.byPeer.get(peer);
    this.byPeer.set(peer, new Map());
    if (q) for (const msg of q.values()) fn(msg);
  }

  size(peer: string) {
    return this.byPeer.get(peer)?.size ?? 0;
  }
}

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export class TtlStore<T> {
  private kv: KV;
  private ttlMs: number;
  private now: () => number;

  constructor(options: { kv: KV; ttlMs?: number; now?: () => number }) {
    this.kv = options.kv;
    this.ttlMs = options.ttlMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  set(key: string, value: T) {
    this.kv.set(key, JSON.stringify({ __t: this.now(), __d: value }));
  }

  get(key: string): T | null {
    const raw = this.kv.get(key);
    if (raw == null) return null;
    const v = JSON.parse(raw) as { __t: number; __d: T };
    if (this.now() - v.__t < this.ttlMs) return v.__d;
    this.kv.remove(key);
    return null;
  }
}

export interface EndpointOptions {
  /** origin của trang này. */
  origin: string;
  newNonce: () => string;
  /** Có chấp nhận origin khác (ví dụ cùng họ tên miền) không. Mặc định chỉ cùng origin. */
  isTrustedOrigin?: (origin: string) => boolean;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
  childTtlMs?: number;
}

/** Phần chung của hai phía: hai nonce và phép kiểm tin tới. */
class Endpoint {
  own: string | null = null;
  peer: string | null = null;
  protected origin: string;
  protected newNonce: () => string;
  protected isTrustedOrigin: (origin: string) => boolean;

  constructor(o: EndpointOptions) {
    this.origin = o.origin;
    this.newNonce = o.newNonce;
    this.isTrustedOrigin = o.isTrustedOrigin ?? (() => false);
  }

  rotate() {
    this.own = this.newNonce();
    return this.own;
  }

  verify(ev: IncomingEvent) {
    const originOk = ev.origin === this.origin || this.isTrustedOrigin(ev.origin);
    return originOk && !!ev.data && this.own !== null && ev.data.nonce === this.own;
  }
}

/** Tab chính: nhận tín hiệu, mở cửa sổ con, bắt tay, phát lại hàng chờ. */
export class ParentLink extends Endpoint {
  child: WindowLike | null = null;
  readonly queue = new PeerQueue();
  private handler: ((msg: Signal) => void) | null = null;
  private pending: Signal[] = [];
  private timer: unknown = null;
  private setT: (fn: () => void, ms: number) => unknown;
  private clearT: (id: unknown) => void;
  private childTtlMs: number;

  constructor(o: EndpointOptions) {
    super(o);
    this.setT = o.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearT = o.clearTimeout ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
    this.childTtlMs = o.childTtlMs ?? 45_000;
  }

  /** Nonce để đặt vào URL khi mở cửa sổ con. */
  nonceForChild() {
    return this.rotate();
  }

  setHandler(fn: (msg: Signal) => void) {
    if (this.handler) throw new Error('Đã có trình xử lý tín hiệu');
    this.handler = fn;
    while (this.pending.length) fn(this.pending.shift()!);
  }

  /** Tín hiệu từ kênh realtime. */
  onSignal(msg: Signal) {
    const m = { ...msg, from: String(msg.from) };
    if (this.handler) this.handler(m);
    else this.pending.push(m);
    if (this.child) this.post(this.child, { type: 'MESSAGE', nonce: this.peer, message: m });
    this.queue.enqueue(m.from as string, m);
  }

  onWindowMessage(ev: IncomingEvent): 'ignored' | 'ready' {
    if (!this.verify(ev) || ev.data!.type !== 'READY' || !ev.source) return 'ignored';
    const { childNonce, peerID } = ev.data!;
    this.peer = childNonce ?? null;
    this.setChild(ev.source);
    this.post(ev.source, { type: 'START_CALL', nonce: this.peer, offer: peerID ? this.queue.pluckOffer(peerID) : null });
    this.rotate();
    if (peerID) this.queue.drain(peerID, (m) => this.post(ev.source!, { type: 'MESSAGE', nonce: this.peer, message: m }));
    return 'ready';
  }

  private setChild(w: WindowLike) {
    this.child = w;
    if (this.timer != null) this.clearT(this.timer);
    this.timer = this.setT(() => {
      this.child = null;
    }, this.childTtlMs);
  }

  private post(w: WindowLike, msg: WindowMessage) {
    w.postMessage(msg, this.origin);
  }
}

/** Cửa sổ cuộc gọi. */
export class ChildLink extends Endpoint {
  received: Signal[] = [];
  started: { offer: Signal | null } | null = null;

  /** `parentNonce` lấy từ URL lúc mở. */
  connect(opener: WindowLike, parentNonce: string, peerID: string) {
    this.peer = parentNonce;
    const childNonce = this.rotate();
    opener.postMessage({ type: 'READY', nonce: parentNonce, childNonce, peerID }, this.origin);
  }

  onWindowMessage(ev: IncomingEvent): 'ignored' | MsgType {
    if (!this.verify(ev)) return 'ignored';
    const d = ev.data!;
    if (d.type === 'MESSAGE' && d.message) this.received.push(d.message);
    if (d.type === 'START_CALL') this.started = { offer: d.offer ?? null };
    return d.type;
  }
}
```
:::

## Đi qua code

- `PeerQueue` giữ đúng quy tắc khoá `data_<id>` và `offer`, cùng ba thao tác `enqueue`, `pluckOffer`, `drain`.
- `TtlStore` nhận một `KV` (localStorage hay bản giả) và giữ định dạng `{__t, __d}` với hạn mặc định 30 giây.
- `Endpoint` là phần chung: `own` (nonce mình chờ nhận), `peer` (nonce bên kia chờ nhận), `rotate` và `verify`. `isTrustedOrigin` thay cho `isFacebookishURI`.
- `ParentLink.onWindowMessage` làm đúng thứ tự của bản gốc: ghi nonce của con, giữ cửa sổ con, gửi `START_CALL`, đổi nonce, phát lại hàng chờ. Offer luôn được gửi kèm (như nhánh thử nghiệm).
- `ParentLink.onSignal` luôn xếp tín hiệu vào hàng chờ; bản gốc chỉ xếp khi bật thử nghiệm `enableCallCollisionFix`.
- `ChildLink.connect` gửi READY; `onWindowMessage` ghi tín hiệu và lệnh bắt đầu. Bản viết lại bỏ `MessageChannel`: bản gốc gửi kèm một cổng, và tin qua cổng chỉ kiểm nonce (cổng đã là kênh riêng).
- Tên loại tin rút gọn thành `READY`, `MESSAGE`, `START_CALL`.

## Tại sao không làm cách khác?

- **`postMessage(msg, '*')` và kiểm `event.source`.** `'*'` có thể gửi tin tới một trang khác nếu cửa sổ đã điều hướng đi nơi khác. Gửi tới đúng origin và kiểm nonce khi nhận là hai lớp độc lập.
- **Một nonce cố định cho cả phiên.** Lộ một lần (qua URL, log) là ai cũng chen vào được cho tới hết phiên.
- **`BroadcastChannel`.** Mọi tab cùng origin đều nghe được, không phân biệt cửa sổ gọi nào thuộc cuộc gọi nào; và không qua được ranh giới tên miền phụ.
- **Cửa sổ con tự kết nối MQTT ngay từ đầu, bỏ qua tab chính.** Mất các tín hiệu tới trong lúc cửa sổ đang tải, mà offer thì không gửi lại.
- **Hàng chờ là mảng.** Tín hiệu giao lại sẽ trùng, và các offer cũ chồng lên nhau.

## Edge case và cạm bẫy

- **Tin trùng ở cửa sổ con.** Khi cửa sổ con đang được giữ, tín hiệu vừa được gửi thẳng vừa được xếp hàng. Lần READY sau (cửa sổ được mở lại) phát lại cả những tín hiệu đã gửi. Cửa sổ con phải tự bỏ tin trùng theo id.
- **`from` là số.** Id người dùng lớn hơn `Number.MAX_SAFE_INTEGER` mà đi qua JSON dạng số thì đã mất chính xác trước khi tới đây; `toString()` chỉ chuẩn hoá kiểu, không cứu được giá trị. Bản gốc ghi log `debug` để theo dõi.
- **Trình xử lý thứ hai.** `setMessageHandler` gọi lần hai sẽ ném lỗi. Gỡ trình xử lý cũ trước khi gắn cái mới.
- **Hết 45 giây giữa chừng.** Nếu cửa sổ con chưa tự nhận tín hiệu mà tham chiếu đã hết, tín hiệu chỉ còn vào hàng chờ cho tới READY kế tiếp.
- **Gửi tới `document.referrer`.** Cửa sổ con chọn origin đích là referrer nếu referrer khác origin của nó nhưng thuộc họ tên miền Facebook. Referrer có thể bị chính sách `Referrer-Policy` cắt; khi đó rơi về origin của chính nó.

## Dùng trong dự án

```ts
// Tab chính
const link = new ParentLink({ origin: location.origin, newNonce: () => crypto.randomUUID() });
link.setHandler((msg) => callStore.receive(msg));
socket.on('rtc', (msg) => link.onSignal(msg));
window.addEventListener('message', (e) => link.onWindowMessage({ origin: e.origin, data: e.data, source: e.source as Window }));

function openCallWindow(peerID: string) {
  const nonce = link.nonceForChild();
  window.open(`/call?peer=${peerID}#n=${nonce}`, 'call', 'width=480,height=640');
}

// Cửa sổ gọi
const child = new ChildLink({ origin: location.origin, newNonce: () => crypto.randomUUID() });
window.addEventListener('message', (e) => {
  const kind = child.onWindowMessage({ origin: e.origin, data: e.data });
  if (kind === 'START_CALL') rtc.start(child.started!.offer);
  if (kind === 'MESSAGE') rtc.signal(child.received.at(-1)!);
});
child.connect(window.opener, new URLSearchParams(location.hash.slice(1)).get('n')!, peerID);
```

Đặt nonce trong phần `#` của URL để nó không được gửi lên server và không nằm trong log truy cập.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { ChildLink, ParentLink, PeerQueue, TtlStore, type WindowLike } from './popupHandshake';

const O = 'https://a.test';
let n = 0;
const newNonce = () => 'n' + n++;

describe('popupHandshake', () => {
  it('hàng chờ: id trùng ghi đè, chỉ một offer', () => {
    const q = new PeerQueue();
    q.enqueue('1', { id: 1, from: '1', msg_type: 'offer' });
    q.enqueue('1', { id: 2, from: '1', msg_type: 'offer' });
    q.enqueue('1', { id: 3, from: '1' });
    q.enqueue('1', { id: 3, from: '1' });
    expect(q.size('1')).toBe(2);
    expect(q.pluckOffer('1')?.id).toBe(2);
  });
  it('chỗ cất hết hạn sau 30 giây', () => {
    const m = new Map<string, string>();
    let t = 0;
    const s = new TtlStore<string>({ kv: { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) }, now: () => t });
    s.set('offer', 'sdp');
    t = 29_999;
    expect(s.get('offer')).toBe('sdp');
    t = 30_000;
    expect(s.get('offer')).toBeNull();
    expect(m.size).toBe(0);
  });
  it('bắt tay, phát lại hàng chờ, chặn READY cũ và origin lạ', () => {
    const parent = new ParentLink({ origin: O, newNonce, setTimeout: () => 0, clearTimeout: () => {} });
    const child = new ChildLink({ origin: O, newNonce });
    let last: any = null;
    const childWin: WindowLike = { postMessage: (d) => child.onWindowMessage({ origin: O, data: d }) };
    const parentWin: WindowLike = { postMessage: (d) => { last = d; parent.onWindowMessage({ origin: O, data: d, source: childWin }); } };
    parent.onSignal({ id: 1, from: 7, msg_type: 'offer' });
    parent.onSignal({ id: 2, from: 7 });
    child.connect(parentWin, parent.nonceForChild(), '7');
    expect(child.started?.offer?.id).toBe(1);
    expect(child.received.map((m) => m.id)).toEqual([2]);
    expect(parent.onWindowMessage({ origin: O, data: last, source: childWin })).toBe('ignored');
    expect(child.onWindowMessage({ origin: 'https://evil.test', data: { type: 'MESSAGE', nonce: child.own } })).toBe('ignored');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`window.postMessage` với `targetOrigin` cụ thể** và kiểm `event.origin` là khuyến nghị cơ bản của MDN; nonce là lớp thêm cho trường hợp cùng origin nhưng khác "phiên".
- **Comlink, Penpal, post-robot** dựng RPC trên `postMessage` với bắt tay và kiểm origin; Penpal cũng dùng bắt tay hai chiều trước khi mở kênh.
- **`MessageChannel`**: sau khi trao cổng, hai bên có kênh riêng không cần kiểm origin nữa, như cổng bản gốc gửi kèm READY.
- **Cross-Origin-Opener-Policy**: `same-origin` cắt `window.opener` giữa các origin khác nhau; muốn cửa sổ gọi khác tên miền phụ vẫn liên lạc được thì phải chọn chính sách phù hợp.
- Trong series: [#221 cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake), [#154 nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt), [#136 sự kiện sang tab khác](/blogs/facebook-cross-tab-events).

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
- **#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce** (bài này)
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




