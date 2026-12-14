/**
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
