/**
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
