---
title: 'Học từ Telegram #33: Tải song song bao nhiêu là vừa?'
description: 'Telegram Desktop không chọn con số cố định mà tự dò: nhanh thì nới, chậm thì bớt, và nhớ lần thất bại để thử lại thưa dần. Viết lại bằng TypeScript, có mô phỏng.'
date: '2027-01-01T08:16'
series: telegram
seriesOrder: 33
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-adaptive-download.png
tags: ['telegram', 'network', 'performance', 'download', 'algorithm']
---

Tải một file lớn thành nhiều phần song song thì câu hỏi đầu tiên luôn là: mấy phần cùng lúc? Chọn 4 thì mạng khoẻ bị bỏ phí. Chọn 32 thì mạng yếu bị nghẽn, và tệ hơn, tấm ảnh người dùng vừa bấm phải xếp sau 32 phần của một video đang tải nền.

Không có con số nào đúng cho mọi mạng, nên Telegram Desktop không chọn. Nó bắt đầu rất dè dặt rồi **dò**. Code là C++, nhưng ý tưởng chuyển sang JavaScript nguyên vẹn. Bài này rời Web A một chút để sang [`download_manager_mtproto.cpp`](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/storage/download_manager_mtproto.cpp#L22-L36).

> [!TIP]
> **Tóm tắt**
> - Bắt đầu với 1 kết nối, 4 phần chờ. Tối đa 8 kết nối, mỗi kết nối 16 phần.
> - Chỉ nới hạn mức khi **đã dùng hết** nó mà vẫn nhanh. Dùng nửa chừng mà nhanh thì chưa chứng minh được gì.
> - Một phần mất từ 8 giây trở lên là tín hiệu xấu. Bốn tín hiệu thì bớt một kết nối.
> - **Nhớ lần thất bại**: kết nối từng bị bớt nhiều lần thì phải chờ lâu hơn mới được thử lại.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-adaptive-download" title="Demo tg-adaptive-download" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-adaptive-download" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgAdaptiveDownload.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgAdaptiveDownload.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là mô phỏng, chạy một phút ảo trên cùng một mạng với ba cách. Ở mạng nhanh, cách tự dò tải được hơn gấp đôi mức cố định 4 phần. Ở mạng chậm, mức cố định 32 phần khiến mỗi phần chờ rất lâu, còn cách tự dò giữ hàng chờ ngắn hơn nhiều. Chọn **Đang nhanh thì yếu đi** để thấy cả điểm yếu của nó, nói ở dưới.

## Telegram làm thế nào?

### Nới hai chiều

[`requestSucceeded`](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/storage/download_manager_mtproto.cpp#L231-L298) xử lý một phần tải xong. Có hai nút để vặn:

1. **Hạn mức của từng kết nối.** Nếu lúc gửi phần này kết nối đang đầy, tăng thêm một phần, tối đa 16.
2. **Số kết nối.** Khi **mọi** kết nối đều thành công ít nhất 3 lần, mở thêm một. Mọi kết nối, không phải trung bình: một kết nối ì ạch là đủ để chưa mở thêm.

Trước khi mở thêm còn một bước: nếu đang có tín hiệu xấu ghi sổ thì xoá bớt một tín hiệu thay vì mở kết nối. Phải "trả nợ" trước.

### Bỏ qua tin cũ

```cpp
const auto overloaded = (timeAtRequestStart <= dc.lastSessionRemove)
    || (amountAtRequestStart > data.maxWaitedAmount);
```

Phần được gửi **trước** lần bớt kết nối gần nhất thì kết quả của nó, tốt hay xấu, không được tính. Nó phản ánh tình hình cũ. Thiếu dòng này, một loạt phần chậm còn sót lại sẽ kéo sập luôn cấu hình mới vừa được chọn.

### Nhớ lâu hơn sau mỗi lần ngã

[`removeSession`](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/storage/download_manager_mtproto.cpp#L337-L352) ghi lại mình vừa ngã ở mức nào. Ngã lại đúng mức đó thì số lần tăng lên; ngã ở mức khác thì đếm lại từ 1. Muốn mở lại phải chờ `số lần × 8 giây` và `số lần × 3` lượt thành công. Mạng chỉ chịu được 5 kết nối thì những lần thử kết nối thứ 6 sẽ thưa dần.

### Và ưu tiên

[`trySendNextPart`](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/storage/download_manager_mtproto.cpp#L199-L204) có một luật đơn giản mà hiệu quả: khi còn dữ liệu đang chờ, chỉ việc ở mức ưu tiên cao nhất được gửi thêm. Việc nền chỉ chen vào khi đường đã trống.

## Cơ chế: hàng chờ dài không làm mạng nhanh hơn

Băng thông quyết định mỗi giây nhận được bao nhiêu. Số phần đang chờ quyết định một phần **mới xin** phải đợi bao lâu. Khi đường đã đầy, thêm phần chờ chỉ tăng vế sau:

> thời gian chờ ≈ dữ liệu đang chờ ÷ băng thông

Với mạng 60 KB/s và 32 phần 128 KB, con số đó là khoảng 70 giây. Mạng 4 MB/s thì cùng hàng chờ đó chỉ mất 1 giây.

Bộ dò của Telegram **không** dừng đúng ở điểm đường vừa đầy. Nó nới tiếp cho tới khi chạm trần, hoặc tới khi một phần mất quá 8 giây. Trong demo ở mạng nhanh, nó lên tới 8 kết nối và mỗi phần chờ hơn 3 giây, lâu hơn cả mức cố định 32 phần. Với file lớn tải nền thì không sao, vì chỉ tổng tốc độ là quan trọng. Với ảnh người dùng vừa bấm thì phải nhờ tới hàng đợi ưu tiên. Muốn hàng chờ ngắn hơn thì hạ ngưỡng 8 giây xuống.

## Viết lại

```ts title=src/lib/tgAdaptiveDownload.ts
export class AdaptiveBalancer {
  private options: Required<AdaptiveOptions>;
  private sessions: Session[];
  private slowCount = 0;
  private removals = 0;
  private removedSize = 0;
  private lastRemovalAt = -Infinity;

  constructor(options: AdaptiveOptions = {}) {
    this.options = {
      partSize: 128 * 1024,
      startParts: 4,
      maxParts: 16,
      maxSessions: 8,
      successesToGrow: 3,
      slowToShrink: 4,
      slowMs: 8000,
      retryDelayMs: 8000,
      ...options,
    };
    this.sessions = [this.newSession()];
  }

  /** Xin gửi một phần. Trả về undefined nếu mọi kết nối đã đầy. */
  acquire(now: number): Ticket | undefined {
    const { partSize } = this.options;
    let best = -1;
    this.sessions.forEach((session, index) => {
      if (session.requested + partSize > session.limit) return;
      if (best < 0 || session.requested < this.sessions[best].requested) best = index;
    });
    if (best < 0) return undefined;
    const session = this.sessions[best];
    session.requested += partSize;
    return { session: best, requestedAtStart: session.requested, startedAt: now };
  }

  /** Một phần đã tải xong. */
  done(ticket: Ticket, now: number) {
    const session = this.sessions[ticket.session];
    if (!session) return; // kết nối này đã bị bớt trong lúc chờ
    session.requested = Math.max(0, session.requested - this.options.partSize);
    // phần gửi trước lần bớt gần nhất nói về tình hình cũ, không tính
    if (ticket.startedAt <= this.lastRemovalAt) return;
    if (now - ticket.startedAt >= this.options.slowMs) {
      this.noteSlow(now);
      return;
    }

    const maxLimit = this.options.maxParts * this.options.partSize;
    // chỉ nới khi đã thật sự dùng hết hạn mức: dùng nửa chừng mà nhanh thì chưa chứng minh được gì
    if (ticket.requestedAtStart === session.limit) {
      session.limit = Math.min(session.limit + this.options.partSize, maxLimit);
    }

    session.successes++;
    const needed = (this.removals + 1) * this.options.successesToGrow;
    if (this.sessions.some((item) => item.successes < needed)) return;
    for (const item of this.sessions) item.successes = 0;
    if (this.slowCount > 0) {
      this.slowCount--; // xoá bớt lần chậm đã ghi, rồi mới nghĩ tới chuyện thêm
      return;
    }
    if (this.sessions.length >= this.options.maxSessions) return;
    if (now < this.lastRemovalAt + (this.removals + 1) * this.options.retryDelayMs) return;
    this.sessions.push(this.newSession());
  }

  private noteSlow(now: number) {
    for (const item of this.sessions) item.successes = 0;
    if (this.sessions.length === 1 || ++this.slowCount < this.options.slowToShrink) return;

    this.slowCount = 0;
    this.sessions.pop();
    // lại vấp đúng ở mức cũ thì tăng bậc phạt, vấp ở mức khác thì bắt đầu lại
    this.removals = this.removedSize === this.sessions.length ? this.removals + 1 : 1;
    this.removedSize = this.sessions.length;
    this.lastRemovalAt = now;
  }

  stats() {
    return {
      sessions: this.sessions.length,
      requested: this.sessions.reduce((sum, item) => sum + item.requested, 0),
      limit: this.sessions.reduce((sum, item) => sum + item.limit, 0),
      removals: this.removals,
    };
  }

  private newSession(): Session {
    return { requested: 0, limit: this.options.startParts * this.options.partSize, successes: 0 };
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgAdaptiveDownload.ts

```ts title=src/lib/tgAdaptiveDownload.ts
/**
 * Tự dò số kết nối và lượng dữ liệu chờ khi tải nhiều phần, theo ý tưởng của bộ tải trong Telegram Desktop
 * (storage/download_manager_mtproto.cpp). Viết lại từ đầu bằng TypeScript, rút gọn còn một máy chủ.
 *
 * Nới từ từ khi mọi thứ trôi chảy, bớt một kết nối khi quá chậm nhiều lần, và NHỚ là đã từng phải bớt:
 * càng bị bớt nhiều thì càng lâu mới được thử lại.
 */
export interface AdaptiveOptions {
  partSize?: number;
  /** mỗi kết nối bắt đầu với chừng này phần chờ, và nới tối đa tới đâu */
  startParts?: number;
  maxParts?: number;
  maxSessions?: number;
  /** số lần thành công của MỌI kết nối trước khi thử thêm một kết nối */
  successesToGrow?: number;
  /** mấy lần quá chậm thì bớt một kết nối */
  slowToShrink?: number;
  /** một phần tải lâu hơn mức này là quá chậm, dù cuối cùng vẫn tới */
  slowMs?: number;
  /** chờ tối thiểu sau khi bớt kết nối, nhân với số lần đã bớt */
  retryDelayMs?: number;
}

interface Session {
  requested: number;
  limit: number;
  successes: number;
}

export interface Ticket {
  session: number;
  requestedAtStart: number;
  startedAt: number;
}

export class AdaptiveBalancer {
  private options: Required<AdaptiveOptions>;
  private sessions: Session[];
  private slowCount = 0;
  private removals = 0;
  private removedSize = 0;
  private lastRemovalAt = -Infinity;

  constructor(options: AdaptiveOptions = {}) {
    this.options = {
      partSize: 128 * 1024,
      startParts: 4,
      maxParts: 16,
      maxSessions: 8,
      successesToGrow: 3,
      slowToShrink: 4,
      slowMs: 8000,
      retryDelayMs: 8000,
      ...options,
    };
    this.sessions = [this.newSession()];
  }

  /** Xin gửi một phần. Trả về undefined nếu mọi kết nối đã đầy. */
  acquire(now: number): Ticket | undefined {
    const { partSize } = this.options;
    let best = -1;
    this.sessions.forEach((session, index) => {
      if (session.requested + partSize > session.limit) return;
      if (best < 0 || session.requested < this.sessions[best].requested) best = index;
    });
    if (best < 0) return undefined;
    const session = this.sessions[best];
    session.requested += partSize;
    return { session: best, requestedAtStart: session.requested, startedAt: now };
  }

  /** Một phần đã tải xong. */
  done(ticket: Ticket, now: number) {
    const session = this.sessions[ticket.session];
    if (!session) return; // kết nối này đã bị bớt trong lúc chờ
    session.requested = Math.max(0, session.requested - this.options.partSize);
    // phần gửi trước lần bớt gần nhất nói về tình hình cũ, không tính
    if (ticket.startedAt <= this.lastRemovalAt) return;
    if (now - ticket.startedAt >= this.options.slowMs) {
      this.noteSlow(now);
      return;
    }

    const maxLimit = this.options.maxParts * this.options.partSize;
    // chỉ nới khi đã thật sự dùng hết hạn mức: dùng nửa chừng mà nhanh thì chưa chứng minh được gì
    if (ticket.requestedAtStart === session.limit) {
      session.limit = Math.min(session.limit + this.options.partSize, maxLimit);
    }

    session.successes++;
    const needed = (this.removals + 1) * this.options.successesToGrow;
    if (this.sessions.some((item) => item.successes < needed)) return;
    for (const item of this.sessions) item.successes = 0;
    if (this.slowCount > 0) {
      this.slowCount--; // xoá bớt lần chậm đã ghi, rồi mới nghĩ tới chuyện thêm
      return;
    }
    if (this.sessions.length >= this.options.maxSessions) return;
    if (now < this.lastRemovalAt + (this.removals + 1) * this.options.retryDelayMs) return;
    this.sessions.push(this.newSession());
  }

  private noteSlow(now: number) {
    for (const item of this.sessions) item.successes = 0;
    if (this.sessions.length === 1 || ++this.slowCount < this.options.slowToShrink) return;

    this.slowCount = 0;
    this.sessions.pop();
    // lại vấp đúng ở mức cũ thì tăng bậc phạt, vấp ở mức khác thì bắt đầu lại
    this.removals = this.removedSize === this.sessions.length ? this.removals + 1 : 1;
    this.removedSize = this.sessions.length;
    this.lastRemovalAt = now;
  }

  stats() {
    return {
      sessions: this.sessions.length,
      requested: this.sessions.reduce((sum, item) => sum + item.requested, 0),
      limit: this.sessions.reduce((sum, item) => sum + item.limit, 0),
      removals: this.removals,
    };
  }

  private newSession(): Session {
    return { requested: 0, limit: this.options.startParts * this.options.partSize, successes: 0 };
  }
}

// ---------------------------------------------------------------- Mạng giả lập cho demo và test

export interface NetworkModel {
  /** byte mỗi mili giây */
  bandwidth: number;
  latencyMs: number;
  /** mỗi kết nối một mình không vượt được mức này (giới hạn phía server) */
  perSession: number;
}

export interface SimPoint {
  time: number;
  sessions: number;
  limit: number;
  /** byte mỗi mili giây */
  throughput: number;
}

type Strategy = Pick<AdaptiveBalancer, 'acquire' | 'done' | 'stats'>;

/**
 * Mô phỏng theo bước 20ms: các phần đang tải chia nhau băng thông. Cùng một mạng, đổi chiến lược để so.
 * `averageWaitMs` là thời gian trung bình từ lúc xin tới lúc có một phần: file người dùng vừa bấm phải chờ chừng đó.
 */
export function simulateDownload(
  strategy: Strategy,
  network: (time: number) => NetworkModel,
  durationMs: number,
  { partSize = 128 * 1024, sampleMs = 500 } = {},
) {
  const STEP = 20;
  const active: { ticket: Ticket; left: number; readyAt: number }[] = [];
  const points: SimPoint[] = [];
  let received = 0;
  let waited = 0;
  let sampleBytes = 0;
  for (let time = 0; time < durationMs; time += STEP) {
    const model = network(time);
    for (let ticket = strategy.acquire(time); ticket; ticket = strategy.acquire(time)) {
      active.push({ ticket, left: partSize, readyAt: time + model.latencyMs });
    }
    const flowing = active.filter((item) => item.readyAt <= time);
    const perSession = new Map<number, number>();
    for (const { ticket } of flowing) perSession.set(ticket.session, (perSession.get(ticket.session) ?? 0) + 1);
    for (const item of flowing) {
      const fair = model.bandwidth / flowing.length;
      const capped = model.perSession / (perSession.get(item.ticket.session) ?? 1);
      item.left -= Math.min(fair, capped) * STEP;
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const item = active[i];
      if (item.left > 0) continue;
      active.splice(i, 1);
      received += partSize;
      sampleBytes += partSize;
      waited += time - item.ticket.startedAt;
      strategy.done(item.ticket, time);
    }
    if ((time + STEP) % sampleMs === 0) {
      const { sessions, limit } = strategy.stats();
      points.push({ time: time + STEP, sessions, limit, throughput: sampleBytes / sampleMs });
      sampleBytes = 0;
    }
  }
  const parts = received / partSize;
  return { points, received, averageWaitMs: parts ? waited / parts : 0 };
}

/** Hạn mức cố định, để so sánh. */
export function createFixedLimit(parallel: number, partSize = 128 * 1024): Strategy {
  let requested = 0;
  return {
    acquire(now) {
      if (requested >= parallel) return undefined;
      requested++;
      return { session: requested, requestedAtStart: 0, startedAt: now };
    },
    done: () => void requested--,
    stats: () => ({ sessions: 1, requested: requested * partSize, limit: parallel * partSize, removals: 0 }),
  };
}
```

:::

## Đi qua code

- **`acquire` chọn kết nối ít việc nhất**, và trả về một tấm vé ghi lại tình trạng lúc gửi. Vé là thứ giúp phán xét đúng khi phần đó xong.
- **`requestedAtStart === session.limit`**: điều kiện "đã dùng hết" nằm gọn trong một phép so.
- **`removedSize === this.sessions.length`** sau khi `pop()`: vấp đúng ở mức cũ thì tăng bậc phạt.

**Khác bản gốc:** một máy chủ thay vì nhiều trung tâm dữ liệu, không có hàng đợi ưu tiên, và không có phần đóng kết nối khi rảnh.

## Edge case và cạm bẫy

- **Hạn mức từng kết nối không bao giờ giảm.** Trong phần code đã đọc, `maxWaitedAmount` chỉ tăng. Mạng đang nhanh mà yếu hẳn đi thì hàng chờ vẫn dài, và bộ dò chỉ gỡ từng kết nối một, mỗi lần phải đợi bốn tín hiệu chậm. Demo ở chế độ thứ ba cho thấy điều đó: hết một phút nó mới bớt được ít kết nối. Nếu app của bạn hay chạy trên mạng di động, hãy cho hạn mức giảm theo, chẳng hạn giảm một nửa khi có tín hiệu xấu.
- **Trình duyệt có giới hạn riêng.** HTTP/1.1 chỉ cho khoảng 6 kết nối mỗi tên miền. Với HTTP/2 và HTTP/3 thì mọi request đi chung một kết nối, nên phần "số kết nối" mất ý nghĩa và chỉ còn "số phần chờ".
- **File nhỏ thì đừng dò.** Chưa kịp học được gì thì đã tải xong.
- **Dò riêng cho từng máy chủ.** CDN nhanh và API chậm không nên dùng chung một con số.

## Dùng trong dự án

Màn hình tải của game có vài chục texture và model là chỗ hợp nhất. Bọc `fetch` như sau:

```ts
const balancer = new AdaptiveBalancer({ maxSessions: 1, startParts: 4, maxParts: 12 });
async function load(url: string) {
  const ticket = await waitForSlot(balancer);
  const data = await (await fetch(url)).arrayBuffer();
  balancer.done(ticket, performance.now());
  return data;
}
```

Đặt `maxSessions: 1` nếu server dùng HTTP/2 trở lên. Cho model của màn đầu đi trước, màn sau tải nền.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgAdaptiveDownload.test.ts
import { describe, expect, it } from 'vitest';
import { AdaptiveBalancer, createFixedLimit, simulateDownload, type NetworkModel } from './tgAdaptiveDownload';

const fast: NetworkModel = { bandwidth: 4000, latencyMs: 200, perSession: 800 };
const slow: NetworkModel = { bandwidth: 60, latencyMs: 300, perSession: 800 };

describe('adaptive download', () => {
  it('mạng nhanh: tự mở thêm kết nối và bỏ xa hạn mức nhỏ cố định', () => {
    const adaptive = simulateDownload(new AdaptiveBalancer(), () => fast, 20_000);
    const fixed = simulateDownload(createFixedLimit(4), () => fast, 20_000);
    expect(adaptive.points[adaptive.points.length - 1].sessions).toBe(8);
    expect(adaptive.received).toBeGreaterThan(fixed.received * 1.5);
  });

  it('mạng chậm: giữ hàng chờ ngắn, nên file vừa bấm tới sớm hơn hẳn', () => {
    const adaptive = simulateDownload(new AdaptiveBalancer(), () => slow, 120_000);
    const greedy = simulateDownload(createFixedLimit(32), () => slow, 120_000);
    expect(adaptive.points[adaptive.points.length - 1].sessions).toBe(1);
    expect(adaptive.averageWaitMs).toBeLessThan(greedy.averageWaitMs / 4);
  });

  it('chỉ nới hạn mức khi đã dùng hết', () => {
    const balancer = new AdaptiveBalancer({ partSize: 1, startParts: 2, maxParts: 3 });
    const first = balancer.acquire(0);
    if (!first) throw new Error('phải xin được');
    balancer.done(first, 10); // mới dùng 1 trên 2
    expect(balancer.stats().limit).toBe(2);
    const [, second] = [balancer.acquire(20), balancer.acquire(20)];
    if (!second) throw new Error('phải xin được');
    balancer.done(second, 30);
    expect(balancer.stats().limit).toBe(3);
  });
  it('mạng yếu đi giữa chừng: bớt kết nối, và lần sau thêm lại chậm hơn', () => {
    const balancer = new AdaptiveBalancer();
    const result = simulateDownload(balancer, (time) => (time < 15_000 ? fast : slow), 120_000);
    const peak = Math.max(...result.points.map((point) => point.sessions));
    expect(balancer.stats().sessions).toBeLessThan(peak);
    expect(balancer.stats().removals).toBeGreaterThan(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **TCP** vốn đã tự dò bên dưới (tăng dần, mất gói thì giảm). Bộ dò ở tầng app không thay nó, chỉ quyết định **xếp bao nhiêu việc** lên trên.
- **Fetch Priority** (`fetch(url, { priority: 'low' })`) nói cho trình duyệt biết việc nào quan trọng. Dễ dùng hơn nhiều, nên thử trước.
- **`navigator.connection.downlink`** cho một con số ước lượng có sẵn, nhưng không phải trình duyệt nào cũng có, và nó nói về quá khứ.

## Nguồn

Đọc từ [Telegram Desktop](https://github.com/telegramdesktop/tdesktop/tree/2955f0e9e3), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- **#33 Tự dò số phần tải song song** (bài này)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
