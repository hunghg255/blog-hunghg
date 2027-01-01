---
title: 'Học từ Telegram #36: Hạn mức CPU cho code không đáng tin'
description: 'Widget chạy trong tin nhắn được 300ms CPU mỗi giây: cửa sổ trượt chia mười ô, tiêu quá thì ghi nợ, còn thao tác của người dùng luôn được chạy.'
date: '2027-01-01T08:22'
series: telegram
seriesOrder: 36
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-cpu-budget.png
tags: ['telegram', 'performance', 'sandbox', 'scheduler', 'algorithm']
---

Mã nguồn mới của Telegram có một loại tin nhắn mang theo **widget chạy JavaScript**. Tức là code của người lạ chạy trên máy bạn, ngay trong lúc bạn cuộn chat. Chuyện nó không đọc được dữ liệu của bạn là một bài toán riêng. Bài này nói về câu hỏi còn lại: làm sao để nó **không ăn hết CPU**?

Cách dễ nghĩ nhất là đặt trần: chạy quá 100ms thì giết. Nhưng một phép tính 100ms trên máy bạn là 400ms trên điện thoại rẻ tiền, nên trần đó giết oan đúng những người có máy yếu. Telegram dùng cách khác, giống ngân sách chi tiêu hơn là giống án phạt.

> [!TIP]
> **Tóm tắt**
> - Mỗi widget có hạn mức: chừng này mili giây trong mỗi giây, tính trên **cửa sổ trượt** chia mười ô.
> - Hết hạn mức thì việc bị **hoãn** tới lúc có chỗ trống. Không bỏ việc, không giết widget.
> - Một lần chạy quá tay thì ghi **nợ**, trả dần ở các cửa sổ sau. Nợ có trần.
> - Việc do người dùng gây ra (bấm, gõ) **luôn được chạy**, kể cả khi đang nợ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-cpu-budget" title="Demo tg-cpu-budget" loading="lazy" style="height: 540px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-cpu-budget" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgCpuBudget.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgCpuBudget.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bỏ chọn **Có hạn mức**: widget chiếm quá nửa thời gian của luồng chính và ô vuông chạy giật. Chọn lại: widget chậm đi, trang dễ thở hơn. Kéo "Mỗi lượt tốn" lên 400ms để thấy nợ xuất hiện. Trong lúc widget bị hoãn, nút **Bấm vào widget** vẫn được xử lý, không phải chờ hết nợ.

## Telegram làm thế nào?

### Chính sách viết ở đầu file

[`cpu-budget.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/widget-sandbox/src/host/cpu-budget.ts#L1-L13) mở đầu bằng ba đoạn chữ, trước cả dòng code đầu tiên. Đoạn đáng nhớ nhất giải thích vì sao mỗi việc được nguyên phần thời gian của nó, dù hạn mức còn lại là bao nhiêu: cắt ngắn theo phần còn lại thì một widget chạy được trên máy nhanh sẽ bị chặn giữa chừng trên máy chậm.

(Bộ chạy này được Telegram Web A đưa vào từ repo `telegram-air/widget-sandbox`, ghi trong `NOTICE.md`. Comment nói cùng một luật được viết bằng bốn ngôn ngữ và kiểm bằng chung một bộ dữ liệu test.)

### Việc nào hoãn được

```ts
export const DEFERRABLE: ReadonlySet<string> = new Set(['lifecycle', 'scripts', 'timer', 'frame', /* … */]);
```

Ngoài danh sách đó là `boot`, `event` và `visibility`: khởi động, thao tác của người dùng, và báo ẩn hiện. Chúng luôn chạy. Widget ì ạch thì khó chịu, còn widget bấm không ăn thì người dùng tưởng là hỏng.

### Chạy lại lúc nào?

[`decide`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/widget-sandbox/src/host/cpu-budget.ts#L150-L163) trả về `retryAt` thay vì chỉ nói "không". Thời điểm đó là lúc **ô cũ nhất có tiêu** trôi khỏi cửa sổ, nên không cần hỏi đi hỏi lại.

### Chặn cả đường vòng

Widget hỏi kích thước phần tử thì trang chủ nhà phải tính layout. Widget tốn rất ít CPU, trang chủ tốn rất nhiều. [`queryLimitHit`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/widget-sandbox/src/host/cpu-budget.ts#L48-L61) giới hạn 128 câu hỏi layout trong một việc. Họ đếm **số câu** chứ không chỉ đo thời gian, và comment nói rõ lý do: cùng một widget phải dừng ở cùng một chỗ trên mọi thiết bị.

Bài học chung: khi đặt hạn mức, hãy tính cả phần việc mà bên kia bắt **bạn** làm.

## Cơ chế: cửa sổ trượt, và vì sao cần nợ

Chia 1 giây thành 10 ô, mỗi ô 100ms. Tổng đã tiêu là tổng của 10 ô gần nhất. Thời gian trôi thì ô cũ rơi ra.

```mermaid
flowchart LR
  T["Một việc tốn 500ms<br/>hạn mức 300ms"] --> W["300ms ghi vào cửa sổ"]
  T --> D["200ms ghi nợ"]
  W -->|"1 giây sau, ô cũ rơi ra"| F["300ms trống"]
  D -->|"chiếm trước"| F
  F --> R["Còn 100ms để dùng"]
```

Nếu không có nợ thì một việc 500ms chỉ bị tính 300ms, và widget nào chịu khó gộp việc thật to sẽ luôn được lợi. Có nợ thì tính về lâu dài ai cũng chỉ được đúng phần của mình.

## Viết lại

```ts title=src/lib/tgCpuBudget.ts
export class CpuBudget {
  private readonly quota: number;
  private readonly size: number;
  private readonly count: number;
  private readonly maxDebt: number;
  /** số thứ tự ô -> mili giây đã tiêu trong ô đó */
  private spent = new Map<number, number>();
  private debt = 0;
  private settledAt = -Infinity;

  constructor({ quotaMs = 300, windowMs = 1000, buckets = 10, maxDebtMs = quotaMs }: CpuBudgetOptions = {}) {
    this.quota = quotaMs;
    this.count = buckets;
    this.size = windowMs / buckets;
    this.maxDebt = maxDebtMs;
  }

  /** Trước khi chạy. Việc `urgent` (bấm, gõ phím) không bao giờ bị hoãn. */
  decide(now: number, urgent = false): Decision {
    if (urgent || this.used(now) < this.quota) return { run: true };
    // sớm nhất là lúc ô có tiêu cũ nhất trôi khỏi cửa sổ
    const oldest = Math.min(...this.spent.keys());
    return { run: false, retryAt: Math.max(now + 1, (oldest + this.count) * this.size) };
  }

  /** Sau khi chạy: ghi số mili giây vừa tiêu. */
  record(now: number, ms: number) {
    this.settle(now);
    if (!(ms > 0)) return;
    const bucket = this.bucketAt(now);
    const room = Math.max(0, this.quota - this.windowSum(bucket) - this.debt);
    const paid = Math.min(ms, room);
    this.add(bucket, paid);
    this.debt = Math.min(this.maxDebt, this.debt + ms - paid);
  }

  /** Tổng đang bị tính: trong cửa sổ cộng với nợ. */
  used(now: number) {
    this.settle(now);
    return this.windowSum(this.bucketAt(now)) + this.debt;
  }

  getDebt() {
    return this.debt;
  }

  /** Nợ được trả dần: mỗi khi có ô cũ trôi ra, phần trống đó bị nợ chiếm trước. */
  private settle(now: number) {
    const current = this.bucketAt(now);
    if (this.debt > 0) {
      const from = Math.max(this.settledAt + 1, current - this.count * 4);
      for (let bucket = from; bucket <= current && this.debt > 0; bucket++) {
        const pay = Math.min(this.debt, Math.max(0, this.quota - this.windowSum(bucket)));
        this.add(bucket, pay);
        this.debt -= pay;
      }
    }
    for (const bucket of this.spent.keys()) if (bucket <= current - this.count) this.spent.delete(bucket);
    this.settledAt = Math.max(this.settledAt, current);
  }

  private bucketAt(now: number) {
    return Math.floor(now / this.size);
  }

  private windowSum(last: number) {
    let sum = 0;
    for (const [bucket, ms] of this.spent) if (bucket > last - this.count && bucket <= last) sum += ms;
    return sum;
  }

  private add(bucket: number, ms: number) {
    if (ms > 0) this.spent.set(bucket, (this.spent.get(bucket) ?? 0) + ms);
  }
}
```

Và phần bọc ngoài, để dùng được ngay:

```ts title=src/lib/tgCpuBudget.ts
/** Bọc quanh một hàm chạy lặp lại: tự hỏi hạn mức, tự đo, tự hẹn lại. */
export function createThrottledRunner(
  budget: CpuBudget,
  { now = () => performance.now(), setTimer = (run: () => void, ms: number) => void setTimeout(run, ms) } = {},
) {
  const run = (task: () => void, urgent = false) => {
    const decision = budget.decide(now(), urgent);
    if (!decision.run) {
      setTimer(() => run(task), decision.retryAt - now());
      return;
    }
    const startedAt = now();
    try {
      task();
    } finally {
      budget.record(now(), now() - startedAt);
    }
  };
  return run;
}
```

::: spoiler Xem toàn bộ src/lib/tgCpuBudget.ts

```ts title=src/lib/tgCpuBudget.ts
/**
 * Hạn mức CPU cho code không đáng tin: cửa sổ trượt chia ô, tiêu quá thì ghi nợ. Theo ý tưởng của bộ chạy widget
 * trong Telegram Web A (lib/widget-sandbox/src/host/cpu-budget.ts). Viết lại từ đầu.
 *
 * Việc hoãn được thì hoãn chứ không bỏ và không giết. Việc do người dùng gây ra thì luôn chạy.
 */
export interface CpuBudgetOptions {
  /** được tiêu chừng này mili giây... */
  quotaMs?: number;
  /** ...trong mỗi cửa sổ dài chừng này */
  windowMs?: number;
  buckets?: number;
  /** nợ tối đa, để một lần lỡ tay không bị phạt mãi */
  maxDebtMs?: number;
}

export type Decision = { run: true } | { run: false; retryAt: number };

export class CpuBudget {
  private readonly quota: number;
  private readonly size: number;
  private readonly count: number;
  private readonly maxDebt: number;
  /** số thứ tự ô -> mili giây đã tiêu trong ô đó */
  private spent = new Map<number, number>();
  private debt = 0;
  private settledAt = -Infinity;

  constructor({ quotaMs = 300, windowMs = 1000, buckets = 10, maxDebtMs = quotaMs }: CpuBudgetOptions = {}) {
    this.quota = quotaMs;
    this.count = buckets;
    this.size = windowMs / buckets;
    this.maxDebt = maxDebtMs;
  }

  /** Trước khi chạy. Việc `urgent` (bấm, gõ phím) không bao giờ bị hoãn. */
  decide(now: number, urgent = false): Decision {
    if (urgent || this.used(now) < this.quota) return { run: true };
    // sớm nhất là lúc ô có tiêu cũ nhất trôi khỏi cửa sổ
    const oldest = Math.min(...this.spent.keys());
    return { run: false, retryAt: Math.max(now + 1, (oldest + this.count) * this.size) };
  }

  /** Sau khi chạy: ghi số mili giây vừa tiêu. */
  record(now: number, ms: number) {
    this.settle(now);
    if (!(ms > 0)) return;
    const bucket = this.bucketAt(now);
    const room = Math.max(0, this.quota - this.windowSum(bucket) - this.debt);
    const paid = Math.min(ms, room);
    this.add(bucket, paid);
    this.debt = Math.min(this.maxDebt, this.debt + ms - paid);
  }

  /** Tổng đang bị tính: trong cửa sổ cộng với nợ. */
  used(now: number) {
    this.settle(now);
    return this.windowSum(this.bucketAt(now)) + this.debt;
  }

  getDebt() {
    return this.debt;
  }

  /** Nợ được trả dần: mỗi khi có ô cũ trôi ra, phần trống đó bị nợ chiếm trước. */
  private settle(now: number) {
    const current = this.bucketAt(now);
    if (this.debt > 0) {
      const from = Math.max(this.settledAt + 1, current - this.count * 4);
      for (let bucket = from; bucket <= current && this.debt > 0; bucket++) {
        const pay = Math.min(this.debt, Math.max(0, this.quota - this.windowSum(bucket)));
        this.add(bucket, pay);
        this.debt -= pay;
      }
    }
    for (const bucket of this.spent.keys()) if (bucket <= current - this.count) this.spent.delete(bucket);
    this.settledAt = Math.max(this.settledAt, current);
  }

  private bucketAt(now: number) {
    return Math.floor(now / this.size);
  }

  private windowSum(last: number) {
    let sum = 0;
    for (const [bucket, ms] of this.spent) if (bucket > last - this.count && bucket <= last) sum += ms;
    return sum;
  }

  private add(bucket: number, ms: number) {
    if (ms > 0) this.spent.set(bucket, (this.spent.get(bucket) ?? 0) + ms);
  }
}

/** Bọc quanh một hàm chạy lặp lại: tự hỏi hạn mức, tự đo, tự hẹn lại. */
export function createThrottledRunner(
  budget: CpuBudget,
  { now = () => performance.now(), setTimer = (run: () => void, ms: number) => void setTimeout(run, ms) } = {},
) {
  const run = (task: () => void, urgent = false) => {
    const decision = budget.decide(now(), urgent);
    if (!decision.run) {
      setTimer(() => run(task), decision.retryAt - now());
      return;
    }
    const startedAt = now();
    try {
      task();
    } finally {
      budget.record(now(), now() - startedAt);
    }
  };
  return run;
}
```

:::

## Đi qua code

- **`settle()` chạy trước mọi thao tác.** Không có timer nào đi trả nợ. Ai hỏi thì lúc đó mới tính xem từ lần trước tới giờ đã trả được bao nhiêu.
- **Trần nợ (`maxDebtMs`)** để một cú khựng do máy, không phải do widget, không bị phạt mãi.
- **`finally`** đảm bảo việc ném lỗi vẫn bị tính tiền. Thiếu nó thì cứ tính nặng rồi `throw` là được dùng miễn phí.

**Khác bản gốc:** không có bước giết khi bị hoãn quá lâu, không có cửa sổ thứ hai cho phần việc của luồng chính, và ô được lưu trong `Map` thay vì mảng vòng.

## Edge case và cạm bẫy

- **Hạn mức không dừng được vòng lặp vô tận.** Nó chỉ xét **trước** khi chạy. Muốn cắt giữa chừng thì code phải nằm trong worker để `terminate()`, hoặc trong một bộ thông dịch ngắt được, như cách Telegram làm.
- **Đây không phải hàng rào bảo mật.** Chạy code lạ thì vẫn cần iframe sandbox hoặc một engine riêng. Hạn mức chỉ lo phần CPU.
- **Thời gian đồng hồ khác thời gian CPU.** `performance.now()` tính cả lúc hệ điều hành cho luồng đi ngủ. Máy đang bận thì widget bị tính oan một ít.
- **Callback bất đồng bộ** chạy ngoài lời gọi đã bọc thì không bị tính. Phải bọc mọi cửa vào: timer, promise, sự kiện.

## Dùng trong dự án

Không cần có widget của người lạ mới dùng được. Quảng cáo, script đo đếm, biểu đồ cập nhật liên tục, hay AI đối thủ trong game đều là "việc tham lam" cần một cái trần mềm:

```ts
const run = createThrottledRunner(new CpuBudget({ quotaMs: 100 }));
socket.onmessage = (event) => run(() => chart.update(JSON.parse(event.data)));
button.onclick = () => run(() => chart.zoomIn(), true); // người dùng bấm: chạy ngay
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgCpuBudget.test.ts
import { describe, expect, it } from 'vitest';
import { CpuBudget, createThrottledRunner } from './tgCpuBudget';

describe('cpu budget', () => {
  it('hết hạn mức thì hoãn tới khi ô cũ nhất trôi ra', () => {
    const budget = new CpuBudget({ quotaMs: 300, windowMs: 1000 });
    budget.record(50, 200);
    budget.record(450, 100);
    expect(budget.decide(500)).toEqual({ run: false, retryAt: 1000 });
    expect(budget.decide(1000)).toEqual({ run: true });
  });

  it('việc do người dùng gây ra luôn chạy', () => {
    const budget = new CpuBudget({ quotaMs: 10 });
    budget.record(0, 500);
    expect(budget.decide(1, true)).toEqual({ run: true });
  });

  it('tiêu lố thì thành nợ, nợ trả dần ở cửa sổ sau', () => {
    const budget = new CpuBudget({ quotaMs: 300, windowMs: 1000 });
    budget.record(0, 500);
    expect(budget.getDebt()).toBe(200);
    expect(budget.used(0)).toBe(500);
    expect(budget.used(1000)).toBe(200); // 300 cũ đã trôi, 200 nợ chuyển vào cửa sổ
    expect(budget.getDebt()).toBe(0);
    expect(budget.used(2000)).toBe(0);
  });

  it('nợ có trần, nên một lần treo 10 giây không bị phạt mãi', () => {
    const budget = new CpuBudget({ quotaMs: 300, maxDebtMs: 300 });
    budget.record(0, 10_000);
    expect(budget.used(0)).toBe(600);
  });

  it('bộ chạy giữ mức trung bình quanh hạn mức', () => {
    let time = 0;
    const timers: { at: number; run: () => void }[] = [];
    const budget = new CpuBudget({ quotaMs: 300, windowMs: 1000 });
    const run = createThrottledRunner(budget, {
      now: () => time,
      setTimer: (task, ms) => void timers.push({ at: time + ms, run: task }),
    });
    let burned = 0;
    const greedy = () => {
      time += 40;
      burned += 40;
      timers.push({ at: time, run: () => run(greedy) });
    };
    run(greedy);
    while (timers.length && time < 10_000) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      if (!next) break;
      time = Math.max(time, next.at);
      next.run();
    }
    expect(burned / time).toBeGreaterThan(0.25);
    expect(burned / time).toBeLessThan(0.36);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`throttle` của lodash** giới hạn **số lần** gọi. Một lần gọi 500ms vẫn lọt. Hạn mức giới hạn **thời gian**.
- **Token bucket** là họ hàng gần, thường dùng cho API. Nó cho tích luỹ phần chưa dùng, còn cửa sổ trượt thì không, nên hợp với việc giữ khung hình đều.
- **cgroups của Linux** (`cpu.max`) chính là ý này ở tầng hệ điều hành: chừng này micro giây trong mỗi chu kỳ, hết thì chờ chu kỳ sau.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- **#36 Hạn mức CPU có ghi nợ cho widget** (bài này)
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
