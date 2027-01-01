---
title: 'Học từ Telegram #40: Chữ hiện từng từ mà ô soạn không bị đụng tới'
description: 'Chữ AI viết lại hiện dần từng từ ngay trong ô soạn tin. Telegram Web A đo từng từ bằng Range rồi diễn trên một lớp phủ, chữ thật nằm yên bên dưới.'
date: '2027-01-01T08:30'
series: telegram
seriesOrder: 40
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-word-reveal.png
tags: ['telegram', 'animation', 'dom', 'editor', 'ai']
---

Telegram Web A có nút nhờ AI viết lại tin đang soạn. Chữ cũ tan đi, chữ mới hiện ra từng từ, mỗi từ mờ rồi rõ dần. Làm hiệu ứng đó trong một `<div>` bình thường thì dễ: bọc mỗi từ bằng một `<span>`. Nhưng đây là **ô soạn tin**, người dùng có thể gõ ngay vào giữa lúc hiệu ứng đang chạy. Bọc `<span>` vào đó thì con trỏ nhảy, nội dung gửi đi lẫn thẻ lạ, lịch sử hoàn tác hỏng.

Nên họ không đụng vào ô soạn. Chữ thật nằm yên, bị làm trong suốt, và một **lớp phủ giống hệt** diễn thay nó trong chưa tới một giây.

> [!TIP]
> **Tóm tắt**
> - Dùng `Range.getClientRects()` đo chỗ đứng của từng từ trong chữ thật, không cần bọc thẻ.
> - Vẽ mỗi từ bằng một `<span>` tuyệt đối trên lớp phủ, chạy animation ở đó, xong thì gỡ cả lớp.
> - Tổng thời gian **cố định**: đoạn dài thì các từ chồng lên nhau nhiều hơn, không bắt người ta chờ lâu hơn.
> - Quá nhiều từ thì gộp theo **dòng**, để không có vài trăm animation cùng lúc.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-word-reveal" title="Demo tg-word-reveal" loading="lazy" style="height: 620px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-word-reveal" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgWordReveal.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgWordReveal.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Viết lại** rồi bôi đen chữ ngay lúc nó đang hiện: chọn được, vì chữ thật ở đó từ đầu. Chọn **Đoạn dài** để thấy nó chuyển sang hiện theo dòng.

## Telegram làm thế nào?

### Bốn bước, và thứ tự của chúng

[`aiRewriteReveal.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/helpers/aiRewriteReveal.ts#L38-L42) trả về bốn hàm: `hold`, `measure`, `play`, `destroy`.

```mermaid
sequenceDiagram
  participant C as Chữ cũ trong ô
  participant L as Lớp phủ
  participant N as Chữ mới trong ô
  Note over C: đo vị trí chữ cũ
  C->>L: hold: dựng bản sao chữ cũ, ẩn chữ thật
  Note over N: đổi nội dung ô soạn
  N->>L: measure: đo vị trí chữ mới
  Note over L: play: chữ cũ tan, chữ mới hiện từng từ
  L->>N: destroy: gỡ lớp phủ, hiện chữ thật
```

Chữ cũ phải đo **trước** khi đổi nội dung, chữ mới phải đo **sau**. [`Composer.tsx`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/Composer.tsx#L2216-L2223) xếp việc đo vào pha đo và việc sửa vào pha ghi, đúng kỷ luật ở [bài #26](/blogs/telegram-strict-dom-phases).

### Đo từng từ bằng Range

[`measureText`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/helpers/aiRewriteReveal.ts#L127-L170) đi qua các text node, tìm từng cụm ký tự không phải khoảng trắng, đặt một `Range` lên đó và hỏi toạ độ. Kiểu chữ đọc bằng `getComputedStyle`, và được nhớ lại theo thẻ cha: 40 từ trong cùng một đoạn chỉ đọc một lần.

Từ dài bị bẻ làm hai dòng thì `getClientRects()` trả về hai hình chữ nhật. [`splitByLines`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/helpers/aiRewriteReveal.ts#L176-L199) khi đó dò từng ký tự để biết bẻ ở đâu. Chậm, nhưng chỉ chạy cho từ bị bẻ.

### Giới hạn 48 mảnh

`MAX_WORDS = 48`. Nhiều hơn thì gộp các từ cùng dòng thành một mảnh. Mỗi mảnh của họ có ba phần tử và bốn animation, kèm `filter: blur`, nên con số này không phải để cho đẹp.

## Bên trong trình duyệt: vì sao lớp phủ rẻ

Chữ thật đã được tính layout và không đổi nữa. Lớp phủ gồm các phần tử `position: absolute`, nên thêm hay bớt chúng không đẩy gì xung quanh. Animation chỉ dùng `opacity`, `transform` và `filter`, không cái nào cần tính lại layout.

Phần đắt còn lại là `blur`: bán kính càng lớn, vùng càng rộng thì càng tốn GPU. Vùng ở đây chỉ bằng một từ nên chấp nhận được. Gộp theo dòng thì mỗi vùng lớn hơn, nhưng số lượng giảm mạnh.

## Viết lại

Đo:

```ts title=src/lib/tgWordReveal.ts
/** Toạ độ trả về tính từ góc trong (sau viền) của `host`, đúng gốc mà `position: absolute; inset: 0` dùng. */
export function measureWords(root: HTMLElement, host: HTMLElement): Piece[] {
  const hostRect = host.getBoundingClientRect();
  const originLeft = hostRect.left + host.clientLeft;
  const originTop = hostRect.top + host.clientTop;
  const pieces: Piece[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      // từ dài bị bẻ giữa dòng có nhiều hình chữ nhật: lấy hình đầu, đủ tốt cho một hiệu ứng ngắn
      const rect = range.getClientRects()[0];
      if (!rect?.width) continue;
      pieces.push({
        text: match[0],
        left: rect.left - originLeft,
        top: rect.top - originTop,
        width: rect.width,
        height: rect.height,
      });
    }
  }
  return pieces;
}
```

Lịch chạy:

```ts title=src/lib/tgWordReveal.ts
/**
 * Lịch chạy: tổng thời gian cố định, nên đoạn dài thì các từ chồng lên nhau nhiều hơn
 * chứ không bắt người dùng chờ lâu hơn.
 */
export function planDelays(count: number, spreadMs = 700) {
  const gap = count > 1 ? spreadMs / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => Math.round(i * gap));
}
```

Và diễn:

```ts title=src/lib/tgWordReveal.ts
/**
 * Gọi NGAY SAU khi chữ mới đã nằm trong `root`, trước khi trình duyệt vẽ (useLayoutEffect).
 * `host` là nơi đặt lớp phủ, phải có position khác static. Mặc định là phần tử cha.
 */
export function revealWords(
  root: HTMLElement,
  { host = root.parentElement ?? root, spreadMs = 700, maxWords = MAX_WORDS } = {},
) {
  const words = measureWords(root, host);
  const pieces = words.length <= maxWords ? words : mergeByLine(words);
  const delays = planDelays(pieces.length, spreadMs);

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true'); // trình đọc màn hình chỉ đọc chữ thật
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;color:var(--text)';
  for (const [i, piece] of pieces.entries()) {
    const span = document.createElement('span');
    span.textContent = piece.text;
    span.style.cssText = `position:absolute;white-space:pre;left:${piece.left}px;top:${piece.top}px;height:${piece.height}px;line-height:${piece.height}px`;
    span.animate(
      [
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px)' },
        { opacity: 1, filter: 'blur(0)', transform: 'none' },
      ],
      { duration: WORD_MS, delay: delays[i], easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'both' },
    );
    layer.appendChild(span);
  }
  // làm trong suốt thay vì visibility: hidden, để con trỏ và vùng chọn vẫn hoạt động
  root.style.color = 'transparent';
  host.appendChild(layer);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    layer.remove();
    root.style.color = '';
  };
  const timer = setTimeout(finish, (delays[delays.length - 1] ?? 0) + WORD_MS);
  return { finish, pieces: pieces.length };
}
```

::: spoiler Xem toàn bộ src/lib/tgWordReveal.ts

```ts title=src/lib/tgWordReveal.ts
/**
 * Hiện chữ mới theo từng từ khi AI viết lại một đoạn văn, mà chữ thật vẫn nằm yên trong ô soạn. Ý tưởng từ
 * Telegram Web A (components/common/helpers/aiRewriteReveal.ts). Viết lại từ đầu, hiệu ứng và số đo riêng.
 *
 * Cách làm: đo chỗ đứng của từng từ bằng Range, vẽ một lớp phủ gồm các <span> đặt đúng chỗ đó, chạy animation
 * trên lớp phủ, xong thì gỡ. Chữ thật chỉ bị làm trong suốt trong lúc ấy.
 */
export interface Piece {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Nhiều từ quá thì gộp theo dòng: vài trăm lớp animation cùng lúc là quá nặng. */
export const MAX_WORDS = 60;

export function mergeByLine(pieces: readonly Piece[]): Piece[] {
  const lines: Piece[] = [];
  for (const piece of pieces) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - piece.top) < 1) {
      last.text += ` ${piece.text}`;
      last.width = piece.left + piece.width - last.left;
    } else {
      lines.push({ ...piece });
    }
  }
  return lines;
}

/**
 * Lịch chạy: tổng thời gian cố định, nên đoạn dài thì các từ chồng lên nhau nhiều hơn
 * chứ không bắt người dùng chờ lâu hơn.
 */
export function planDelays(count: number, spreadMs = 700) {
  const gap = count > 1 ? spreadMs / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => Math.round(i * gap));
}

/** Toạ độ trả về tính từ góc trong (sau viền) của `host`, đúng gốc mà `position: absolute; inset: 0` dùng. */
export function measureWords(root: HTMLElement, host: HTMLElement): Piece[] {
  const hostRect = host.getBoundingClientRect();
  const originLeft = hostRect.left + host.clientLeft;
  const originTop = hostRect.top + host.clientTop;
  const pieces: Piece[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      // từ dài bị bẻ giữa dòng có nhiều hình chữ nhật: lấy hình đầu, đủ tốt cho một hiệu ứng ngắn
      const rect = range.getClientRects()[0];
      if (!rect?.width) continue;
      pieces.push({
        text: match[0],
        left: rect.left - originLeft,
        top: rect.top - originTop,
        width: rect.width,
        height: rect.height,
      });
    }
  }
  return pieces;
}

const WORD_MS = 260;

/**
 * Gọi NGAY SAU khi chữ mới đã nằm trong `root`, trước khi trình duyệt vẽ (useLayoutEffect).
 * `host` là nơi đặt lớp phủ, phải có position khác static. Mặc định là phần tử cha.
 */
export function revealWords(
  root: HTMLElement,
  { host = root.parentElement ?? root, spreadMs = 700, maxWords = MAX_WORDS } = {},
) {
  const words = measureWords(root, host);
  const pieces = words.length <= maxWords ? words : mergeByLine(words);
  const delays = planDelays(pieces.length, spreadMs);

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true'); // trình đọc màn hình chỉ đọc chữ thật
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;color:var(--text)';
  for (const [i, piece] of pieces.entries()) {
    const span = document.createElement('span');
    span.textContent = piece.text;
    span.style.cssText = `position:absolute;white-space:pre;left:${piece.left}px;top:${piece.top}px;height:${piece.height}px;line-height:${piece.height}px`;
    span.animate(
      [
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px)' },
        { opacity: 1, filter: 'blur(0)', transform: 'none' },
      ],
      { duration: WORD_MS, delay: delays[i], easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'both' },
    );
    layer.appendChild(span);
  }
  // làm trong suốt thay vì visibility: hidden, để con trỏ và vùng chọn vẫn hoạt động
  root.style.color = 'transparent';
  host.appendChild(layer);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    layer.remove();
    root.style.color = '';
  };
  const timer = setTimeout(finish, (delays[delays.length - 1] ?? 0) + WORD_MS);
  return { finish, pieces: pieces.length };
}
```

:::

## Đi qua code

- **`color: transparent`, không phải `visibility: hidden`.** Chữ trong suốt vẫn bôi đen, đặt con trỏ và copy được.
- **`aria-hidden`** cho lớp phủ, nếu không trình đọc màn hình đọc nội dung hai lần.
- **`useLayoutEffect` ở nơi gọi.** Chữ mới đã nằm trong DOM nhưng chưa được vẽ. Dùng `useEffect` thì có thể thấy chữ mới loé lên một khung rồi mới biến mất để diễn lại.
- **`finish()` gọi bao nhiêu lần cũng được.** Gõ phím, bấm gửi, rời trang đều chỉ cần gọi nó.

**Khác bản gốc:** không có phần chữ cũ tan đi và phần chữ phát sáng; không chép kiểu chữ riêng của từng thẻ, nên lớp phủ chỉ đúng khi cả đoạn cùng một kiểu.

## Edge case và cạm bẫy

- **Người dùng gõ giữa chừng.** Vị trí đã đo sai ngay. Gọi `finish()` ở sự kiện `beforeinput`.
- **Ô soạn cuộn được.** Lớp phủ phải nằm trong vùng cuộn để trôi theo chữ. Với chữ cũ, Telegram bỏ qua mọi từ nằm ngoài phần đang thấy.
- **Font chữ nối nét** (Ả Rập) hay cặp chữ dính nhau: tách theo từ thì an toàn, tách theo từng ký tự thì vỡ hình.
- **Người dùng tắt hiệu ứng.** Kiểm tra `prefers-reduced-motion` và bỏ qua toàn bộ, chữ thật vốn đã ở đó.

## Dùng trong dự án

Cái khung "chữ thật nằm yên, lớp phủ diễn thay" dùng được cho nhiều thứ ngoài AI:

- Điểm số nhảy trong game: số thật đổi ngay, để logic và trình đọc màn hình luôn đúng, còn lớp phủ diễn con số bay lên.
- Tiêu đề bài blog hiện theo từng từ mà HTML vẫn sạch, tốt cho SEO.
- Kết quả dịch hiện dần trong một ô nhập có sẵn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgWordReveal.test.ts
import { describe, expect, it } from 'vitest';
import { mergeByLine, planDelays, type Piece } from './tgWordReveal';

const word = (text: string, left: number, top: number): Piece => ({ text, left, top, width: 30, height: 20 });

describe('word reveal', () => {
  it('đoạn ngắn hay dài cũng xong trong cùng một khoảng thời gian', () => {
    expect(planDelays(3, 700)).toEqual([0, 350, 700]);
    const many = planDelays(50, 700);
    expect(many[many.length - 1]).toBe(700);
    expect(planDelays(1, 700)).toEqual([0]);
    expect(planDelays(0, 700)).toEqual([]);
  });

  it('gộp các từ cùng dòng thành một mảnh, không đụng tới dữ liệu vào', () => {
    const words = [word('Xin', 0, 0), word('chào', 40, 0.4), word('bạn', 0, 20)];
    const lines = mergeByLine(words);
    expect(lines.map((line) => line.text)).toEqual(['Xin chào', 'bạn']);
    expect(lines[0].width).toBe(70);
    expect(words[0].text).toBe('Xin');
  });
});
```

:::

Phần đo cần trình duyệt thật. Những phần có logic (gộp dòng, xếp lịch) đã tách thành hàm thuần để test được.

## So với thư viện và chuẩn web

- **GSAP SplitText** bọc từng từ, từng chữ bằng thẻ, có lo phần trợ năng, và trả lại HTML cũ khi xong. Rất tiện cho tiêu đề tĩnh, không dùng được trong ô đang soạn.
- **View Transitions** chụp cả khối rồi chuyển mờ dần. Không tách được từng từ nếu không đặt tên cho từng phần tử.
- **CSS Custom Highlight** ([bài #35](/blogs/telegram-css-custom-highlight)) đổi được màu từng từ mà không cần lớp phủ, nhưng không có `opacity`, `transform` hay `blur`.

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
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- **#40 Lớp phủ hiện chữ từng từ trên ô soạn** (bài này)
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
