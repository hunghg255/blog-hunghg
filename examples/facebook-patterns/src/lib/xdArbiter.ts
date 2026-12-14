/**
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
