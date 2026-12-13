/**
 * Nhiều "luồng yêu cầu" (request stream) chạy chung trên một kết nối MQTT:
 * mỗi luồng có streamId, các khung (frame) xếp hàng khi mất mạng, gom thành
 * lô có id tăng dần khi có mạng, lô quá to thì chia đôi tới khi vừa.
 * Ý tưởng từ BladeRunnerSocket của Facebook (gửi lên /br_sr, nhận về /sr_res).
 * Đây là bản viết lại, không phải mã của Meta.
 */

export type StreamStatus = 'started' | 'closed' | 'rejected';

export type Frame =
  | { type: 'request'; streamId: number; body: unknown }
  | { type: 'data'; streamId: number; data: unknown; dataId?: number; shouldAck?: boolean }
  | { type: 'status'; streamId: number; status: StreamStatus; shouldRetry?: boolean; retryDelayMs?: number | null }
  | { type: 'ack'; streamId: number; dataId: number; success: boolean; code?: AckCode; message?: string };

/** Hai mã lỗi xác nhận mà Facebook phân biệt. */
export type AckCode = 'failed_to_land' | 'landed_but_not_accepted';

export interface Batch {
  id: number | null;
  frames: Frame[];
}

export interface Transport {
  isConnected(): boolean;
  publish(topic: string, payload: string): Promise<void>;
  subscribe(topic: string, onMessage: (payload: string) => void): void;
  onStateChange(cb: (connected: boolean) => void): void;
}

export interface StreamHandler {
  onResponse(batch: Batch): void;
  onDisconnect?(): void;
}

export const PUBLISH_TOPIC = '/br_sr';
export const RESPONSE_TOPIC = '/sr_res';
/** 511 KiB, như Facebook: chừa chỗ dưới giới hạn gói của máy chủ. */
export const MAX_PUBLISH_BYTES = 511 * 1024;

export function encodeBatch(batch: Batch): string {
  return JSON.stringify(batch);
}

/** Độ dài tính theo byte UTF-8 (chuỗi JS đếm theo đơn vị UTF-16, không phải byte). */
export function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

/**
 * Chia danh sách khung thành các lô vừa giới hạn, bằng cách chia đôi đệ quy như Facebook.
 * Một khung đơn lẻ vẫn quá to thì đưa vào `tooLarge` rồi đi tiếp.
 * (Bản của Facebook ném lỗi ở đây, và vì hàng đợi bị xoá trong finally nên
 * các khung ở nửa sau chưa gửi bị mất mà không ai được báo.)
 */
export function splitIntoBatches(frames: readonly Frame[], nextId: () => number, maxBytes = MAX_PUBLISH_BYTES): { batches: Batch[]; tooLarge: Frame[] } {
  const batches: Batch[] = [];
  const tooLarge: Frame[] = [];
  const visit = (part: readonly Frame[]) => {
    if (part.length === 0) return;
    const batch: Batch = { id: nextId(), frames: [...part] };
    if (byteLength(encodeBatch(batch)) <= maxBytes) {
      batches.push(batch);
      return;
    }
    const half = Math.floor(part.length / 2);
    if (half === 0) {
      tooLarge.push(part[0]);
      return;
    }
    visit(part.slice(0, half));
    visit(part.slice(half));
  };
  visit(frames);
  return { batches, tooLarge };
}

export interface SocketOptions {
  maxStreams?: number;
  maxBytes?: number;
  isLoggedIn?: () => boolean;
  /** Không có ở Facebook: hết hạn chờ xác nhận thì reject, tránh Promise treo mãi. */
  ackTimeoutMs?: number;
  log?: (msg: string) => void;
}

interface PendingAck {
  resolve: (accepted: boolean) => void;
  reject: (reason: string) => void;
  timer?: ReturnType<typeof setTimeout>;
}

export class RequestStreamSocket {
  private queue: Frame[] = [];
  private batchId = 0;
  private dataId = 0;
  private streamId = 0;
  private streams = new Map<number, StreamHandler>();
  private acks = new Map<number, PendingAck>();
  private wasConnected: boolean | null = null;
  private transport: Transport;
  private opts: Required<Omit<SocketOptions, 'ackTimeoutMs'>> & { ackTimeoutMs?: number };
  /** Số lô đã gửi, để demo đếm. */
  published = 0;

  constructor(transport: Transport, opts: SocketOptions = {}) {
    this.transport = transport;
    this.opts = {
      maxStreams: opts.maxStreams ?? 2000,
      maxBytes: opts.maxBytes ?? MAX_PUBLISH_BYTES,
      isLoggedIn: opts.isLoggedIn ?? (() => true),
      ackTimeoutMs: opts.ackTimeoutMs,
      log: opts.log ?? (() => {}),
    };
    transport.onStateChange((c) => this.onState(c));
    transport.subscribe(RESPONSE_TOPIC, (payload) => this.processBatch(JSON.parse(payload) as Batch));
    this.onState(transport.isConnected());
  }

  get streamCount(): number {
    return this.streams.size;
  }

  get queued(): number {
    return this.queue.length;
  }

  get pendingAcks(): number {
    return this.acks.size;
  }

  /** Mở luồng mới. Chưa đăng nhập hoặc quá số luồng thì báo 'rejected' ngay cho handler. */
  openStream(body: unknown, handler: StreamHandler): number {
    const id = ++this.streamId;
    if (!this.opts.isLoggedIn()) {
      this.reject(handler, id, 'chưa đăng nhập');
      return id;
    }
    if (this.streams.size >= this.opts.maxStreams) {
      this.opts.log(`đủ ${this.opts.maxStreams} luồng, từ chối luồng ${id}`);
      this.reject(handler, id, 'quá số luồng');
      return id;
    }
    this.streams.set(id, handler);
    this.enqueue({ type: 'request', streamId: id, body });
    return id;
  }

  /** Gửi lại yêu cầu của một luồng (khi handler quyết định thử lại). */
  retry(streamId: number, body: unknown): void {
    if (this.streams.has(streamId)) this.enqueue({ type: 'request', streamId, body });
  }

  /** Bỏ luồng khỏi bảng mà không gửi gì (handler đã bỏ cuộc). */
  forget(streamId: number): void {
    this.streams.delete(streamId);
  }

  cancel(streamId: number): void {
    this.enqueue({ type: 'status', streamId, status: 'closed' });
    this.streams.delete(streamId);
  }

  /** Gửi thêm dữ liệu lên luồng, không cần biết có tới hay không. */
  amend(streamId: number, data: unknown): void {
    this.enqueue({ type: 'data', streamId, data });
  }

  /**
   * Gửi dữ liệu và chờ máy chủ xác nhận:
   * true = đã nhận, false = tới nơi nhưng không chấp nhận, reject = không tới.
   */
  amendWithAck(streamId: number, data: unknown): Promise<boolean> {
    const dataId = ++this.dataId;
    const p = new Promise<boolean>((resolve, reject) => {
      const pending: PendingAck = { resolve, reject };
      if (this.opts.ackTimeoutMs) {
        pending.timer = setTimeout(() => {
          this.acks.delete(dataId);
          reject('hết hạn chờ xác nhận');
        }, this.opts.ackTimeoutMs);
      }
      this.acks.set(dataId, pending);
    });
    this.enqueue({ type: 'data', streamId, data, dataId, shouldAck: true });
    return p;
  }

  /** Máy chủ gửi lô về: mọi khung phải thuộc cùng một luồng, như Facebook yêu cầu. */
  processBatch(batch: Batch): void {
    let owner: number | null = null;
    for (const f of batch.frames) {
      if (owner === null) owner = f.streamId;
      else if (f.streamId !== owner) throw new Error('Lô có khung của nhiều luồng');
      if (f.type === 'ack') this.settleAck(f);
    }
    if (owner === null) return;
    const handler = this.streams.get(owner);
    if (handler) handler.onResponse(batch);
    else this.opts.log(`lô cho luồng không còn: ${owner}`);
  }

  private enqueue(frame: Frame): void {
    this.queue.push(frame);
    this.flush();
  }

  private onState(connected: boolean): void {
    this.flush();
    if (this.wasConnected === connected) return;
    this.wasConnected = connected;
    if (!connected) this.streams.forEach((h) => h.onDisconnect?.());
  }

  /** Chỉ gửi khi có mạng. Mất mạng thì khung nằm lại trong hàng đợi. */
  private flush(): boolean {
    if (!this.transport.isConnected() || this.queue.length === 0) return false;
    const frames = this.queue;
    this.queue = [];
    const { batches, tooLarge } = splitIntoBatches(frames, () => ++this.batchId, this.opts.maxBytes);
    if (tooLarge.length) this.fail(tooLarge, 'khung quá lớn');
    for (const batch of batches) {
      this.published++;
      this.transport.publish(PUBLISH_TOPIC, encodeBatch(batch)).catch((err: unknown) => this.fail(batch.frames, `gửi thất bại: ${String(err)}`));
    }
    return true;
  }

  /** Lô không tới: yêu cầu thì đóng luồng kèm "nên thử lại", dữ liệu cần xác nhận thì báo failed_to_land. */
  private fail(frames: readonly Frame[], message: string): void {
    for (const f of frames) {
      if (f.type === 'request') {
        const h = this.streams.get(f.streamId);
        if (h) h.onResponse({ id: null, frames: [{ type: 'status', streamId: f.streamId, status: 'closed', shouldRetry: true, retryDelayMs: null }] });
      } else if (f.type === 'data' && f.shouldAck && f.dataId != null) {
        this.settleAck({ type: 'ack', streamId: f.streamId, dataId: f.dataId, success: false, code: 'failed_to_land', message });
      }
    }
    this.opts.log(message);
  }

  private settleAck(ack: Extract<Frame, { type: 'ack' }>): void {
    const pending = this.acks.get(ack.dataId);
    if (!pending) return;
    this.acks.delete(ack.dataId);
    if (pending.timer) clearTimeout(pending.timer);
    if (ack.success) pending.resolve(true);
    else if (ack.code === 'landed_but_not_accepted') pending.resolve(false);
    else pending.reject(ack.message ?? 'không tới');
  }

  private reject(handler: StreamHandler, streamId: number, why: string): void {
    this.opts.log(`từ chối luồng ${streamId}: ${why}`);
    handler.onResponse({ id: null, frames: [{ type: 'status', streamId, status: 'rejected', shouldRetry: false, retryDelayMs: 0 }] });
  }
}

export interface RetryOptions {
  /** Số lần lỗi được phép thử lại (Facebook để mặc định 0, nơi gọi tự đặt). */
  retriesAllowed?: number;
  /** Chờ bao lâu nếu máy chủ không nói, như 1000 ms của Facebook. */
  defaultDelayMs?: number;
  onBatch?: (batch: Batch) => void;
  onGiveUp?: (reason: string) => void;
}

/**
 * Handler tự thử lại, theo cách BladeRunnerEventHandler làm:
 * - đóng hoặc bị từ chối kèm shouldRetry, còn lượt: hẹn gửi lại (chỉ một lịch hẹn mỗi lúc);
 * - hết lượt hoặc không nên thử: bỏ luồng;
 * - mất mạng: xoá đếm lỗi rồi gửi lại ngay, khung nằm trong hàng đợi tới khi có mạng,
 *   nên luồng tự đăng ký lại sau khi kết nối lại.
 */
export function openRetryingStream(socket: RequestStreamSocket, body: unknown, opts: RetryOptions = {}): { id: number; errors: () => number; close: () => void } {
  const allowed = opts.retriesAllowed ?? 0;
  const delay = opts.defaultDelayMs ?? 1000;
  let errors = 0;
  let scheduled = false;
  let alive = true;
  let id = 0;
  const resend = () => {
    scheduled = false;
    if (alive) socket.retry(id, body);
  };
  const handler: StreamHandler = {
    onResponse(batch) {
      opts.onBatch?.(batch);
      for (const f of batch.frames) {
        if (f.type !== 'status' || (f.status !== 'closed' && f.status !== 'rejected')) continue;
        errors++;
        if (f.shouldRetry && errors <= allowed) {
          if (scheduled) continue;
          scheduled = true;
          const wait = f.retryDelayMs ?? delay;
          if (wait > 0) setTimeout(resend, wait);
          else resend();
        } else {
          alive = false;
          socket.forget(f.streamId);
          opts.onGiveUp?.(f.shouldRetry ? 'hết lượt thử lại' : 'không nên thử lại');
        }
      }
    },
    onDisconnect() {
      errors = 0;
      handler.onResponse({ id: null, frames: [{ type: 'status', streamId: id, status: 'closed', shouldRetry: true, retryDelayMs: 0 }] });
    },
  };
  id = socket.openStream(body, handler);
  return {
    id,
    errors: () => errors,
    close: () => {
      alive = false;
      socket.cancel(id);
    },
  };
}
