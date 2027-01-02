---
title: 'Học từ Telegram #27: Hai worker nói chuyện thẳng với nhau'
description: 'Khung ảnh đi thẳng từ worker giải mã sang worker vẽ qua MessageChannel, không qua luồng chính. Chuyển giao bộ nhớ, giới hạn khung đang chờ, vẽ bằng OffscreenCanvas.'
date: '2027-01-01T08:04'
series: telegram
seriesOrder: 27
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-worker-pipe.png
tags: ['telegram', 'web-worker', 'performance', 'canvas', 'offscreencanvas']
---

[Bài #12](/blogs/telegram-lottie-player) kể rằng Telegram Web giải mã sticker trong worker, gửi khung về luồng chính, rồi luồng chính vẽ. Bản mã nguồn cuối 2026 đã khác: với emoji động, khung ảnh **không đi qua luồng chính nữa**. Worker giải mã gửi thẳng cho worker vẽ, và luồng chính có bận tới đâu emoji vẫn chạy.

Thứ làm được việc đó là một API có từ rất lâu mà ít người dùng cho worker: `MessageChannel`.

> [!TIP]
> **Tóm tắt**
> - Tạo một `MessageChannel` ở luồng chính, trao mỗi đầu cho một worker. Từ đó hai worker nói chuyện trực tiếp.
> - Khung ảnh được **chuyển giao** (transfer), không sao chép: bên gửi mất quyền dùng vùng nhớ ngay khi gửi.
> - Worker vẽ giữ `OffscreenCanvas`, nên luồng chính không còn đụng tới điểm ảnh nào.
> - Cần giới hạn số khung đang chờ. Không có nó, bên giải mã nhanh hơn bên vẽ thì bộ nhớ phình tới khi tab sập.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-worker-pipe" title="Demo tg-worker-pipe" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-worker-pipe" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgWorkerPipe.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgWorkerPipe.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hai bên chạy cùng một cặp worker, chỉ khác đường đi của khung. Chọn **Làm nghẽn luồng chính**: bên "đi vòng" có khoảng hở vài trăm mili giây, bên nói thẳng gần như không đổi.

## Telegram làm thế nào?

### Trao hai đầu của kênh

Khi tạo worker vẽ, [`gpuCanvas.ts, ensureWorker`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gpuCanvas/gpuCanvas.ts#L135-L158) đi qua từng worker giải mã và nối dây. Rút gọn:

```ts
launchMediaWorkers().forEach(({ connector }) => {
  const channel = new MessageChannel();
  connector.request({
    name: 'tlottie:connectGpuCanvas', args: [channel.port1], transferables: [channel.port1],
  });
  commands.push({ type: 'connectMediaWorker', port: channel.port2 });
  ports.push(channel.port2);
});
worker.postMessage(commands, ports);
```

Có tối đa bốn worker giải mã ([`launchMediaWorkers.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/launchMediaWorkers.ts#L8)) và một worker vẽ, nên có bốn kênh đổ về một chỗ.

### Gửi khung mà không sao chép

Phía giải mã, trong [`tlottie.worker.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/tlottie/tlottie.worker.ts#L203-L209):

```ts
const { buffer } = pixels.slice();
gpuCanvasPort!.postMessage({ renderId: key, generation: gpuGeneration, frameIndex, size: imgSize, pixels: buffer }, [buffer]);
```

Vì sao lại `slice()` rồi mới chuyển giao? `pixels` là một cửa sổ nhìn vào bộ nhớ của WebAssembly. Không thể chuyển giao bộ nhớ đó, vì cả bộ giải mã đang sống trong nó. Vậy là sao chép đúng một lần, rồi từ đó về sau chuyển giao.

Trường `generation` cũng đáng để ý: sticker đổi kích thước thì tăng số thế hệ, và khung của thế hệ cũ còn đang bay trên kênh sẽ bị bỏ khi tới nơi.

### Không để GPU bị dồn việc

Trong vòng vẽ, [`gpuCanvas.worker.ts, drawFrame`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gpuCanvas/gpuCanvas.worker.ts#L470-L477) dừng lại nếu đã có hai khung GPU chưa làm xong (`MAX_FRAMES_IN_FLIGHT = 2`), và đếm lùi bằng `onSubmittedWorkDone()`. Đó là phía GPU. Còn trên kênh giữa hai worker thì mình không thấy bước xác nhận nào trong phần code đã đọc; nhịp gửi do bên yêu cầu khung quyết định.

## Bên trong trình duyệt: chuyển giao khác sao chép

`postMessage` bình thường sao chép sâu dữ liệu (structured clone). Khung 512×512 là 1MB, gửi 60 lần một giây là 60MB sao chép mỗi giây, hai lần nếu đi vòng qua luồng chính.

Chuyển giao chỉ đổi chủ vùng nhớ. Chi phí gần như không phụ thuộc kích thước, và `buffer.byteLength` ở phía gửi thành 0 ngay lập tức.

```mermaid
flowchart LR
  M["Luồng chính"] -->|"(1) tạo kênh, trao port1"| D["Worker giải mã"]
  M -->|"(1) trao port2 và OffscreenCanvas"| R["Worker vẽ"]
  D ==>|"(2) khung ảnh, chuyển giao"| R
  R -.->|"(3) đã vẽ xong"| D
  R -->|"(4) trình duyệt ghép lên trang"| S["Màn hình"]
```

Từ bước 2 trở đi luồng chính không tham gia, nên nó có bị một `JSON.parse` nặng giữ lại nửa giây cũng không sao.

## Viết lại

```ts title=src/lib/tgWorkerPipe.ts
/** Bên gửi: tối đa `maxInFlight` khung chưa được xác nhận. Quá mức thì bỏ khung, không xếp hàng. */
export function createFrameSender(port: PortLike, maxInFlight = 2) {
  let inFlight = 0;
  let dropped = 0;
  port.onmessage = (event: MessageEvent<AckMessage>) => {
    if (event.data.kind === 'ack') inFlight = Math.max(0, inFlight - 1);
  };
  return {
    /** Trả về false nếu bên kia còn bận. Gửi xong thì `pixels` ở phía này rỗng, vì bộ nhớ đã được chuyển đi. */
    send(index: number, pixels: ArrayBuffer, sentAt: number) {
      if (inFlight >= maxInFlight) {
        dropped++;
        return false;
      }
      inFlight++;
      const message: FrameMessage = { kind: 'frame', index, sentAt, pixels };
      port.postMessage(message, [pixels]);
      return true;
    },
    canSend: () => inFlight < maxInFlight,
    stats: () => ({ inFlight, dropped }),
  };
}
```

```ts title=src/lib/tgWorkerPipe.ts
/** Bên nhận: vẽ xong mới xác nhận, kể cả khi vẽ lỗi, nếu không bên gửi sẽ đứng luôn. */
export function createFrameReceiver(port: PortLike, draw: (frame: FrameMessage) => void) {
  port.onmessage = (event: MessageEvent<FrameMessage>) => {
    if (event.data.kind !== 'frame') return;
    try {
      draw(event.data);
    } finally {
      const ack: AckMessage = { kind: 'ack' };
      port.postMessage(ack, []);
    }
  };
}
```

Còn việc nối dây thì chỉ có ba dòng:

```ts title=src/lib/tgWorkerPipe.ts
/** Trao cho mỗi worker một đầu của kênh. Sau dòng này luồng chính không còn đứng giữa. */
export function connectWorkers(producer: Worker, consumer: Worker) {
  const { port1, port2 } = new MessageChannel();
  producer.postMessage({ kind: 'connect', port: port1 }, [port1]);
  consumer.postMessage({ kind: 'connect', port: port2 }, [port2]);
}
```

::: spoiler Xem toàn bộ src/lib/tgWorkerPipe.ts

```ts title=src/lib/tgWorkerPipe.ts
/**
 * Nối thẳng hai Web Worker bằng MessageChannel để dữ liệu không đi vòng qua luồng chính, theo cách
 * Telegram Web A nối worker giải mã sticker với worker vẽ WebGPU (lib/gpuCanvas). Viết lại từ đầu,
 * thêm phần "bên nhận báo đã xong" để bên gửi không đổ khung nhanh hơn mức bên kia kịp vẽ.
 */
export interface FrameMessage {
  kind: 'frame';
  index: number;
  sentAt: number;
  pixels: ArrayBuffer;
}
interface AckMessage {
  kind: 'ack';
}

/** Phần của MessagePort mà hai hàm dưới cần: Worker, MessagePort và port giả trong test đều hợp. */
export interface PortLike {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

/** Bên gửi: tối đa `maxInFlight` khung chưa được xác nhận. Quá mức thì bỏ khung, không xếp hàng. */
export function createFrameSender(port: PortLike, maxInFlight = 2) {
  let inFlight = 0;
  let dropped = 0;
  port.onmessage = (event: MessageEvent<AckMessage>) => {
    if (event.data.kind === 'ack') inFlight = Math.max(0, inFlight - 1);
  };
  return {
    /** Trả về false nếu bên kia còn bận. Gửi xong thì `pixels` ở phía này rỗng, vì bộ nhớ đã được chuyển đi. */
    send(index: number, pixels: ArrayBuffer, sentAt: number) {
      if (inFlight >= maxInFlight) {
        dropped++;
        return false;
      }
      inFlight++;
      const message: FrameMessage = { kind: 'frame', index, sentAt, pixels };
      port.postMessage(message, [pixels]);
      return true;
    },
    canSend: () => inFlight < maxInFlight,
    stats: () => ({ inFlight, dropped }),
  };
}

/** Bên nhận: vẽ xong mới xác nhận, kể cả khi vẽ lỗi, nếu không bên gửi sẽ đứng luôn. */
export function createFrameReceiver(port: PortLike, draw: (frame: FrameMessage) => void) {
  port.onmessage = (event: MessageEvent<FrameMessage>) => {
    if (event.data.kind !== 'frame') return;
    try {
      draw(event.data);
    } finally {
      const ack: AckMessage = { kind: 'ack' };
      port.postMessage(ack, []);
    }
  };
}

/** Trao cho mỗi worker một đầu của kênh. Sau dòng này luồng chính không còn đứng giữa. */
export function connectWorkers(producer: Worker, consumer: Worker) {
  const { port1, port2 } = new MessageChannel();
  producer.postMessage({ kind: 'connect', port: port1 }, [port1]);
  consumer.postMessage({ kind: 'connect', port: port2 }, [port2]);
}
```

:::

## Đi qua code

- **`postMessage(ack, [])`** trong `finally`: vẽ lỗi vẫn phải xác nhận. Thiếu nó, một khung hỏng làm bên gửi đứng chờ mãi.
- **Quá mức thì bỏ khung, không xếp hàng.** Với animation, khung cũ vô giá trị. Với dữ liệu không được mất (âm thanh, file) thì phải làm ngược lại: dừng nguồn.
- **Gán `port.onmessage`** tự khởi động port. Nếu dùng `addEventListener('message')` trên `MessagePort` thì phải gọi thêm `port.start()`, lỗi kinh điển khiến kênh im lặng hoàn toàn.

**Khác bản gốc:** có bước xác nhận giữa hai worker; vẽ bằng canvas 2D thay vì WebGPU.

## Edge case và cạm bẫy

- **`transferControlToOffscreen()` chỉ gọi được một lần.** React chạy effect hai lần ở StrictMode, nên demo tạo canvas mới trong mỗi lần effect chạy.
- **Worker vẽ bị terminate thì canvas chết theo.** Không lấy lại quyền vẽ được, phải thay phần tử canvas.
- **Port không tự đóng khi worker kia chết.** Bên còn sống không nhận được gì cả. Bài [biết bên kia đã chết](/blogs/telegram-web-locks-peer-alive) nói cách phát hiện.
- **Chữ và font trong worker:** `OffscreenCanvas` không thấy font khai báo trong CSS của trang, phải nạp bằng `FontFace` trong worker.

## Dùng trong dự án

Game có vật lý hoặc AI đối thủ nên nằm ở một worker, phần vẽ ở worker khác. Thường người ta cho cả hai báo về luồng chính, và luồng chính thành nút cổ chai dù không làm gì có ích. Nối thẳng chúng:

```ts
const physics = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' });
const render = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
connectWorkers(physics, render);
```

three.js chạy được trong worker với `OffscreenCanvas`. Luồng chính chỉ còn nhận thao tác chạm và gửi cho worker vật lý.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgWorkerPipe.test.ts
import { describe, expect, it } from 'vitest';
import { createFrameReceiver, createFrameSender, type PortLike } from './tgWorkerPipe';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const frame = () => new Uint8Array([1, 2, 3, 4]).buffer;

describe('worker pipe', () => {
  it('chuyển hẳn bộ nhớ sang bên kia, không sao chép', async () => {
    const { port1, port2 } = new MessageChannel();
    const got: number[] = [];
    createFrameReceiver(port2 as PortLike, (message) => got.push(message.pixels.byteLength));
    const sender = createFrameSender(port1 as PortLike);
    const pixels = frame();
    expect(sender.send(0, pixels, 0)).toBe(true);
    expect(pixels.byteLength).toBe(0);
    await pause(20);
    expect(got).toEqual([4]);
    port1.close();
  });

  it('bên nhận chưa kịp vẽ thì bỏ khung, vẽ xong lại gửi được', async () => {
    const { port1, port2 } = new MessageChannel();
    const sender = createFrameSender(port1 as PortLike, 2);
    const results = [0, 1, 2].map((index) => sender.send(index, frame(), 0));
    expect(results).toEqual([true, true, false]);
    expect(sender.stats()).toEqual({ inFlight: 2, dropped: 1 });
    createFrameReceiver(port2 as PortLike, () => {});
    await pause(20);
    expect(sender.canSend()).toBe(true);
    port1.close();
  });

  it('vẽ lỗi vẫn phải xác nhận, nếu không bên gửi đứng luôn', () => {
    const sent: unknown[] = [];
    const port: PortLike = { onmessage: null, postMessage: (message) => sent.push(message) };
    createFrameReceiver(port, () => {
      throw new Error('mất context');
    });
    const event = { data: { kind: 'frame' } } as MessageEvent;
    expect(() => port.onmessage?.(event)).toThrow();
    expect(sent).toEqual([{ kind: 'ack' }]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`SharedArrayBuffer`**: hai worker cùng đọc ghi một vùng nhớ, không cần gửi gì. Nhanh nhất, nhưng trang phải bật cách ly nguồn gốc (COOP và COEP), và nhiều thứ nhúng từ bên ngoài sẽ hỏng.
- **Comlink** cho phép truyền một port qua lời gọi hàm, nên cũng nối được hai worker, với cú pháp dễ chịu hơn.
- **`VideoFrame` và `ImageBitmap`** cũng chuyển giao được. Nếu nguồn là video hoặc ảnh thì dùng chúng, khỏi đọc điểm ảnh về CPU.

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
- **#27 Worker nối thẳng worker bằng MessageChannel** (bài này)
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
