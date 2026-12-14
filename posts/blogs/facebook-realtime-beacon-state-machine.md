---
title: 'Học từ Facebook #195: Beacon kiểm tra kênh realtime, tự gửi tin cho chính mình và máy trạng thái trả về "việc cần làm"'
description: 'Làm sao biết kênh realtime của một người dùng cụ thể có thật sự chạy? FleetBeacon của facebook.com đăng ký một chủ đề mới bằng uuid, tự gửi tin vào đó hai lần qua một mutation, đo xem tin có quay về qua subscription không và sau bao lâu, rồi ghi một dòng log có mã lỗi. Máy trạng thái của nó trả { trạng thái mới, việc cần làm } và đổi trạng thái trước khi làm. Bài này đọc bảy module và viết lại.'
date: '2026-12-14T09:10'
series: facebook
seriesOrder: 195
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-realtime-beacon-state-machine.png
tags: ['facebook', 'realtime', 'state-machine', 'monitoring', 'javascript']
---

Kênh realtime hỏng thường không báo lỗi. Socket vẫn mở, subscription vẫn "đang chạy", chỉ là tin không về. Người dùng thấy tin nhắn tới chậm, thông báo không hiện, và báo cáo "Facebook bị lag". Máy chủ thì thấy mọi thứ xanh.

Cách kiểm tra đáng tin nhất là đi trọn một vòng như một tin thật: đăng ký, gửi, chờ tin quay về. `FleetBeacon` (file `240.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) làm đúng như vậy. Tên test trong log là `"Web_Manual"`, và trường `triggering_subscription` mặc định là `"manual"`, nên tôi đoán nó được bật bằng tay khi cần chẩn đoán, không chạy thường xuyên. Phần đáng học là cách viết máy trạng thái: rõ ràng, mỗi trạng thái là một lớp, mỗi sự kiện trả về trạng thái mới cùng việc cần làm.

> [!TIP]
> **Tóm tắt**
> - Một lượt kiểm tra: tạo `test_id` bằng uuid, đăng ký subscription GraphQL với `test_id` đó, chờ 10 giây, gọi mutation "publish" cho chính `test_id`, chờ tin về; lặp lần hai sau 5 giây. Mỗi lần chờ tin tối đa 20 giây, chờ đăng ký tối đa 10 giây.
> - Mười trạng thái: `initial`, `preparing`, `before_subscribe`, `subscribe_issued`, `waiting_to_publish`, `publish_issued`, `failed`, `succeed`, `aborted`, `finish`. Lớp gốc ném `"Invalid transition"` cho mọi sự kiện; mỗi lớp con chỉ cài vài sự kiện nó nhận.
> - Mỗi sự kiện trả `{ newState, action }`. Runner đổi trạng thái, báo cho listener, **rồi** mới chạy `action`.
> - Lý do thất bại không lưu riêng mà suy ra từ cặp (trạng thái cũ, trạng thái mới): `subscribe_issued → failed` là `SUBSCRIBE_FAILED`, `publish_issued → failed` là `RECEIVE_PUBLISH_FAILED`, `preparing → aborted` là `CREATE_TEST_FAILED`, `publish_issued → aborted` là `MUTATE_FIELD_FAILED`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/realtime-beacon" title="Demo realtime-beacon" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/realtime-beacon" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/realtimeBeacon.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/realtimeBeacon.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng một kênh giả, thời gian thu nhỏ mười lần (chờ đăng ký 1 giây, chờ tin 2 giây, chờ gửi 1 giây rồi 0,5 giây). Để mặc định và bấm "Chạy kiểm tra": dòng thời gian đi qua chín bước tới `finish`, kết quả thành công, có độ trễ đăng ký và hai vòng gửi nhận. Kéo "Tin về sau" quá 2000 ms: hết giờ chờ tin, kết quả `RECEIVE_PUBLISH_FAILED`. Kéo "Xác nhận đăng ký" về "không bao giờ": `SUBSCRIBE_FAILED`. Bật "Gửi tin lỗi": `aborted`. Sau khi xong, bấm "Bắn một tin trễ" để thấy sự kiện không hợp lệ bị ghi lại thay vì ném lỗi.

## Facebook làm thế nào?

### Ba phần: runner, trạng thái, bài test

- `FleetBeaconRunner` giữ trạng thái hiện tại, các hẹn giờ và số lần đã gửi.
- `FleetBeaconStates` là mười lớp trạng thái.
- `FleetBeaconTestBase` / `FleetBeaconTestSubscription` là phần nói chuyện với mạng: đăng ký, gửi, dọn dẹp. `FleetBeaconSubscriptionNetwork` gọi Relay: `requestSubscription` với `{ input: { test_id } }`, `commitMutation` cho publish và một mutation nữa để ghi log.

### Mỗi sự kiện trả về trạng thái và việc cần làm

```js
// FleetBeaconStates (rút gọn, đổi tên lớp)
class State {
  getName() { return "initial"; }
  subscribeIssued() { throw new Error("Invalid transition"); }
  payloadReceived() { throw new Error("Invalid transition"); }
  payloadTimeout()  { throw new Error("Invalid transition"); }
  // ... mười một sự kiện, sự kiện nào cũng ném
}

class PublishIssued extends State {
  getName() { return "publish_issued"; }
  payloadReceived() {
    var runner = this.getFleetBeaconRunner();
    return runner.isLastPayload()
      ? { newState: new Succeed(runner), action: () => runner.cleanUpFleetBeacon() }
      : { newState: new WaitingToPublish(runner), action: () => runner.waitForNextPublish() };
  }
  publishFailed()  { return { newState: new Aborted(...), action: () => runner.cleanUpFleetBeacon() }; }
  payloadTimeout() { return { newState: new Failed(...),  action: () => runner.cleanUpFleetBeacon() }; }
}
```

### Runner: đổi trạng thái trước, làm sau

```js
// FleetBeaconRunner (rút gọn)
transit(getStep) {
  var step = getStep();          // gọi sự kiện trên trạng thái hiện tại
  var old = this.state;
  this.state = step.newState;
  this.test.onFleetBeaconStateTransition(old, this.state);   // báo listener
  step.action();
}

onPayloadReceived() {
  clearTimeout(this.payloadTimer);
  this.transit(() => this.state.payloadReceived());
}

waitForNextPublish() {
  var wait = this.test.publishWaitIntervalsMS()[this.publishTimes];
  this.publishTimes += 1;
  wait === 0 ? this.onWaitElapsed() : setTimeout(() => this.onWaitElapsed(), wait);
}

isLastPayload() { return this.publishTimes >= this.test.publishWaitIntervalsMS().length; }
```

Cấu hình mặc định nằm ở `FleetBeaconTestBase`: chờ đăng ký `1e4` ms, chờ tin `2e4` ms, khoảng chờ trước mỗi lần gửi `[1e4, 5e3]`. Hành động của `waiting_to_publish` là gọi `publish()` rồi `startPayloadTimer()`.

### Bài test cụ thể

```js
// FleetBeaconTestSubscription (rút gọn)
subscribe() {
  this.disposable = this.network.subscribe(this.testId, {
    onNext: () => this.onPayloadReceived(),
    onError: () => {},
  });
  this.onSubscribe();            // gọi ngay sau lệnh đăng ký
}
publish() {
  this.network.publish(this.testId).catch(() => this.onPublishFailed());
}
cleanUpFleetBeacon() {}          // không làm gì
onFleetBeaconStateTransition(old, next) {
  super.onFleetBeaconStateTransition(old, next);
  if (next.getName() === "finish") { this.onFinish(); this.disposable?.dispose(); }
}
```

`onSubscribe` được gọi ngay sau khi `requestSubscription` trả về, không chờ máy chủ xác nhận. Vì thế hẹn giờ đăng ký bị huỷ gần như lập tức, và "độ trễ đăng ký" trong log đo thời gian từ `before_subscribe` tới đó, không phải độ trễ mạng. `onError` bị bỏ trống.

### Bộ ghi log là một listener

`FleetBeaconTestSubscriptionLogger` nghe mọi lần chuyển trạng thái. Vào `preparing` thì bắt đầu bấm giờ cả lượt; vào `publish_issued` thì đếm lần gửi và bấm giờ vòng; từ `publish_issued` về `waiting_to_publish` hay sang `succeed` thì ghi một vòng. Vào trạng thái kết thúc thì suy lý do từ trạng thái cũ và gửi một mutation log với `test_result` (`SUCCESS`, `FAILURE`, `ABORT`), `failure_reason`, `subscribe_latency_ms`, `publish_latency_ms` (trung bình các vòng), `test_duration_ms`. Khi mutation log xong (thành công hay lỗi), nó gọi lại để runner nhận `cleanUpFinish` và sang `finish`.

## Bên trong: vì sao trả "việc cần làm" thay vì làm luôn

Thiết kế `{ newState, action }` tách hai câu hỏi: "sự kiện này đưa tới đâu?" và "tới đó rồi thì làm gì?". Hệ quả quan trọng là thứ tự: runner gán trạng thái mới **trước** khi chạy `action`. Nếu `action` gây ra một sự kiện ngay lập tức (đồng bộ), sự kiện đó gặp trạng thái mới, đúng như mong muốn.

Ví dụ rõ nhất là `waitForNextPublish` với khoảng chờ 0: nó gọi ngay `onWaitElapsed`, tức là phát sự kiện `waitForPublishTimeout` khi runner đang ở giữa một lần chuyển. Vì trạng thái đã là `waiting_to_publish`, sự kiện được nhận. Nếu làm theo thứ tự ngược (làm rồi mới đổi), sự kiện sẽ rơi vào trạng thái cũ và ném `"Invalid transition"`.

Listener được báo giữa hai bước. Bộ ghi log thấy `publish_issued` trước khi `publish()` được gọi, nên mốc thời gian vòng bắt đầu sớm hơn lệnh gửi một chút, không bao giờ muộn hơn.

Lớp gốc ném lỗi cho mọi sự kiện là cách "từ chối mặc định": thêm một sự kiện mới vào lớp gốc thì mọi trạng thái cũ đều từ chối nó, không có cạnh ngầm nào được tạo ra. Cái giá là sự kiện mạng đến muộn. Tôi suy luận từ code (không thấy trong log thật): sau khi `payloadTimeout` đưa máy sang `failed`, subscription vẫn còn sống cho tới `finish`, vì việc dọn dẹp chờ mutation log. Nếu tin cuối cùng cũng về trong khoảng đó, `onNext` gọi `payloadReceived` trên `failed`, và lỗi bị ném bên trong callback của Relay.

## Viết lại

::: spoiler `src/lib/realtimeBeacon.ts`: bảng chuyển trạng thái, đầu dò, kênh giả lập

```ts /**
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
```

:::

## Đi qua code

- **`transition(state, event, isLastPayload)`** là một hàm thuần thay cho mười lớp. Nó trả `{ next, action }` hoặc `null`. Hàm thuần thì test được cả bảng mà không cần hẹn giờ.
- **`Action`** là một chuỗi (`'runTest'`, `'publishAndStartPayloadTimer'`...) thay cho closure. `Beacon.run` thực thi nó. Tách như vậy để bảng không phụ thuộc vào đối tượng runner.
- **`fire(event)`** giữ thứ tự của bản gốc: `move` (đổi trạng thái, ghi lại, báo `onChange`) rồi mới `run`. Sự kiện không hợp lệ không ném lỗi mà đẩy vào `report.late` và trả `false`.
- **`outcomeOf(from, to)`** là bộ ghi log rút gọn. Tôi đổi `MUTATE_FIELD_FAILED` thành `PUBLISH_FAILED` cho dễ hiểu; tên gốc cho thấy "publish" là một mutation GraphQL đổi một trường, và điều đó khớp với `FleetBeaconSubscriptionNetwork`.
- **Ack thật.** `Transport.subscribe` nhận `onAck`, và hẹn giờ đăng ký chỉ bị huỷ khi kênh báo đã đăng ký xong. Bản gốc gọi `onSubscribe` ngay sau lệnh đăng ký; muốn đo độ trễ đăng ký thật thì cần tín hiệu từ máy chủ.
- **Hẹn giờ chờ tin đặt trước khi gửi.** Bản gốc gọi `publish()` rồi mới `startPayloadTimer()`. Với Relay thì không sao, vì tin luôn về sau. Với một kênh trả tin đồng bộ (test, kênh giả), tin có thể về trong lúc `publish()` đang chạy, huỷ một hẹn giờ chưa tồn tại, rồi hẹn giờ được đặt sau và bắn nhầm. Đặt trước thì không có khe đó.
- **Dọn dẹp ở `finish`.** `move` gọi `unsubscribe` khi vào `finish`, giống bản gốc dispose subscription ở đó.
- **`fakeTransport`** cho độ trễ xác nhận, độ trễ tin, tỉ lệ rớt, lỗi tạo chủ đề và lỗi gửi. Nó nhận `Clock` để test chạy bằng đồng hồ giả.

## Tại sao không làm cách khác?

**Ping/pong trên socket.** Chỉ chứng minh socket còn sống. Tin realtime đi qua nhiều tầng: subscription được đăng ký đúng chưa, máy chủ có định tuyến tin của người này không, client có xử lý `onNext` không. Beacon đi qua đủ các tầng đó vì nó dùng đúng đường của tin thật.

**Một hàm async tuần tự.** `await subscribe(); await sleep(10000); await publish(); await waitPayload(20000)` ngắn hơn nhiều. Nhưng hẹn giờ, huỷ, và sự kiện đến sai lúc làm hàm async rối nhanh: tin về trước khi `await` bắt đầu chờ thì sao, hết giờ rồi tin mới về thì sao. Máy trạng thái bắt bạn trả lời từng trường hợp.

**Cờ boolean (`isSubscribed`, `isWaiting`...).** Mười trạng thái từ năm cờ là 32 tổ hợp, phần lớn vô nghĩa. Một biến trạng thái chỉ có mười giá trị hợp lệ.

**XState hay thư viện máy trạng thái.** Tốt cho máy lớn và có trình vẽ. Máy này nhỏ, một hàm `switch` đủ đọc, không thêm phụ thuộc.

## Edge case và cạm bẫy

- **Sự kiện tới muộn.** Đã nói ở trên. Bản viết lại ghi lại và bỏ qua; nếu bạn giữ cách ném lỗi, bọc callback mạng để lỗi không lọt ra ngoài.
- **Hẹn giờ chờ gửi không huỷ được.** `waitForNextPublish` đặt `setTimeout` mà không giữ id. Nếu máy bị dừng giữa chừng, hẹn giờ vẫn bắn và gặp một trạng thái không nhận nó. Bản viết lại ghi vào `late`.
- **Trung bình khi không có vòng nào.** Logger chia tổng cho số vòng; không vòng nào thì ra `NaN`. Ghi `null` hoặc bỏ trường khi số vòng là 0.
- **Mỗi đầu dò chạy một lần.** Bản viết lại ném lỗi nếu gọi `start()` hai lần. Bản gốc tạo `test_id` mới trong `cleanPreviousFleetBeaconResult`.
- **Chủ đề phải mới.** Dùng uuid để tin cũ của lượt trước không bị nhầm là tin của lượt này.
- **Đừng chạy thường xuyên.** Mỗi lượt là một subscription, hai mutation và một mutation log trên máy chủ. Bật khi người dùng báo lỗi, hoặc lấy mẫu một phần nhỏ phiên.

## Dùng trong dự án

Bất kỳ kênh nào có cả chiều gửi và chiều nhận đều kiểm tra được kiểu này: WebSocket, Server-Sent Events kèm một API gửi, Firebase, Supabase Realtime.

```ts
import { Beacon, type Transport } from './realtimeBeacon';

function socketTransport(ws: WebSocket): Transport {
  const subs = new Map<string, { onAck(): void; onPayload(): void }>();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'subscribed') subs.get(msg.topic)?.onAck();
    if (msg.type === 'beacon') subs.get(msg.topic)?.onPayload();
  });
  return {
    prepare: async () => {},
    subscribe(topic, h) {
      subs.set(topic, h);
      ws.send(JSON.stringify({ type: 'subscribe', topic }));
      return () => { subs.delete(topic); ws.send(JSON.stringify({ type: 'unsubscribe', topic })); };
    },
    publish: (topic) => fetch('/api/beacon', { method: 'POST', body: JSON.stringify({ topic }) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
    }),
  };
}

// Khi người dùng bấm "Báo lỗi tin nhắn chậm"
const beacon = new Beacon(socketTransport(ws), {
  onChange: (_, report) => {
    if (report.outcome) navigator.sendBeacon('/log/realtime-check', JSON.stringify(report));
  },
});
beacon.start();
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { Beacon, fakeTransport, transition, type Clock } from './realtimeBeacon';

function fakeClock() {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock & { advance(ms: number): Promise<void> } = {
    now: () => now,
    setTimeout: (fn, ms) => (timers.set(++id, { at: now + ms, fn }), id),
    clearTimeout: (x) => void timers.delete(x as number),
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await Promise.resolve();
        await Promise.resolve();
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    },
  };
  return clock;
}

describe('realtimeBeacon', () => {
  it('bảng chuyển trạng thái từ chối sự kiện lạ', () => {
    expect(transition('finish', 'payloadReceived', true)).toBeNull();
    expect(transition('publish_issued', 'payloadReceived', false)).toEqual({ next: 'waiting_to_publish', action: 'waitForNextPublish' });
    expect(transition('publish_issued', 'payloadReceived', true)).toEqual({ next: 'succeed', action: 'cleanup' });
  });

  it('thành công: hai vòng gửi nhận', async () => {
    const clock = fakeClock();
    const b = new Beacon(fakeTransport(clock, { ackDelayMs: 120, deliveryDelayMs: 300 }), { clock });
    b.start();
    await clock.advance(60_000);
    expect(b.state).toBe('finish');
    expect(b.report.outcome).toEqual({ kind: 'success' });
    expect(b.report.subscribeLatencyMs).toBe(120);
    expect(b.report.roundTripsMs).toEqual([300, 300]);
  });

  it('tin về quá muộn: RECEIVE_PUBLISH_FAILED, sự kiện sau đó bị ghi lại', async () => {
    const clock = fakeClock();
    const b = new Beacon(fakeTransport(clock, { deliveryDelayMs: 25_000 }), { clock });
    b.start();
    await clock.advance(120_000);
    expect(b.report.outcome).toEqual({ kind: 'failure', reason: 'RECEIVE_PUBLISH_FAILED' });
    expect(b.fire('payloadReceived')).toBe(false);
    expect(b.report.late).toHaveLength(1);
  });

  it('không xác nhận đăng ký, tạo chủ đề lỗi, gửi lỗi', async () => {
    for (const [opts, outcome] of [
      [{ ackDelayMs: -1 }, { kind: 'failure', reason: 'SUBSCRIBE_FAILED' }],
      [{ prepareFails: true }, { kind: 'aborted', reason: 'CREATE_TEST_FAILED' }],
      [{ publishFails: true }, { kind: 'aborted', reason: 'PUBLISH_FAILED' }],
    ] as const) {
      const clock = fakeClock();
      const b = new Beacon(fakeTransport(clock, opts), { clock });
      b.start();
      await clock.advance(60_000);
      expect(b.report.outcome).toEqual(outcome);
      expect(b.state).toBe('finish');
    }
  });
});
```

:::

## So với thư viện và chuẩn web

- **XState, Robot.** Máy trạng thái có khai báo, hành động gắn vào cạnh (`actions`) và chạy sau khi chuyển, cùng ý với `{ newState, action }`.
- **Synthetic monitoring (Checkly, Datadog Synthetics).** Chạy kịch bản từ máy chủ ở nhiều vùng. Beacon chạy trong trình duyệt của chính người dùng gặp lỗi, nên thấy cả mạng và extension của họ.
- **WebSocket ping/pong (RFC 6455), heartbeat của MQTT.** Kiểm tra kết nối, không kiểm tra định tuyến tin.
- **`AbortSignal.timeout`.** Gọn cho một yêu cầu có hạn chót; không thay được máy có nhiều hẹn giờ lồng nhau.
- Trong series: [#48 snapshot + push và watchdog](/blogs/facebook-realtime-publish-snapshot), [#22 MQTT trong trình duyệt](/blogs/facebook-mqtt-in-browser), [#154 nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt), [#162 handle đăng ký trả ngay](/blogs/facebook-deferred-subscription-handle).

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
- **#195 Máy trạng thái đo độ trễ realtime** (bài này)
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




