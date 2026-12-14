---
title: 'Học từ Facebook #154: Nhiều luồng yêu cầu trên một kết nối MQTT, gom lô, chia đôi khi quá to và tự đăng ký lại sau khi mất mạng'
description: 'Facebook chạy nhiều "luồng yêu cầu" (request stream) trên cùng một kết nối MQTT: mỗi luồng có id, khung dữ liệu xếp hàng khi mất mạng, gom thành lô có id tăng dần khi có mạng, lô vượt 511 KiB thì chia đôi tới khi vừa. Gửi dữ liệu có thể kèm xác nhận với hai mã lỗi khác nhau. Một handler tự thử lại theo số lượt cho phép và chờ theo thời gian máy chủ gợi ý. Bài này đọc BladeRunnerSocket và BladeRunnerEventHandler, chỉ ra chỗ một khung quá to làm mất các khung đứng sau nó, và viết lại.'
date: '2026-12-14T02:20'
series: facebook
seriesOrder: 154
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-request-streams-mqtt.png
tags: ['facebook', 'mqtt', 'realtime', 'batching', 'retry']
---

[#22](/blogs/facebook-mqtt-in-browser) đã nói về MQTT trong trình duyệt của Facebook, và [#84](/blogs/facebook-mqtt-qos1-republish) về việc giữ publish QoS 1 chờ ack. Bài này lên một tầng: trên kết nối MQTT đó, Facebook chạy một giao thức nhỏ tên **BladeRunner** để mở nhiều "luồng yêu cầu" cùng lúc. Một luồng là một cuộc đăng ký dài hạn: theo dõi ai đang gõ trong cuộc trò chuyện, nhận cập nhật của một bài viết, đếm người xem livestream. Mỗi luồng có id riêng, và máy chủ có thể gửi về nhiều lô dữ liệu cho một luồng trong suốt thời gian nó sống.

Ghép nhiều luồng vào một kết nối đặt ra mấy câu hỏi: khung nào gửi lúc mất mạng thì để đâu, gửi cùng lúc nhiều khung thì gom thế nào, lô quá to thì sao, và khi mạng chập chờn thì ai quyết định đăng ký lại?

> [!TIP]
> **Tóm tắt**
> - **Hai topic**: mọi lô gửi lên `/br_sr`, mọi lô trả về đến từ `/sr_res`. Mỗi khung mang `streamId`, nên một kết nối phục vụ được hàng nghìn luồng (giới hạn 2000).
> - **Xếp hàng rồi gom**: khung đi vào một hàng đợi; chỉ khi đang kết nối mới gom cả hàng thành một lô có id tăng dần và publish với QoS 1.
> - **Chia đôi khi quá to**: lô vượt 511 KiB thì chia đôi danh sách khung, gửi từng nửa, đệ quy. Một khung đơn lẻ vẫn quá to thì ném lỗi, và vì hàng đợi bị xoá trong `finally`, các khung ở nửa sau chưa gửi bị mất mà không ai được báo.
> - **Gửi kèm xác nhận**: dữ liệu có `dataId` và cờ `shouldAck`; promise hoàn thành khi máy chủ xác nhận, với hai mã lỗi: không tới nơi, và tới nơi nhưng không được chấp nhận.
> - **Tự thử lại**: handler đếm lỗi, chỉ thử lại khi máy chủ nói `shouldRetry` và còn lượt, chờ `retryDelayMs` hoặc mặc định 1 giây. Mất mạng thì xoá đếm lỗi và gửi lại yêu cầu ngay; khung nằm trong hàng đợi tới khi có mạng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/request-streams" title="Demo request-streams" loading="lazy" style="height: 1050px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/request-streams" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/requestStreams.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/requestStreams.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng một "máy chủ MQTT" giả trong trang: bật tắt kết nối, chỉnh độ trễ, tỉ lệ gửi thất bại và tỉ lệ máy chủ từ chối luồng. Mở ba luồng, gửi dữ liệu có xác nhận, rồi tắt mạng và bấm "Gửi dồn 12 khung": các khung nằm trong hàng đợi, bật mạng lại thì chúng đi thành lô. Hạ giới hạn kích thước lô để thấy lô bị chia đôi; hạ thấp hơn nữa để một khung đơn lẻ không vừa.

## Facebook làm thế nào?

### Khung và lô

Có bốn loại khung, mỗi khung đều có `streamId`:

- **request**: mở (hoặc mở lại) một luồng với nội dung yêu cầu.
- **data**: dữ liệu gửi thêm lên một luồng đang mở (sửa điều kiện đăng ký, gửi một tín hiệu). Có thể kèm `dataId` và `shouldAck`.
- **status**: trạng thái của luồng: `started`, `closed`, `rejected`, kèm `shouldRetry` và `retryDelayMs`. Phía trình duyệt gửi `closed` khi huỷ luồng; máy chủ gửi cả ba.
- **ack**: máy chủ xác nhận một `dataId`, thành công hoặc không, kèm mã lỗi.

Một lô là `{ id, frames }`. Lô gửi lên có id tăng dần do trình duyệt cấp. Lô mà trình duyệt tự tạo ra để báo cho handler (ví dụ "bị từ chối vì chưa đăng nhập") có id `null`.

### Mở luồng

`sendNewStreamRequest` cấp `streamId` mới, cất handler vào một bảng, rồi kiểm tra hai điều: người dùng có đăng nhập không, và số luồng có vượt 2000 không. Không đạt thì handler nhận ngay một lô chứa khung `status: rejected, shouldRetry: false`. Đạt thì khung `request` vào hàng đợi.

Một chi tiết: handler được cất vào bảng **trước** khi kiểm tra, nên luồng bị từ chối vẫn chiếm một ô cho tới khi handler tự bỏ. Phép kiểm tra là "số luồng trong bảng, đã tính luồng mới, không vượt quá 2000", tức luồng thứ 2000 vẫn được nhận, luồng thứ 2001 bị từ chối.

### Hàng đợi và gửi

Mọi khung đi vào một mảng. Mỗi lần thêm khung, và mỗi lần trạng thái kết nối đổi, socket thử gửi: nếu đang kết nối và hàng đợi không rỗng, nó gom **cả** hàng đợi thành một lô và publish lên `/br_sr` với QoS 1 (`skipBuffer: false`). Mất mạng thì khung cứ nằm đó.

Gửi thất bại (promise của publish bị reject) thì socket "trả lỗi" cho từng khung trong lô: khung `request` được báo về handler như một khung `status: closed, shouldRetry: true`; khung `data` có `shouldAck` thì promise xác nhận nhận lỗi `failed_to_land`.

### Chia đôi khi quá to

MQTT broker có giới hạn kích thước gói. Trước khi publish, socket viết lô thành chuỗi và so với 511 × 1024 ký tự. Quá giới hạn thì chia danh sách khung làm đôi và xử lý từng nửa bằng chính hàm đó, mỗi nửa nhận một id lô mới. Id lô tăng ở **mỗi** lần gọi, kể cả lần mà lô sau đó bị chia, nên id của các lô thực sự được gửi không liên tục.

Khi một nửa chỉ còn một khung mà vẫn quá to, hàm ghi log, trả lỗi cho khung đó, rồi **ném** lỗi "Publish is too long".

### Nhận về

Lô từ `/sr_res` được kiểm tra: mọi khung trong một lô phải cùng một luồng, không thì ném lỗi. Khung `ack` được dùng để hoàn thành promise xác nhận tương ứng. Sau đó cả lô được đưa cho handler của luồng.

Mất kết nối thì socket gọi `onDisconnect` của **mọi** handler.

### Handler tự thử lại

`BladeRunnerEventHandler` là handler mặc định. Với mỗi khung `status` là `closed` hoặc `rejected`, nó tăng bộ đếm lỗi, rồi:

- nếu khung nói `shouldRetry` và số lỗi chưa vượt `retriesAllowed`: hẹn gửi lại yêu cầu sau `retryDelayMs`, hoặc 1 giây nếu máy chủ không nói. Chỉ một lịch hẹn mỗi lúc.
- không thì bỏ luồng.

`retriesAllowed` mặc định là 0 trên đối tượng yêu cầu; nơi gọi đặt giá trị khác khi cần.

Khi mất mạng, handler xoá bộ đếm lỗi rồi tự đưa cho chính mình một khung `closed, shouldRetry: true, retryDelayMs: 0`. Kết quả là yêu cầu được gửi lại ngay, nhưng vì đang mất mạng, khung nằm trong hàng đợi và đi ra khi kết nối lại. Luồng tự đăng ký lại mà nơi dùng không phải làm gì.

## Bên trong: hai chỗ đáng để ý

**Một khung quá to làm mất các khung sau nó.** Hàm gửi gọi hàm chia đôi trong một khối `try { … } finally { queue = [] }`. Giả sử hàng đợi có 8 khung, khung số 6 quá to. Hàm chia đôi gửi được nửa đầu (khung 1 tới 4), xuống nửa sau, chia tiếp, gửi khung 5, gặp khung 6 và ném lỗi. Khung 6 được báo lỗi. Khung 7 và 8 chưa được xử lý, nhưng `finally` đã xoá hàng đợi. Không có lỗi nào được báo cho chúng: yêu cầu không bao giờ tới máy chủ, promise xác nhận (nếu có) không bao giờ hoàn thành. Bản viết lại đưa khung quá to vào một danh sách riêng để báo lỗi, rồi đi tiếp với các khung còn lại.

**Mất mạng với `retriesAllowed = 0`.** Đọc code thì thứ tự là: xoá bộ đếm về 0, rồi xử lý khung `closed` tự tạo, khung đó tăng bộ đếm lên 1. Với `retriesAllowed = 0`, `1 <= 0` sai, nên luồng bị bỏ thay vì đăng ký lại. Nói cách khác, chỉ những luồng được đặt ít nhất một lượt thử lại mới sống sót qua một lần mất mạng. Đây là suy ra từ code; có thể nơi gọi luôn đặt `retriesAllowed` lớn hơn 0 cho những luồng cần bền. Bản viết lại giữ nguyên hành vi này để demo cho thấy nó, và nói rõ trong chú thích.

Thêm một điểm: promise xác nhận đang chờ không bị xoá khi mất mạng trong module này. Nếu lô chứa khung `data` đã ra khỏi trình duyệt nhưng ack không bao giờ về, promise treo mãi. Bản viết lại có tuỳ chọn `ackTimeoutMs` để reject sau một khoảng.

## Viết lại

::: spoiler `src/lib/requestStreams.ts`: khung, chia lô, socket có hàng đợi và xác nhận, handler tự thử lại

```ts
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
```

:::

## Đi qua code

- **`Frame`** là union bốn loại khung; **`Batch`** là `{ id, frames }`. **`Transport`** là phần MQTT: `isConnected`, `publish`, `subscribe`, `onStateChange`. Demo cài nó bằng một máy chủ giả; trong dự án thật là client MQTT của bạn.
- **`byteLength`** đếm byte UTF-8. Bản gốc so độ dài chuỗi (đơn vị UTF-16) với giới hạn; với nội dung có tiếng Việt hay emoji, số byte thật lớn hơn. Bản viết lại so byte cho đúng với giới hạn của broker.
- **`splitIntoBatches(frames, nextId, maxBytes)`** là phép chia đôi đệ quy, trả `{ batches, tooLarge }` thay vì ném lỗi. Id lô vẫn tăng ở mỗi lần thử, như bản gốc.
- **`RequestStreamSocket`**:
  - `openStream(body, handler)` kiểm tra đăng nhập và số luồng **trước** khi cất handler, nên luồng bị từ chối không chiếm chỗ.
  - `retry`, `forget`, `cancel` (gửi `closed` và bỏ luồng), `amend` (gửi dữ liệu không cần xác nhận), `amendWithAck` (trả `Promise<boolean>`: `true` khi được nhận, `false` khi tới nơi nhưng không được chấp nhận, reject khi không tới).
  - `processBatch` kiểm tra một lô chỉ thuộc một luồng, hoàn thành ack, giao cho handler.
  - `flush` chỉ gửi khi có mạng; `fail` trả lỗi cho từng khung theo loại.
  - Bộ đếm `streamCount`, `queued`, `pendingAcks`, `published` để demo hiển thị.
- **`openRetryingStream(socket, body, opts)`** là handler tự thử lại: `retriesAllowed` (mặc định 0), `defaultDelayMs` (mặc định 1000), một lịch hẹn mỗi lúc, và nhánh mất mạng như bản gốc.

## Tại sao không làm cách khác?

- **Một kết nối WebSocket cho mỗi luồng.** Hàng chục luồng là hàng chục kết nối, mỗi kết nối có handshake, keep-alive và giới hạn của trình duyệt. Một kết nối, nhiều luồng, mỗi khung mang id là cách HTTP/2 và gRPC cũng làm.
- **Gửi mỗi khung một publish.** Lúc vừa có mạng lại, hàng chục luồng cùng đăng ký lại. Gom thành một lô giảm số gói và số lần broker phải xử lý.
- **Cắt lô theo số khung cố định.** Khung có kích thước rất khác nhau; chia đôi theo byte chỉ chia khi cần.
- **Thử lại vô hạn với backoff.** Máy chủ biết rõ hơn trình duyệt khi nào nên thử lại và chờ bao lâu (quá tải, luồng không hợp lệ). `shouldRetry` và `retryDelayMs` để máy chủ quyết; trình duyệt chỉ giữ giới hạn số lượt.

## Edge case và cạm bẫy

- **Thứ tự khung.** Chia đôi giữ thứ tự trong từng nửa và gửi nửa đầu trước, nhưng với QoS 1, một lô gửi lại có thể tới sau lô kế. Nếu thứ tự quan trọng (ví dụ `request` phải tới trước `data` của cùng luồng), máy chủ cần đệm theo id.
- **Gửi lại sau khi đã tới.** QoS 1 là "ít nhất một lần". Máy chủ phải chịu được một khung `request` tới hai lần (bỏ qua nếu luồng đã mở), và `dataId` giúp bỏ khung `data` trùng.
- **Luồng bị từ chối vẫn được gọi lại.** Với handler tự thử lại, `rejected` kèm `shouldRetry: false` là dừng hẳn. Đừng tự thử lại ở tầng trên, kẻo vượt giới hạn 2000 luồng một cách vô ích.
- **Lô của luồng đã đóng.** Máy chủ có thể gửi lô cho một luồng vừa bị huỷ. Bỏ qua và ghi log, đừng ném lỗi.
- **Đăng xuất.** Mọi luồng mới bị từ chối, nhưng luồng đang mở vẫn sống tới khi kết nối đóng. Khi đăng xuất, huỷ chủ động các luồng đang mở.

## Dùng trong dự án

```ts
import { RequestStreamSocket, openRetryingStream, type Transport } from './requestStreams';

const transport: Transport = {
  isConnected: () => mqtt.connected,
  publish: (topic, payload) => mqtt.publishAsync(topic, payload, { qos: 1 }),
  subscribe: (topic, onMessage) => {
    mqtt.subscribe(topic);
    mqtt.on('message', (t, buf) => t === topic && onMessage(buf.toString()));
  },
  onStateChange: (cb) => {
    mqtt.on('connect', () => cb(true));
    mqtt.on('close', () => cb(false));
  },
};

const socket = new RequestStreamSocket(transport, { isLoggedIn: () => session.loggedIn, ackTimeoutMs: 15000 });

const typing = openRetryingStream(socket, { topic: 'typing', threadId }, {
  retriesAllowed: 3,
  onBatch: (b) => b.frames.forEach((f) => f.type === 'data' && showTyping(f.data)),
  onGiveUp: (why) => console.warn('typing stream stopped:', why),
});

const accepted = await socket.amendWithAck(typing.id, { action: 'mark-seen' });
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { RequestStreamSocket, splitIntoBatches, type Frame } from './requestStreams';

test('chia đôi tới khi vừa, khung quá to không làm mất khung sau', () => {
  const small = (i: number): Frame => ({ type: 'data', streamId: 1, data: 'x'.repeat(10), dataId: i });
  const big: Frame = { type: 'data', streamId: 1, data: 'y'.repeat(500), dataId: 99 };
  let id = 0;
  const { batches, tooLarge } = splitIntoBatches([small(1), small(2), big, small(3)], () => ++id, 200);
  expect(tooLarge).toEqual([big]);
  expect(batches.flatMap((b) => b.frames).map((f) => (f as { dataId: number }).dataId)).toEqual([1, 2, 3]);
});

test('khung nằm trong hàng đợi khi mất mạng', () => {
  let connected = false;
  const sent: string[] = [];
  let onState = (_: boolean) => {};
  const socket = new RequestStreamSocket({
    isConnected: () => connected,
    publish: async (_t, p) => void sent.push(p),
    subscribe: () => {},
    onStateChange: (cb) => (onState = cb),
  });
  socket.openStream({ q: 1 }, { onResponse: () => {} });
  expect(socket.queued).toBe(1);
  connected = true;
  onState(true);
  expect(socket.queued).toBe(0);
  expect(sent).toHaveLength(1);
});
```

:::

## So với thư viện và chuẩn web

- **MQTT 5** có giới hạn kích thước gói (`Maximum Packet Size`) mà broker công bố khi kết nối; đọc giá trị đó thay vì đặt cứng 511 KiB.
- **gRPC streaming** và **HTTP/2** ghép nhiều luồng trên một kết nối theo cùng ý tưởng: mỗi khung mang id luồng, luồng mở và đóng độc lập.
- **GraphQL subscriptions** qua WebSocket (giao thức `graphql-ws`) cũng có id cho mỗi đăng ký và thông điệp `complete` để đóng, nhưng việc đăng ký lại sau khi mất kết nối thường do thư viện client lo, không do máy chủ gợi ý.
- Trong series: [#22](/blogs/facebook-mqtt-in-browser) (MQTT trong trình duyệt), [#84](/blogs/facebook-mqtt-qos1-republish) (QoS 1 và gửi lại), [#86](/blogs/facebook-retry-backoff-schedules) (lịch thử lại).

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
- **#154 Nhiều luồng yêu cầu trên một kết nối MQTT** (bài này)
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




