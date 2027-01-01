---
title: 'Học từ Telegram #67: Tính bố cục chữ ở luồng khác, luồng chính chỉ việc áp dụng'
description: 'Đo chữ của nghìn tin nhắn là việc chậm nhất khi mở một chat dài. Telegram iOS tách mỗi khung giao diện thành hai nửa, một nửa tính ở luồng nền và một nửa áp dụng. Viết lại với OffscreenCanvas trong worker.'
date: '2027-01-01T14:16'
series: telegram
seriesOrder: 67
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-async-layout.png
tags: ['telegram', 'performance', 'web-worker', 'text', 'layout', 'canvas']
---

Muốn cuộn đúng thì phải biết mỗi tin cao bao nhiêu. Muốn biết cao bao nhiêu thì phải đo chữ: từng từ rộng mấy điểm, xuống dòng ở đâu. Với 3.000 tin, việc đó làm luồng chính đứng 217 ms trên máy tôi đo. Đủ để mất một nhịp cuộn mà ai cũng thấy.

Việc đo chữ không đụng gì tới màn hình. Nó chỉ là tính toán. Vậy sao phải làm trên luồng vẽ?

> [!TIP]
> **Tóm tắt**
> - Tách mỗi thành phần thành hai bước: **tính** (thuần, chạy ở đâu cũng được) và **áp dụng** (chạm vào màn hình, rất ngắn).
> - Kết quả của bước tính là dữ liệu bất biến. Gửi qua lại giữa các luồng thoải mái.
> - Đầu vào không đổi thì trả lại đúng kết quả cũ và bỏ qua bước áp dụng.
> - Người dùng đổi ý giữa chừng thì bỏ kết quả cũ, không xếp hàng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-async-layout" title="Demo tg-async-layout" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-async-layout" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgTextLayout.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgTextLayout.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Nhìn chấm tròn đang chạy rồi bấm **Đo**. Lần đầu tính trên luồng chính: chấm đứng lại. Lần sau tính trong worker: chấm chạy tiếp như không có gì.

## Telegram làm thế nào?

### Một hàm trả về một hàm

Cả giao diện của Telegram iOS viết theo một khuôn. [TextNode.asyncLayout](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Display/Source/TextNode.swift#L2951-L2951) có chữ ký lạ mắt:

```swift
public static func asyncLayout(_ maybeNode: TextNode?)
  -> (TextNodeLayoutArguments)
  -> (TextNodeLayout, () -> TextNode)
```

Đọc từ trái sang:

1. Đưa vào khung chữ đang có (hoặc không có gì). Nó chụp lại bố cục cũ.
2. Nhận một hàm. Gọi hàm đó với chữ, phông, bề rộng, **ở bất cứ luồng nào**.
3. Nhận hai thứ: bố cục đã tính (để biết kích thước ngay) và một hàm `apply` để gọi sau, trên luồng chính.

Bước 2 mới là phần nặng. Ở đó, [nếu mọi đầu vào y hệt lần trước](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Display/Source/TextNode.swift#L2958-L2987) thì nó trả lại chính bố cục cũ và để `updated = false`. Khi áp dụng, `updated = false` nghĩa là [không vẽ lại gì](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Display/Source/TextNode.swift#L2994-L3003).

### Cả tin nhắn cũng vậy

Một tin nhắn là nhiều khung lồng nhau: tên, trích dẫn, ảnh, chữ, giờ. Mỗi khung có `asyncLayout` của nó, và khung cha gọi của khung con. Nên cả tin cũng tính xong ở luồng nền. [ChatMessageItemImpl](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/Chat/ChatMessageItemImpl/Sources/ChatMessageItemImpl.swift#L392-L431) cho thấy chỗ chuyển luồng:

```swift
if Thread.isMainThread {
    async {
        configure()
    }
} else {
    configure()
}
```

Bên trong `configure`, tính xong mới quay về: `Queue.mainQueue().async { completion(...) }`.

Danh sách có quyền chọn. [ListView](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Display/Source/ListView.swift#L1909-L1958) nhận cờ `synchronous`: cuộn bình thường thì làm nền, còn khi bắt buộc phải có ngay (mở chat lần đầu, chụp ảnh chuyển cảnh) thì làm luôn tại chỗ. Cùng một code, không có bản thứ hai.

## Cơ chế bên dưới

```mermaid
sequenceDiagram
  participant M as Luồng chính
  participant W as Worker
  M->>W: chữ, phông, bề rộng của 3.000 tin
  Note over M: vẫn vẽ 60 khung mỗi giây
  Note over W: đo từng từ, chọn chỗ xuống dòng
  W->>M: dòng nào chứa gì, cao bao nhiêu
  M->>M: vẽ các tin đang thấy
```

Trên web, DOM không đi qua được worker. Nhưng `OffscreenCanvas` có `measureText`, và worker dùng chung bộ phông của trang (phông hệ thống; phông tải về thì phải nạp lại, xem phần dưới).

Đo trong Chromium trên máy ảo, 3.000 tin dài 10 tới 79 từ:

| | luồng chính đứng lâu nhất | tới khi có chữ |
| --- | --- | --- |
| tính trên luồng chính | 217 ms | 228 ms |
| tính trong worker | 16,7 ms | 109 ms |

16,7 ms là đúng một khung hình, tức là không đứng. Cột thứ hai đừng vội tin: lần đo sau được hưởng bộ nhớ đệm phông đã ấm. Worker **không** làm phép tính nhanh hơn, nó chỉ dọn phép tính ra khỏi đường.

## Viết lại

```ts title=src/lib/tgTextLayout.ts
/** previous: bố cục đang dùng. Đầu vào y hệt thì trả lại chính nó, không tính gì. */
export function layoutText(ctx: Context, input: LayoutInput, previous?: TextLayout): TextLayout {
  if (previous && same(previous, input)) return previous;
  ctx.font = input.font;
  const space = ctx.measureText(' ').width;
  const lines: string[] = [];
  let widest = 0;
  for (const paragraph of input.text.split('\n')) {
    let line = '';
    let lineWidth = 0;
    for (const word of paragraph.split(' ')) {
      const wordWidth = ctx.measureText(word).width;
      if (line && lineWidth + space + wordWidth > input.maxWidth) {
        lines.push(line);
        widest = Math.max(widest, lineWidth);
        line = word;
        lineWidth = wordWidth;
      } else {
        lineWidth += (line ? space : 0) + wordWidth;
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
    widest = Math.max(widest, lineWidth);
  }
  return { ...input, lines, width: Math.ceil(widest), height: lines.length * input.lineHeight };
}

/** Phần chạy trên luồng chính: chỉ còn vẽ từng dòng ở toạ độ có sẵn. */
export function drawLayout(ctx: Context, layout: TextLayout, x: number, y: number) {
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  layout.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * layout.lineHeight));
}

compute(inputs: LayoutInput[]) {
  const job = ++this.latest;
  return new Promise<TextLayout[] | undefined>((resolve, reject) => {
    const onMessage = ({ data }: MessageEvent<{ job: number; layouts: TextLayout[] }>) => {
      if (data.job !== job) return;
      this.worker.removeEventListener('message', onMessage);
      resolve(job === this.latest ? data.layouts : undefined);
    };
    this.worker.addEventListener('message', onMessage);
    this.worker.addEventListener('error', (event) => reject(new Error(event.message)), { once: true });
    this.worker.postMessage({ job, inputs });
  });
}
```

::: spoiler Xem toàn bộ src/lib/tgTextLayout.ts

```ts title=src/lib/tgTextLayout.ts
/**
 * Tính bố cục chữ tách khỏi việc đưa nó lên màn hình. Phần tính không đụng DOM nên chạy được trong worker; phần áp dụng
 * chỉ vẽ những con số đã có. Theo ý tưởng asyncLayout của TextNode trong Telegram iOS. Viết lại từ đầu.
 */
export interface LayoutInput {
  text: string;
  font: string;
  lineHeight: number;
  maxWidth: number;
}

/** Dữ liệu thuần: gửi qua postMessage được, và không bao giờ bị sửa sau khi tính xong. */
export interface TextLayout extends LayoutInput {
  lines: string[];
  width: number;
  height: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const same = (a: LayoutInput, b: LayoutInput) =>
  a.text === b.text && a.font === b.font && a.maxWidth === b.maxWidth && a.lineHeight === b.lineHeight;

/** previous: bố cục đang dùng. Đầu vào y hệt thì trả lại chính nó, không tính gì. */
export function layoutText(ctx: Context, input: LayoutInput, previous?: TextLayout): TextLayout {
  if (previous && same(previous, input)) return previous;
  ctx.font = input.font;
  const space = ctx.measureText(' ').width;
  const lines: string[] = [];
  let widest = 0;
  for (const paragraph of input.text.split('\n')) {
    let line = '';
    let lineWidth = 0;
    for (const word of paragraph.split(' ')) {
      const wordWidth = ctx.measureText(word).width;
      if (line && lineWidth + space + wordWidth > input.maxWidth) {
        lines.push(line);
        widest = Math.max(widest, lineWidth);
        line = word;
        lineWidth = wordWidth;
      } else {
        lineWidth += (line ? space : 0) + wordWidth;
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
    widest = Math.max(widest, lineWidth);
  }
  return { ...input, lines, width: Math.ceil(widest), height: lines.length * input.lineHeight };
}

/** Phần chạy trên luồng chính: chỉ còn vẽ từng dòng ở toạ độ có sẵn. */
export function drawLayout(ctx: Context, layout: TextLayout, x: number, y: number) {
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  layout.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * layout.lineHeight));
}

/** Gọi worker và luôn lấy kết quả mới nhất: đổi bề rộng ba lần liên tiếp thì hai lần đầu bị bỏ. */
export class LayoutQueue {
  private worker = new Worker(new URL('./tgTextLayout.worker.ts', import.meta.url), { type: 'module' });
  private latest = 0;

  compute(inputs: LayoutInput[]) {
    const job = ++this.latest;
    return new Promise<TextLayout[] | undefined>((resolve, reject) => {
      const onMessage = ({ data }: MessageEvent<{ job: number; layouts: TextLayout[] }>) => {
        if (data.job !== job) return;
        this.worker.removeEventListener('message', onMessage);
        resolve(job === this.latest ? data.layouts : undefined);
      };
      this.worker.addEventListener('message', onMessage);
      this.worker.addEventListener('error', (event) => reject(new Error(event.message)), { once: true });
      this.worker.postMessage({ job, inputs });
    });
  }

  close() {
    this.worker.terminate();
  }
}
```

:::

::: spoiler Xem toàn bộ src/lib/tgTextLayout.worker.ts

```ts title=src/lib/tgTextLayout.worker.ts
/// <reference lib="webworker" />
import { layoutText, type LayoutInput } from './tgTextLayout';

const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;

self.addEventListener('message', ({ data }: MessageEvent<{ job: number; inputs: LayoutInput[] }>) => {
  self.postMessage({ job: data.job, layouts: data.inputs.map((input) => layoutText(ctx, input)) });
});
```

:::

## Đi qua code

- **`layoutText` nhận `ctx` từ ngoài.** Nhờ vậy nó chạy được cả ở hai nơi, và test được bằng một `ctx` giả trả về "mỗi chữ 10 điểm".
- **Trả lại đúng `previous`.** So sánh bằng `===` là biết có cần vẽ lại không. Đây là bản dịch của `updated = false`.
- **`TextLayout` là dữ liệu thuần.** Không có hàm, không có tham chiếu tới canvas. `postMessage` chép nó sang được.
- **`latest` bỏ kết quả cũ.** Kéo cửa sổ thì bề rộng đổi liên tục. Chỉ kết quả của lần gọi cuối được dùng, các lần trước nhận `undefined`.
- **Vẽ không đo gì nữa.** `drawLayout` gọi `fillText` ở toạ độ có sẵn.

**Khác bản gốc:** TextNode xử lý chữ từ phải sang trái, emoji động, cắt bớt với dấu ba chấm, và dùng CoreText để chọn chỗ xuống dòng. Bản này chỉ tách theo dấu cách, không hợp cho tiếng Trung, tiếng Nhật hay tiếng Thái.

## Edge case và cạm bẫy

- **Đo ở worker mà hiện bằng DOM** thì có thể lệch. Trình duyệt áp dụng kerning qua cả dấu cách và làm tròn khác. Nếu hiện bằng DOM, chỉ nên coi số đo là **ước lượng** chiều cao, rồi sửa lại khi tin hiện ra.
- **Phông tải về.** Worker có bộ phông riêng, phải `new FontFace(...)` rồi `self.fonts.add(...)` trong worker. Quên bước này thì nó đo bằng phông dự phòng và mọi dòng đều sai.
- **Chép dữ liệu cũng tốn.** 3.000 tin là vài trăm KB. Với 20 tin thì tính luôn trên luồng chính còn nhanh hơn một vòng gửi nhận.
- **Hai lần vẽ.** Trong lúc chờ phải có gì đó trên màn hình. Giữ bố cục cũ, đừng xoá trắng.

## Dùng trong dự án

Ý "tính trước, áp dụng sau" hữu ích kể cả khi không có worker. Tách được nửa tính ra thành hàm thuần thì bạn có thể: lưu lại kết quả, test không cần trình duyệt, và cắt nhỏ ra nhiều khung hình. React làm chính điều này ở quy mô lớn: giai đoạn render có thể ngắt quãng, giai đoạn commit thì không.

Worker đáng dùng khi bạn vẽ chữ lên canvas: bảng tính, trình soạn sơ đồ, biểu đồ nghìn nhãn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgTextLayout.test.ts
import { describe, expect, it } from 'vitest';
import { layoutText } from './tgTextLayout';

// mỗi ký tự rộng 10, để tính nhẩm được
const ctx = { font: '', measureText: (text: string) => ({ width: text.length * 10 }) } as unknown as CanvasRenderingContext2D;
const input = { text: 'một hai ba\nbốn', font: '15px sans-serif', lineHeight: 20, maxWidth: 75 };

describe('layoutText', () => {
  it('ngắt dòng theo từ và theo xuống dòng', () => {
    const layout = layoutText(ctx, input);
    expect(layout.lines).toEqual(['một hai', 'ba', 'bốn']);
    expect([layout.width, layout.height]).toEqual([70, 60]);
  });
  it('đầu vào không đổi thì trả lại đúng object cũ', () => {
    const layout = layoutText(ctx, input);
    expect(layoutText(ctx, { ...input }, layout)).toBe(layout);
    expect(layoutText(ctx, { ...input, maxWidth: 500 }, layout) === layout).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **[Bài 27](/blogs/telegram-worker-to-worker-port)** và **[Facebook về worker](/blogs/facebook-jpeg-resize-worker-pool)** cũng đẩy việc ra luồng khác. Điểm riêng ở đây là khuôn hai nửa, không phải cái worker.
- **`content-visibility: auto`** ([bài 66](/blogs/telegram-css-contain)) để trình duyệt tự bỏ qua bố cục của tin ngoài màn hình. Dùng DOM thì thử nó trước.
- **Pretext** và các thư viện đo chữ bằng canvas giải cùng bài toán, có hỗ trợ ngôn ngữ không dùng dấu cách.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính** (bài này)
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
