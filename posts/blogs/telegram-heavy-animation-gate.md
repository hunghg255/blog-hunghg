---
title: 'Học từ Telegram #25: Đang animation thì mọi việc khác phải chờ'
description: 'Telegram Web đếm số animation nặng đang chạy, hoãn cập nhật giao diện và việc nền tới khi xong, rồi xả việc theo lô 6ms mỗi khung. Kèm một lỗi trong hàng đợi.'
date: '2027-01-01T08:00'
series: telegram
seriesOrder: 25
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-heavy-gate.png
tags: ['telegram', 'performance', 'animation', 'scheduler', 'ux']
---

Người dùng bấm mở một cuộc trò chuyện. Cột bên phải trượt vào trong 300ms. Đúng lúc đó ba tin nhắn mới tới, danh sách chat phải sắp xếp lại, và app muốn lưu state xuống đĩa. Từng việc đều nhỏ, nhưng chúng rơi vào giữa một animation cần xong mỗi khung trong khoảng 16ms. Kết quả là cú trượt khựng lại đúng lúc mắt đang nhìn theo nó.

Cách nghĩ thường gặp là làm từng việc nhanh hơn. Telegram Web A chọn cách rẻ hơn nhiều: **cứ để việc đó chờ**. Cả cơ chế nằm trong một file 69 dòng, và các app Telegram khác cũng có ý tương tự.

> [!TIP]
> **Tóm tắt**
> - Một bộ đếm animation "nặng" đang chạy. Lớn hơn 0 thì cổng đóng: cập nhật giao diện, lưu state, việc nền đều chờ.
> - Mỗi lần đóng cổng có **hạn tự mở 1 giây**, nên quên gọi hàm kết thúc thì app cũng không treo.
> - Cổng mở thì đừng xả hết một lúc: Web K chia việc thành lô **dưới 6ms mỗi khung**, và hỏi lại cổng trước từng việc.
> - Hàng đợi của Web K có một biến chống chạy trùng nhưng **không bao giờ được bật**. Bản viết lại sửa chỗ này.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-heavy-gate" title="Demo tg-heavy-gate" loading="lazy" style="height: 600px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-heavy-gate" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgHeavyGate.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgHeavyGate.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Chạy** với ô "Dùng cổng" được chọn, rồi bỏ chọn và chạy lại. Hai lần đều xử lý 60 tin như nhau. Không có cổng, việc rơi vào giữa cú trượt nên "khung chậm nhất" tăng vọt. Có cổng, cú trượt mượt và 60 tin được xử lý ngay sau đó, đổi lại là xong muộn hơn.

## Telegram làm thế nào?

### Bộ đếm, và hạn tự mở

[`lib/teact/heavyAnimation.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/teact/heavyAnimation.ts#L16-L56) giữ hai bộ đếm. Phần chính, rút gọn:

```ts
export function beginHeavyAnimation(duration = AUTO_END_TIMEOUT, isBlocking = false) {
  counter++;
  if (counter === 1) setIsAnimating(true);
  const timeout = window.setTimeout(onEnd, duration);
  // onEnd: bỏ qua nếu đã gọi, clearTimeout, counter--, về 0 thì setIsAnimating(false)
  return onEnd;
}
```

Hai chi tiết đáng chép lại. Thứ nhất, dùng bộ **đếm** chứ không dùng cờ `true/false`: một menu đang đóng trong lúc một modal đang mở là hai animation chồng nhau, và cổng chỉ được mở khi cái cuối xong. Thứ hai, `AUTO_END_TIMEOUT = 1000`: component bị gỡ giữa chừng, hoặc `transitionend` không bắn, thì cổng vẫn tự mở.

### Ai nghe cổng này?

Có ba nơi, mỗi nơi chờ một kiểu:

- **Store báo cho component.** [`teactn.tsx, runCallbacks`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/teact/teactn.tsx#L75-L83): state vẫn được cập nhật ngay, chỉ lời báo cho component là chờ. Nhờ vậy không có dữ liệu nào bị mất.
- **Cả lượt render.** Nếu animation thuộc loại chặn (`isBlocking`), [`teact.ts, runUpdatePassOnRaf`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/teact/teact.ts#L418-L421) hoãn toàn bộ. Cuộn mượt tới một tin nhắn thuộc loại này.
- **Việc nền.** [`onFullyIdle`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/teact/heavyAnimation.ts#L59-L69) đòi hai điều kiện: trình duyệt rảnh, và không có animation nặng.

Store có một lối thoát: `forceOnHeavyAnimation`. Thao tác nào người dùng đang chờ thấy ngay thì được đi xuyên qua cổng.

### Web K: mở cổng rồi cũng phải đi từ từ

Chờ xong mà chạy hết 60 việc liền một mạch thì chỉ là dời cú khựng sang chỗ khác. Telegram Web K có [`helpers/heavyQueue.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/heavyQueue.ts#L45-L86): làm việc trong vòng lặp `do … while (… < 6)`, quá 6ms thì nhường tới khung sau, và `await getHeavyAnimationPromise()` trước **mỗi** việc.

File đó còn có một lỗi dễ bỏ sót. Biến `processingQueue` sinh ra để mỗi lúc chỉ có một hàng đợi chạy:

```ts
function processHeavyQueue() {
  if(!processingQueue) {
    const queue = heavyQueue.shift();
    // ...
    timedChunk(queue).finally(() => {
      processingQueue = false;
```

Cả file không có dòng nào gán nó thành `true`. Hai nơi cùng thêm việc thì hai vòng lặp chạy song song, mỗi vòng có ngân sách 6ms riêng, và một khung có thể tốn 12ms. Ở app thật có lẽ ít khi thấy, vì hiếm lúc nhiều hàng đợi tới cùng lúc.

Cũng nên biết: phần cổng của Web K không phải phát minh độc lập. Dòng đầu file `useHeavyAnimationCheck.ts` ghi rõ nó là bản sửa từ code của tác giả Web A.

## Bên trong trình duyệt: vì sao chờ lại là lời giải

Animation bằng `transform` và `opacity` chạy trên luồng compositor, nên luồng chính bận nó vẫn có thể mượt. Nhưng ba thứ vẫn kéo nó xuống:

1. Animation chạy bằng JavaScript (`requestAnimationFrame`) cần luồng chính ở từng khung.
2. Khung **đầu tiên** của animation nào cũng cần luồng chính để tính style và dựng layer.
3. Render lại giữa chừng có thể đổi layout của chính phần tử đang chuyển động.

```mermaid
flowchart LR
  A["Animation bắt đầu"] -->|"begin(), đếm = 1"| G{"Cổng"}
  M["Tin nhắn mới"] --> S["Cập nhật state ngay"]
  S --> G
  G -->|"đếm > 0"| W["Chờ"]
  G -->|"đếm = 0"| R["Render theo lô 6ms"]
  W -->|"animation xong, hoặc hết hạn"| R
```

## Viết lại

```ts title=src/lib/tgHeavyGate.ts
export function createHeavyGate(defaultMaxMs = 1000): HeavyGate {
  let active = 0;
  const waiting = new Set<() => void>();

  const open = () => {
    // chép ra trước: một việc vừa chạy có thể đóng cổng lại hoặc xin chờ tiếp
    const batch = [...waiting];
    waiting.clear();
    for (const run of batch) {
      if (active > 0) waiting.add(run);
      else run();
    }
  };

  return {
    begin(maxMs = defaultMaxMs) {
      active++;
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (--active === 0) open();
      };
      const timer = setTimeout(end, maxMs);
      return end;
    },
    isBusy: () => active > 0,
    whenCalm(run) {
      if (active === 0) {
        run();
        return () => {};
      }
      waiting.add(run);
      return () => waiting.delete(run);
    },
  };
}
```

Và hàng đợi chia lô, với lỗi chạy song song đã được sửa bằng cách nối đuôi Promise:

```ts title=src/lib/tgHeavyGate.ts
/**
 * Hàng đợi việc nhỏ: mỗi lúc chỉ một mẻ chạy, mỗi frame chỉ dùng budgetMs, và trước MỖI việc đều hỏi cổng.
 */
export function createCalmQueue(
  gate: HeavyGate,
  { budgetMs = 6, nextFrame = (run) => requestAnimationFrame(run), now = () => performance.now() }: ChunkOptions = {},
) {
  let tail: Promise<unknown> = Promise.resolve();

  const runBatch = <T, R>(items: readonly T[], work: (item: T) => R) =>
    new Promise<R[]>((resolve, reject) => {
      const results: R[] = [];
      let index = 0;
      const frame = () => {
        const startedAt = now();
        try {
          while (index < items.length) {
            if (gate.isBusy()) {
              gate.whenCalm(() => nextFrame(frame));
              return;
            }
            if (now() - startedAt >= budgetMs) {
              nextFrame(frame);
              return;
            }
            results.push(work(items[index++]));
          }
          resolve(results);
        } catch (error) {
          reject(error);
        }
      };
      nextFrame(frame);
    });

  return {
    /** Xếp một mẻ vào hàng. Một mẻ lỗi không làm kẹt mẻ sau. */
    add<T, R>(items: readonly T[], work: (item: T) => R): Promise<R[]> {
      const batch = tail.then(() => runBatch(items, work));
      tail = batch.catch(() => {});
      return batch;
    },
  };
}
```

::: spoiler Xem toàn bộ src/lib/tgHeavyGate.ts

```ts title=src/lib/tgHeavyGate.ts
/**
 * Cổng chặn việc nặng khi có animation, theo ý tưởng của Telegram Web A (lib/teact/heavyAnimation.ts)
 * và hàng đợi chia lô của Telegram Web K (helpers/heavyQueue.ts). Viết lại từ đầu.
 *
 * - Ai chạy animation thì gọi begin(), xong thì gọi hàm trả về.
 * - Việc không gấp đi qua whenCalm() hoặc runChunks(): cổng đang đóng thì chờ.
 * - Mỗi lần begin() có hạn tự mở: quên gọi hàm kết thúc thì cổng cũng không đóng mãi.
 */
export interface HeavyGate {
  /** Đóng cổng. Trả về hàm kết thúc, gọi mấy lần cũng chỉ tính một. */
  begin(maxMs?: number): () => void;
  isBusy(): boolean;
  /** Chạy ngay nếu rảnh, không thì chờ cổng mở. Trả về hàm huỷ. */
  whenCalm(run: () => void): () => void;
}

export function createHeavyGate(defaultMaxMs = 1000): HeavyGate {
  let active = 0;
  const waiting = new Set<() => void>();

  const open = () => {
    // chép ra trước: một việc vừa chạy có thể đóng cổng lại hoặc xin chờ tiếp
    const batch = [...waiting];
    waiting.clear();
    for (const run of batch) {
      if (active > 0) waiting.add(run);
      else run();
    }
  };

  return {
    begin(maxMs = defaultMaxMs) {
      active++;
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (--active === 0) open();
      };
      const timer = setTimeout(end, maxMs);
      return end;
    },
    isBusy: () => active > 0,
    whenCalm(run) {
      if (active === 0) {
        run();
        return () => {};
      }
      waiting.add(run);
      return () => waiting.delete(run);
    },
  };
}

export interface ChunkOptions {
  /** mỗi frame chỉ làm việc trong chừng này mili giây (Web K: 6ms) */
  budgetMs?: number;
  nextFrame?: (run: () => void) => void;
  now?: () => number;
}

/**
 * Hàng đợi việc nhỏ: mỗi lúc chỉ một mẻ chạy, mỗi frame chỉ dùng budgetMs, và trước MỖI việc đều hỏi cổng.
 */
export function createCalmQueue(
  gate: HeavyGate,
  { budgetMs = 6, nextFrame = (run) => requestAnimationFrame(run), now = () => performance.now() }: ChunkOptions = {},
) {
  let tail: Promise<unknown> = Promise.resolve();

  const runBatch = <T, R>(items: readonly T[], work: (item: T) => R) =>
    new Promise<R[]>((resolve, reject) => {
      const results: R[] = [];
      let index = 0;
      const frame = () => {
        const startedAt = now();
        try {
          while (index < items.length) {
            if (gate.isBusy()) {
              gate.whenCalm(() => nextFrame(frame));
              return;
            }
            if (now() - startedAt >= budgetMs) {
              nextFrame(frame);
              return;
            }
            results.push(work(items[index++]));
          }
          resolve(results);
        } catch (error) {
          reject(error);
        }
      };
      nextFrame(frame);
    });

  return {
    /** Xếp một mẻ vào hàng. Một mẻ lỗi không làm kẹt mẻ sau. */
    add<T, R>(items: readonly T[], work: (item: T) => R): Promise<R[]> {
      const batch = tail.then(() => runBatch(items, work));
      tail = batch.catch(() => {});
      return batch;
    },
  };
}
```

:::

## Đi qua code

- **`open()` chép danh sách ra trước khi chạy.** Việc đầu tiên có thể lại mở một animation. Khi đó các việc sau phải quay về hàng chờ, chứ không được chạy nốt.
- **`gate.isBusy()` nằm trong vòng lặp**, không phải trước vòng lặp: animation có thể bắt đầu khi lô mới làm được một nửa.
- **`tail = batch.catch(() => {})`**: một mẻ lỗi không được làm kẹt mọi mẻ sau. Người gọi vẫn nhận được lỗi qua `batch`.

**Khác bản gốc:** mỗi lúc chỉ có một mẻ chạy; không dùng signal mà dùng callback thường, nên đem đi đâu cũng được.

## Edge case và cạm bẫy

- **Dữ liệu trên màn hình cũ hơn state.** Ai đọc số từ DOM trong lúc cổng đóng sẽ đọc số cũ. Luôn đọc từ state.
- **Hạn tự mở ngắn hơn animation.** Animation dài 1,5 giây mà để hạn mặc định 1 giây thì cổng mở giữa chừng. Hãy truyền thời lượng thật.
- **Đừng chặn thứ người dùng đang chờ.** Ký tự vừa gõ, nút vừa bấm phải phản hồi ngay, kể cả khi có animation.
- **Animation lặp vô tận** (con trỏ nhấp nháy, vòng xoay) không được tính là nặng, nếu không cổng đóng suốt.

## Dùng trong dự án

Với game web thì đây gần như là món hời nhất trong cả series. Hiệu ứng gộp ô, nổ mìn, lật bài đều ngắn và cần mượt, còn lưu điểm, gửi nước đi lên bảng xếp hạng hay tạo object cho ván sau thì chờ 300ms không ai biết:

```ts
const gate = createHeavyGate();
const end = gate.begin(400);
playMergeEffect().finally(end);
gate.whenCalm(() => saveGame(state));
```

Riêng nước đi trong ván 1v1 thì gửi ngay, vì đối thủ đang chờ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgHeavyGate.test.ts
import { describe, expect, it } from 'vitest';
import { createCalmQueue, createHeavyGate } from './tgHeavyGate';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('heavy gate', () => {
  it('hai animation lồng nhau: cổng chỉ mở khi cái cuối xong', () => {
    const gate = createHeavyGate();
    const log: string[] = [];
    const endA = gate.begin();
    const endB = gate.begin();
    gate.whenCalm(() => log.push('chạy'));
    endA();
    endA(); // gọi thừa không được tính hai lần
    expect(log).toEqual([]);
    endB();
    expect(log).toEqual(['chạy']);
  });

  it('quên kết thúc thì cổng tự mở khi hết hạn', async () => {
    const gate = createHeavyGate();
    gate.begin(20);
    await pause(50);
    expect(gate.isBusy()).toBe(false);
  });

  it('việc vừa chạy đóng cổng lại thì các việc sau chờ tiếp', () => {
    const gate = createHeavyGate();
    const log: string[] = [];
    let endInner = () => {};
    const end = gate.begin();
    gate.whenCalm(() => {
      log.push('a');
      endInner = gate.begin();
    });
    gate.whenCalm(() => log.push('b'));
    end();
    expect(log).toEqual(['a']);
    endInner();
    expect(log).toEqual(['a', 'b']);
  });

  it('mỗi frame không làm quá ngân sách, và các mẻ chạy lần lượt', async () => {
    let time = 0;
    let frames = 0;
    const queue = createCalmQueue(createHeavyGate(), {
      budgetMs: 6,
      now: () => time,
      nextFrame: (run) => {
        frames++;
        setTimeout(run);
      },
    });
    const log: string[] = [];
    const work = (name: string) => {
      time += 3;
      log.push(name);
    };
    await Promise.all([queue.add(['a1', 'a2', 'a3', 'a4', 'a5'], work), queue.add(['b1'], work)]);
    expect(log).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'b1']);
    expect(frames).toBe(4); // mẻ a: 2 + 2 + 1, mẻ b: 1
  });
});
```

:::

## So với thư viện và chuẩn web

- **`startTransition` của React**: hạ ưu tiên của một lần render và cho phép ngắt giữa chừng, nhưng không biết bạn đang chạy animation. Hai thứ dùng chung được.
- **`scheduler.postTask`** với mức `background`: việc nền nhường cho việc gấp, nhưng vẫn có thể chạy giữa hai khung của animation.
- **`requestIdleCallback`**: tìm khe rảnh trong từng khung. Một việc 15ms chạy trong khe 5ms vẫn làm rớt khung, nên Telegram phải ghép nó với cổng này.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) và [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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

- **#25 Cổng chờ animation, xả việc theo lô 6ms** (bài này)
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
