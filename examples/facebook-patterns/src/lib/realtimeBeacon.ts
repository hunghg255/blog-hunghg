/**
 * Viết lại ý tưởng của `FleetBeaconRunner` + `FleetBeaconStates` (facebook.com): một "đầu dò" kiểm tra
 * đường realtime từ đầu tới cuối. Tab tự đăng ký một chủ đề mới (uuid), rồi tự gửi tin vào đó vài lần
 * và đo xem tin có quay về qua kênh đăng ký hay không, sau bao lâu.
 * - Máy trạng thái viết tường minh: mỗi trạng thái chỉ nhận vài sự kiện; sự kiện nhận được trả về
 *   { trạng thái mới, việc cần làm }. Trạng thái được đổi TRƯỚC khi làm việc, nên một sự kiện xảy ra
 *   ngay trong lúc làm việc đó sẽ gặp trạng thái mới;
 * - bản gốc ném lỗi với sự kiện không hợp lệ. Bản này ghi lại là "đến muộn" và bỏ qua, vì sự kiện
 *   mạng đến sau khi hết giờ là chuyện bình thường;
 * - kết quả và lý do thất bại suy ra từ cặp (trạng thái cũ, trạng thái mới), như bộ ghi log của bản gốc.
 */

export type BeaconState =
  | 'initial'
  | 'preparing'
  | 'before_subscribe'
  | 'subscribe_issued'
  | 'waiting_to_publish'
  | 'publish_issued'
  | 'failed'
  | 'succeed'
  | 'aborted'
  | 'finish';

export type BeaconEvent =
  | 'start'
  | 'prepareSucceeded'
  | 'prepareFailed'
  | 'subscribeIssued'
  | 'subscribeAcked'
  | 'subscribeTimeout'
  | 'waitElapsed'
  | 'publishFailed'
  | 'payloadReceived'
  | 'payloadTimeout'
  | 'cleanupFinished';

export type Action =
  | 'none'
  | 'runTest'
  | 'startSubscribeTimer'
  | 'waitForNextPublish'
  | 'publishAndStartPayloadTimer'
  | 'cleanup';

export interface Step {
  next: BeaconState;
  action: Action;
}

/** Bảng chuyển trạng thái. Ô trống nghĩa là sự kiện đó không hợp lệ ở trạng thái đó. */
export function transition(state: BeaconState, event: BeaconEvent, isLastPayload: boolean): Step | null {
  switch (state) {
    case 'preparing':
      if (event === 'prepareSucceeded') return { next: 'before_subscribe', action: 'runTest' };
      if (event === 'prepareFailed') return { next: 'aborted', action: 'cleanup' };
      return null;
    case 'before_subscribe':
      return event === 'subscribeIssued' ? { next: 'subscribe_issued', action: 'startSubscribeTimer' } : null;
    case 'subscribe_issued':
      if (event === 'subscribeAcked') return { next: 'waiting_to_publish', action: 'waitForNextPublish' };
      if (event === 'subscribeTimeout') return { next: 'failed', action: 'cleanup' };
      return null;
    case 'waiting_to_publish':
      return event === 'waitElapsed' ? { next: 'publish_issued', action: 'publishAndStartPayloadTimer' } : null;
    case 'publish_issued':
      if (event === 'payloadReceived') {
        return isLastPayload
          ? { next: 'succeed', action: 'cleanup' }
          : { next: 'waiting_to_publish', action: 'waitForNextPublish' };
      }
      if (event === 'publishFailed') return { next: 'aborted', action: 'cleanup' };
      if (event === 'payloadTimeout') return { next: 'failed', action: 'cleanup' };
      return null;
    case 'failed':
    case 'succeed':
    case 'aborted':
      return event === 'cleanupFinished' ? { next: 'finish', action: 'none' } : null;
    default:
      return null;
  }
}

export type Outcome =
  | { kind: 'success' }
  | { kind: 'failure'; reason: 'SUBSCRIBE_FAILED' | 'RECEIVE_PUBLISH_FAILED' }
  | { kind: 'aborted'; reason: 'CREATE_TEST_FAILED' | 'PUBLISH_FAILED' };

/** Lý do suy ra từ trạng thái trước đó, như bộ ghi log của bản gốc. */
export function outcomeOf(from: BeaconState, to: BeaconState): Outcome | null {
  if (to === 'succeed') return { kind: 'success' };
  if (to === 'failed') {
    return { kind: 'failure', reason: from === 'subscribe_issued' ? 'SUBSCRIBE_FAILED' : 'RECEIVE_PUBLISH_FAILED' };
  }
  if (to === 'aborted') {
    return { kind: 'aborted', reason: from === 'preparing' ? 'CREATE_TEST_FAILED' : 'PUBLISH_FAILED' };
  }
  return null;
}

export interface Transport {
  /** Tạo chủ đề thử (bản gốc: tạo bản ghi test trên server). */
  prepare(topic: string): Promise<void>;
  /** Đăng ký; gọi onAck khi server xác nhận, onPayload mỗi khi có tin. Trả về hàm hủy. */
  subscribe(topic: string, handlers: { onAck: () => void; onPayload: () => void }): () => void;
  publish(topic: string): Promise<void>;
  cleanup?(topic: string): Promise<void>;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export interface BeaconConfig {
  subscribeTimeoutMs: number;
  payloadTimeoutMs: number;
  /** Chờ bao lâu trước mỗi lần gửi; số phần tử là số lần gửi. Bản gốc: [10000, 5000]. */
  publishWaitsMs: number[];
}

export const DEFAULT_CONFIG: BeaconConfig = { subscribeTimeoutMs: 10_000, payloadTimeoutMs: 20_000, publishWaitsMs: [10_000, 5_000] };

export interface TransitionRecord {
  from: BeaconState;
  to: BeaconState;
  event: BeaconEvent;
  at: number;
}

export interface BeaconReport {
  topic: string;
  outcome: Outcome | null;
  transitions: TransitionRecord[];
  /** Từ lúc gửi đăng ký tới lúc được xác nhận */
  subscribeLatencyMs: number | null;
  /** Mỗi lần gửi: từ lúc gửi tới lúc tin quay về */
  roundTripsMs: number[];
  /** Sự kiện đến khi trạng thái hiện tại không nhận nó (thường là tin về sau khi hết giờ) */
  late: { event: BeaconEvent; state: BeaconState }[];
}

let seq = 0;
const newTopic = () => `beacon-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export class Beacon {
  state: BeaconState = 'initial';
  private published = 0;
  private subscribeTimer: unknown = null;
  private payloadTimer: unknown = null;
  private unsubscribe: (() => void) | null = null;
  private subscribeAt = 0;
  private publishAt = 0;
  readonly report: BeaconReport;
  private readonly transport: Transport;
  private readonly clock: Clock;
  private readonly config: BeaconConfig;
  private readonly onChange: (r: TransitionRecord, report: BeaconReport) => void;

  constructor(
    transport: Transport,
    options: { clock?: Clock; config?: Partial<BeaconConfig>; topic?: string; onChange?: (r: TransitionRecord, report: BeaconReport) => void } = {},
  ) {
    this.transport = transport;
    this.clock = options.clock ?? realClock;
    this.config = { ...DEFAULT_CONFIG, ...options.config };
    this.onChange = options.onChange ?? (() => {});
    this.report = { topic: options.topic ?? newTopic(), outcome: null, transitions: [], subscribeLatencyMs: null, roundTripsMs: [], late: [] };
  }

  get isLastPayload() {
    return this.published >= this.config.publishWaitsMs.length;
  }

  start() {
    if (this.state !== 'initial') throw new Error('Mỗi đầu dò chỉ chạy một lần');
    this.move('preparing', 'start'); // bước khởi động, không qua bảng
    this.transport.prepare(this.report.topic).then(
      () => this.fire('prepareSucceeded'),
      () => this.fire('prepareFailed'),
    );
  }

  /** Đưa một sự kiện vào máy. Trả về false nếu sự kiện không hợp lệ ở trạng thái hiện tại. */
  fire(event: BeaconEvent): boolean {
    const step = transition(this.state, event, this.isLastPayload);
    if (!step) {
      this.report.late.push({ event, state: this.state });
      return false;
    }
    this.move(step.next, event);
    this.run(step.action);
    return true;
  }

  private move(next: BeaconState, event: BeaconEvent) {
    const rec: TransitionRecord = { from: this.state, to: next, event, at: this.clock.now() };
    this.state = next;
    this.report.transitions.push(rec);
    const outcome = outcomeOf(rec.from, rec.to);
    if (outcome) this.report.outcome = outcome;
    if (next === 'finish') {
      this.unsubscribe?.();
      this.unsubscribe = null;
    }
    this.onChange(rec, this.report);
  }

  private run(action: Action) {
    const { clock, config, transport, report } = this;
    switch (action) {
      case 'runTest':
        this.fire('subscribeIssued');
        this.subscribeAt = clock.now();
        this.unsubscribe = transport.subscribe(report.topic, {
          onAck: () => {
            clock.clearTimeout(this.subscribeTimer);
            if (this.state === 'subscribe_issued') report.subscribeLatencyMs = clock.now() - this.subscribeAt;
            this.fire('subscribeAcked');
          },
          onPayload: () => {
            clock.clearTimeout(this.payloadTimer);
            if (this.state === 'publish_issued') report.roundTripsMs.push(clock.now() - this.publishAt);
            this.fire('payloadReceived');
          },
        });
        break;
      case 'startSubscribeTimer':
        this.subscribeTimer = clock.setTimeout(() => this.fire('subscribeTimeout'), config.subscribeTimeoutMs);
        break;
      case 'waitForNextPublish': {
        const wait = config.publishWaitsMs[this.published] ?? 0;
        this.published++;
        if (wait === 0) this.fire('waitElapsed');
        else clock.setTimeout(() => this.fire('waitElapsed'), wait);
        break;
      }
      case 'publishAndStartPayloadTimer':
        // hẹn giờ đặt TRƯỚC khi gửi: nếu tin quay về ngay trong lúc gửi, nó hủy đúng hẹn giờ này
        this.payloadTimer = clock.setTimeout(() => this.fire('payloadTimeout'), config.payloadTimeoutMs);
        this.publishAt = clock.now();
        transport.publish(report.topic).catch(() => {
          clock.clearTimeout(this.payloadTimer);
          this.fire('publishFailed');
        });
        break;
      case 'cleanup': {
        const done = () => this.fire('cleanupFinished');
        const p = transport.cleanup?.(report.topic);
        if (p) p.then(done, done);
        else done();
        break;
      }
      case 'none':
        break;
    }
  }
}

/** Kênh giả lập cho demo và test: độ trễ, tỉ lệ rớt tin và lỗi có thể chỉnh. */
export function fakeTransport(
  clock: Clock,
  opts: { ackDelayMs?: number; deliveryDelayMs?: number; dropRate?: number; prepareFails?: boolean; publishFails?: boolean; random?: () => number } = {},
): Transport {
  const subs = new Map<string, { onAck: () => void; onPayload: () => void }>();
  const rnd = opts.random ?? Math.random;
  return {
    prepare: () => (opts.prepareFails ? Promise.reject(new Error('không tạo được chủ đề')) : Promise.resolve()),
    subscribe(topic, handlers) {
      subs.set(topic, handlers);
      const ack = opts.ackDelayMs ?? 30; // số âm: không bao giờ xác nhận
      if (ack >= 0) clock.setTimeout(() => subs.get(topic)?.onAck(), ack);
      return () => subs.delete(topic);
    },
    publish(topic) {
      if (opts.publishFails) return Promise.reject(new Error('gửi lỗi'));
      if (rnd() >= (opts.dropRate ?? 0)) clock.setTimeout(() => subs.get(topic)?.onPayload(), opts.deliveryDelayMs ?? 50);
      return Promise.resolve();
    },
  };
}
