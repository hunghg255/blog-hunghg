---
title: 'Học từ Telegram #44: Gửi cả chuỗi không chờ nhau, server vẫn chạy đúng thứ tự'
description: 'Gửi tám tin liền tay mà chờ từng tin thì chậm tám lần. Telegram gửi hết một lượt, mỗi tin ghi kèm "chạy sau tin nào", và xử lý được cả khi một tin ở giữa bị hỏng.'
date: '2027-01-01T08:38'
series: telegram
seriesOrder: 44
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-invoke-after.png
tags: ['telegram', 'networking', 'ordering', 'queue', 'promise']
---

Người dùng gõ nhanh tám tin. Gửi lần lượt, chờ tin trước xong mới gửi tin sau, thì đúng thứ tự nhưng mạng trễ 250ms mỗi chiều là mất 4 giây. Gửi cả tám cùng lúc thì nhanh, nhưng tin tới lộn xộn và cuộc trò chuyện thành vô nghĩa.

Telegram có cả hai: gửi cùng lúc, và **để server giữ thứ tự**. Mỗi lệnh mang theo id của lệnh đứng trước, nghĩa là "chạy tôi sau khi cái kia xong". Phần khó không phải lúc suôn sẻ mà là lúc một lệnh ở giữa hỏng, khi mấy lệnh sau đã bay đi rồi.

> [!TIP]
> **Tóm tắt**
> - Mỗi lệnh gửi kèm `after`: id của lệnh trước nó. Server nhận sớm thì giữ lại, chờ lệnh kia.
> - Lệnh trước hỏng thì server trả "chờ hụt" cho lệnh sau. Đó không phải lỗi của lệnh sau: gửi lại nó, **không báo cho người dùng**.
> - Cả chuỗi sau đó đều hụt theo. Dùng **số thế hệ** để chỉ nối lại chuỗi đúng một lần.
> - Giới hạn số lệnh đang bay (TDLib: 10).

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-invoke-after" title="Demo tg-invoke-after" loading="lazy" style="height: 780px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-invoke-after" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgInvokeAfter.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgInvokeAfter.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Gửi tám tin** và nhìn ba thẻ, thẻ nào xong trước hiện trước: **chờ từng tin** thì đúng nhưng chậm, **gửi hết cùng lúc** thì nhanh nhưng lộn xộn, **kèm id tin trước** thì vừa đúng vừa nhanh. Bật **Server từ chối tin "đi ăn"** rồi gửi lại. Log cho thấy các tin sau tin hỏng được gửi lại với id mới, và thứ tự vẫn đúng.

## Telegram làm thế nào?

### Gói lệnh trong "chạy sau lệnh kia"

Giao thức của Telegram có `invokeAfterMsg`: bọc một lệnh kèm id của lệnh phải xong trước. Ở Web A, [MessagePacker](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/extensions/MessagePacker.ts#L11-L14) chỉ áp dụng cho nhóm lệnh gửi tin:

```ts
const USE_INVOKE_AFTER_WITH = new Set([
  'messages.SendMessage', 'messages.SendMedia', 'messages.SendMultiMedia',
  'messages.ForwardMessages', 'messages.SendInlineBotResult',
]);
```

Khi thêm một lệnh vào hàng, [append](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/extensions/MessagePacker.ts#L48-L68) dò ngược tìm lệnh gần nhất trong nhóm này và gán `state.after`. Đánh dấu đã đọc hay tải ảnh không cần thứ tự nên không bị xếp hàng sau tin nhắn.

### Khi một mắt xích hỏng

TDLib giải quyết trọn vẹn hơn, trong [SequenceDispatcher](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.cpp#L28-L43). Comment đầu file tóm tắt thuật toán:

```cpp
// When query is failed and its generation is equals to current generation we must start new chain:
// increment the generation and set next_i to finish_i.
```

Lỗi `MSG_WAIT_FAILED` hoặc `MSG_WAIT_TIMEOUT` ([on_result](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.cpp#L141-L148)) có nghĩa là lệnh **trước nó** không thành công, còn bản thân nó chưa được chạy. [do_resend](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.cpp#L111-L120) đưa nó về trạng thái chờ gửi, và **chỉ khi nó thuộc thế hệ hiện tại** mới tăng thế hệ và quay con trỏ về đầu.

Vì sao cần thế hệ? Lệnh 3 hỏng thì lệnh 4, 5, 6, 7, 8 lần lượt báo hụt. Nếu mỗi lần báo đều bắt đầu lại chuỗi thì có năm chuỗi chồng lên nhau. Với thế hệ, lần báo đầu mở chuỗi mới, bốn lần sau là tiếng vọng của chuỗi cũ.

### Chỉ dựa vào lệnh còn đang bay

[loop](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.cpp#L155-L189) chỉ gán `invoke_after` khi lệnh trước **còn đang chờ trả lời**. Đã xong rồi thì không cần chờ nữa, mà server cũng không nhớ id cũ mãi. Vòng lặp dừng ở [MAX_SIMULTANEOUS_WAIT = 10](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.h#L46) lệnh đang bay.

## Cơ chế bên dưới

```mermaid
sequenceDiagram
  participant C as Máy bạn
  participant S as Server
  C->>S: #1 "mai"
  C->>S: #2 "đi ăn" sau #1
  C->>S: #3 "không" sau #2
  S-->>C: #1 xong
  S-->>C: #2 bị từ chối (lỗi thật)
  S-->>C: #3 chờ hụt
  Note over C: #2 báo lỗi cho người dùng<br/>#3 gửi lại, không dựa vào #2
  C->>S: #4 "không"
  S-->>C: #4 xong
```

Phân biệt hai loại lỗi là mấu chốt. Lỗi thật thì trả về cho nơi gọi. "Chờ hụt" là chuyện nội bộ của hàng đợi, nơi gọi không bao giờ thấy.

## Viết lại

```ts title=src/lib/tgInvokeAfter.ts
private dispatch(task: Task<T, R>) {
  // lệnh trước đã xong thì không cần dựa vào nữa, server có thể đã quên id của nó
  const after = this.lastSent?.state === 'sent' ? this.lastSent.id : undefined;
  task.id = this.nextId++; // gửi lại là một id mới
  task.state = 'sent';
  task.generation = this.generation;
  this.lastSent = task;
  this.transport({ id: task.id, after, payload: task.payload }).then(
    (value) => this.finish(task, () => task.resolve(value)),
    (error) => (error instanceof WaitFailedError ? this.retry(task) : this.finish(task, () => task.reject(error))),
  );
}

private retry(task: Task<T, R>) {
  task.state = 'queued';
  if (task.generation === this.generation) {
    // lệnh đầu tiên của đợt này báo hỏng: bắt đầu chuỗi mới, không nối vào chuỗi đã đứt
    this.generation++;
    this.lastSent = undefined;
  }
  this.pump();
}
```

Và vòng bơm, nơi giữ giới hạn và giữ thứ tự khi gửi lại:

```ts title=src/lib/tgInvokeAfter.ts
private pump() {
  while (this.tasks[0]?.state === 'done') this.tasks.shift();
  // chuỗi cũ chưa trả lời hết thì chưa gửi gì: gửi lúc này là lệnh mới chen lên trước lệnh phải gửi lại
  if (this.tasks.some((task) => task.state === 'sent' && task.generation < this.generation)) return;
  let inFlight = this.tasks.filter((task) => task.state === 'sent').length;
  for (const task of this.tasks) {
    if (inFlight >= this.maxInFlight) return;
    if (task.state !== 'queued') continue;
    inFlight++;
    this.dispatch(task);
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgInvokeAfter.ts

```ts title=src/lib/tgInvokeAfter.ts
/**
 * Gửi cả chuỗi lệnh không chờ nhau mà server vẫn chạy đúng thứ tự: mỗi lệnh kèm id của lệnh đứng trước.
 * Theo ý tưởng SequenceDispatcher của TDLib và MessagePacker của Telegram Web A. Viết lại từ đầu.
 */
export interface Envelope<T> {
  id: number;
  /** server chỉ chạy lệnh này sau khi lệnh `after` đã thành công */
  after?: number;
  payload: T;
}

/** Lệnh đứng trước hỏng, nên server không chạy lệnh này. Không phải lỗi của chính nó. */
export class WaitFailedError extends Error {}

interface Task<T, R> {
  payload: T;
  state: 'queued' | 'sent' | 'done';
  id?: number;
  generation: number;
  resolve: (value: R) => void;
  reject: (error: unknown) => void;
}

export class SequenceSender<T, R> {
  private tasks: Task<T, R>[] = [];
  private nextId = 1;
  /** tăng lên mỗi khi chuỗi đứt: câu trả lời hỏng của chuỗi cũ không được làm đứt chuỗi mới */
  private generation = 1;
  private lastSent?: Task<T, R>;
  private transport: (envelope: Envelope<T>) => Promise<R>;
  private maxInFlight: number;

  constructor(transport: (envelope: Envelope<T>) => Promise<R>, maxInFlight = 10) {
    this.transport = transport;
    this.maxInFlight = maxInFlight;
  }

  send(payload: T) {
    return new Promise<R>((resolve, reject) => {
      this.tasks.push({ payload, state: 'queued', generation: 0, resolve, reject });
      this.pump();
    });
  }

  private pump() {
    while (this.tasks[0]?.state === 'done') this.tasks.shift();
    // chuỗi cũ chưa trả lời hết thì chưa gửi gì: gửi lúc này là lệnh mới chen lên trước lệnh phải gửi lại
    if (this.tasks.some((task) => task.state === 'sent' && task.generation < this.generation)) return;
    let inFlight = this.tasks.filter((task) => task.state === 'sent').length;
    for (const task of this.tasks) {
      if (inFlight >= this.maxInFlight) return;
      if (task.state !== 'queued') continue;
      inFlight++;
      this.dispatch(task);
    }
  }

  private dispatch(task: Task<T, R>) {
    // lệnh trước đã xong thì không cần dựa vào nữa, server có thể đã quên id của nó
    const after = this.lastSent?.state === 'sent' ? this.lastSent.id : undefined;
    task.id = this.nextId++; // gửi lại là một id mới
    task.state = 'sent';
    task.generation = this.generation;
    this.lastSent = task;
    this.transport({ id: task.id, after, payload: task.payload }).then(
      (value) => this.finish(task, () => task.resolve(value)),
      (error) => (error instanceof WaitFailedError ? this.retry(task) : this.finish(task, () => task.reject(error))),
    );
  }

  private finish(task: Task<T, R>, settle: () => void) {
    task.state = 'done';
    settle();
    this.pump();
  }

  private retry(task: Task<T, R>) {
    task.state = 'queued';
    if (task.generation === this.generation) {
      // lệnh đầu tiên của đợt này báo hỏng: bắt đầu chuỗi mới, không nối vào chuỗi đã đứt
      this.generation++;
      this.lastSent = undefined;
    }
    this.pump();
  }
}
```

:::

## Đi qua code

- **Câu chặn ở đầu `pump`** (chuỗi cũ chưa trả lời hết thì chưa gửi) là thứ tôi thêm sau khi test bắt được lỗi: trong lúc các lệnh cũ còn đang lần lượt báo hụt, người dùng gõ thêm một tin, và tin mới chen lên trước những tin phải gửi lại.
- **Gửi lại là một id mới.** Giữ id cũ thì server coi là trùng.
- **`lastSent` bị xoá khi mở chuỗi mới**, nên lệnh đầu của chuỗi mới không dựa vào ai.
- **`finish` chạy cho cả thành công lẫn lỗi thật.** Với hàng đợi, lệnh hỏng vì lỗi của chính nó cũng là "xong".

**Khác bản gốc:** TDLib không chờ chuỗi cũ lắng xuống mà dựa vào trạng thái của từng lệnh để dừng con trỏ đúng chỗ. Cách chờ của bản này dễ hiểu hơn và chậm hơn một nhịp đi về khi có lỗi. Bản này cũng bỏ phần cộng dồn thời gian chờ khi bị giới hạn tốc độ.

## Edge case và cạm bẫy

- **Server phải hỗ trợ.** Đây là thoả thuận hai bên. REST thông thường không có sẵn; bạn cần một trường `after` và một chỗ giữ lệnh tới sớm, có hạn giờ.
- **Một server, hoặc cùng một nơi giữ trạng thái.** Hai lệnh rơi vào hai máy chủ khác nhau thì máy thứ hai phải hỏi được "lệnh kia xong chưa".
- **Mất kết nối giữa chừng:** không biết lệnh nào đã chạy. Mỗi lệnh cần thêm một khoá chống trùng, như `randomId` ở [bài 1](/blogs/telegram-optimistic-send).
- **Đừng xếp mọi thứ vào một hàng.** Một hàng cho mỗi cuộc trò chuyện là đủ. TDLib có [MultiSequenceDispatcher](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/SequenceDispatcher.cpp#L232-L261) cho trường hợp một lệnh thuộc nhiều hàng.

## Dùng trong dự án

Trình soạn thảo lưu từng thao tác, kéo thả nhiều thẻ liên tiếp trên bảng công việc, nước đi trong ván cờ: đều là chuỗi lệnh có thứ tự mà người dùng không muốn chờ. Nếu chưa sửa được server, một phương án rẻ là gộp các lệnh đang chờ thành **một request có mảng lệnh**, server chạy tuần tự.

## Kiểm thử

Test cuối chạy 20 vòng ngẫu nhiên, mỗi vòng có một tin bị từ chối và một tin gửi muộn.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgInvokeAfter.test.ts
import { describe, expect, it } from 'vitest';
import { SequenceSender, WaitFailedError, type Envelope } from './tgInvokeAfter';

/** Server giả: gói tới lộn xộn, nhưng lệnh có `after` thì phải đợi lệnh đó. */
function createServer(rejectOnce?: string) {
  const ran: string[] = [];
  const results = new Map<number, Promise<boolean>>();
  const seen = new Map<number, (ok: Promise<boolean>) => void>();
  const result = (id: number) => {
    if (!results.has(id)) results.set(id, new Promise((resolve) => seen.set(id, resolve)));
    return results.get(id)!;
  };
  const transport = async ({ id, after, payload }: Envelope<string>) => {
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 15));
    const run = (async () => {
      if (after !== undefined && !(await result(after))) throw new WaitFailedError();
      if (payload === rejectOnce) throw new Error('từ chối');
      ran.push(payload);
      return payload;
    })();
    result(id);
    seen.get(id)!(run.then(() => true, () => false));
    return run;
  };
  return { ran, transport };
}

describe('sequence sender', () => {
  it('gửi chồng lên nhau mà server vẫn chạy đúng thứ tự', async () => {
    const server = createServer();
    const sender = new SequenceSender(server.transport);
    const texts = Array.from({ length: 30 }, (_, i) => `tin ${i}`);
    await Promise.all(texts.map((text) => sender.send(text)));
    expect(server.ran).toEqual(texts);
  });

  it('một lệnh bị từ chối: lệnh sau vẫn chạy, vẫn đúng thứ tự', async () => {
    for (let round = 0; round < 20; round++) {
      const server = createServer('c');
      const sender = new SequenceSender(server.transport);
      const sent = [...'abcdefg'].map((text) => sender.send(text));
      const late = new Promise((resolve) => setTimeout(resolve, 12)).then(() => sender.send('h'));
      const results = await Promise.allSettled([...sent, late]);
      expect(results.map((r) => r.status === 'fulfilled')).toEqual([true, true, false, true, true, true, true, true]);
      expect(server.ran.join('')).toBe('abdefgh');
    }
  });
});
```

:::

## So với thư viện và chuẩn web

- **HTTP/1.1 pipelining** và **Redis pipelining** cũng gửi không chờ, nhưng dựa vào một kết nối giữ thứ tự. HTTP/2 và HTTP/3 trộn các luồng nên không có bảo đảm đó.
- **Promise pipelining của Cap'n Proto** đi xa hơn: lệnh sau dùng được cả **kết quả** của lệnh trước khi kết quả còn chưa về.
- **Hàng đợi chạy từng việc** (`p-queue` với `concurrency: 1`) đúng thứ tự nhưng tốn đủ số vòng đi về.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- **#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự** (bài này)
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
