---
title: 'Học từ Telegram #35: Tô sáng chữ tìm được mà không sửa DOM'
description: 'CSS Custom Highlight API tô chữ xuyên qua nhiều thẻ mà DOM giữ nguyên. Telegram Web dùng thế nào, và cách tìm tiếng Việt không dấu mà vẫn tô đúng chỗ.'
date: '2027-01-01T08:20'
series: telegram
seriesOrder: 35
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-text-highlight.png
tags: ['telegram', 'css', 'search', 'dom', 'tieng-viet']
---

Tính năng tìm kiếm nào cũng có bước tô vàng chữ khớp. Cách quen tay là cắt chuỗi ra rồi bọc `<mark>` quanh đoạn khớp. Nó chạy tốt với chữ trơn, và bắt đầu hỏng khi nội dung có định dạng: cụm "đường phố" mà chữ "đường" nằm trong `<b>` còn chữ "phố" nằm ngoài thì bọc kiểu gì? Chưa kể React nhìn DOM bị sửa sau lưng nó, và vùng người dùng đang bôi đen biến mất.

Cả hai client web của Telegram đã bỏ hẳn cách đó. Họ dùng **CSS Custom Highlight API**: chỉ cho trình duyệt biết "tô từ chỗ này tới chỗ kia", DOM không đổi một ly.

> [!TIP]
> **Tóm tắt**
> - Gộp chữ của mọi text node thành một chuỗi, tìm trên chuỗi đó, rồi đổi vị trí ngược lại thành `Range`.
> - Bỏ các `Range` vào `new Highlight()`, đăng ký bằng một cái tên, và viết CSS cho `::highlight(tên)`.
> - DOM giữ nguyên, nên link, emoji, vùng chọn và React đều không bị ảnh hưởng.
> - Tiếng Việt cần thêm một bước: tìm **không dấu** nhưng phải tô đúng chỗ **có dấu**.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-text-highlight" title="Demo tg-text-highlight" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-text-highlight" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgTextHighlight.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgTextHighlight.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ `duong pho`: cụm này nằm giữa thẻ đậm vẫn được tô. Ô "lần DOM bị sửa vì tô sáng" đứng ở 0. Bấm **Thêm một đoạn** để thấy đoạn mới cũng được tô.

## Telegram làm thế nào?

### Web K: tìm trên chuỗi đã gộp

Đầu file [`helpers/dom/textHighlight.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/dom/textHighlight.ts#L7) có một comment dài mô tả ý chính: tô chữ qua các `Range` sống trên text node, để link, emoji riêng, chữ bị che và code không bị đụng vào.

[`findSearchSpans`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/dom/textHighlight.ts#L193-L219) tìm cả cụm trước. Không thấy thì tìm từng từ, và rút ngắn từ dần từ cuối tới khi còn một nửa. Lý do là server Telegram tìm theo gốc từ: gõ "messages" thì server trả về cả tin chỉ có "message". Nếu client chỉ tô khi trùng khít thì nhiều kết quả hiện ra mà không có chữ nào sáng, và người dùng không hiểu vì sao tin đó lại khớp.

### Nhiều loại tô, loại nào thắng?

Một tin có thể vừa khớp tìm kiếm vừa chứa câu đang được trích dẫn. `Highlight` có sẵn thuộc tính `priority`, và Telegram đặt trích dẫn (2) cao hơn tìm kiếm (1).

### CSS: đừng viết trống `::highlight()`

Trong [`_textHighlight.scss`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/scss/partials/_textHighlight.scss#L31-L33) có hai ghi chú rất thực dụng. Viết `::highlight(tên)` trống thì nó khớp với mọi phần tử của trang, mỗi lần tính style lại tốn thêm một phần việc cho từng tên. Và theo ghi chú này, Safari với Firefox không cho phần tử con kế thừa kiểu tô, nên phải viết cả hai vế:

```css
.search-root::highlight(search),
.search-root ::highlight(search) { background: #ffd54a; }
```

### Dọn dẹp thứ không ai dọn

`Highlight` giữ `Range`, `Range` giữ text node, nên danh sách cuộn đã bỏ hàng đi mà quên gỡ thì node sống mãi. [`scheduleSweep`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/dom/textHighlight.ts#L541-L565) cứ 30 giây đi một vòng, gỡ những vùng đã rời trang hơn 10 giây. Khoảng chờ đó dành cho danh sách ảo, nơi hàng bị tháo ra rồi gắn lại ngay.

Web A có bản riêng ở [`hooks/useTextHighlight.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useTextHighlight.ts#L25-L37), gọn hơn, cùng ý, với một `MutationObserver` để tìm lại khi nội dung đổi.

## Bên trong trình duyệt: tô ở bước vẽ

```mermaid
flowchart LR
  D["DOM"] --> S["Style"] --> L["Layout"] --> P["Vẽ"]
  H["CSS.highlights<br/>tên và các Range"] --> P
```

Kiểu tô chỉ được phép đổi những thứ không ảnh hưởng kích thước: màu chữ, màu nền, gạch chân, đổ bóng chữ. Không có `padding`, `border-radius` hay `font-weight`. Nhờ ràng buộc đó mà thêm hay bớt vài trăm chỗ tô không phải tính lại layout.

Còn bọc `<mark>` thì tạo node mới, tách text node cũ làm ba, và mọi bước phía sau phải chạy lại cho vùng đó.

## Viết lại

Phần khó của tiếng Việt: bỏ dấu để tìm, mà vẫn nhớ từng ký tự đến từ đâu.

```ts title=src/lib/tgTextHighlight.ts
/**
 * Bỏ dấu và hạ chữ thường, nhưng nhớ mỗi ký tự kết quả đến từ vị trí nào trong chuỗi gốc.
 * Cần bảng này vì "ế" có thể là một hoặc ba đơn vị mã, bỏ dấu xong thì vị trí không còn khớp.
 */
export function foldText(text: string) {
  let folded = '';
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const plain = char
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/đ/g, 'd');
    for (let i = 0; i < plain.length; i++) origin.push(index);
    folded += plain;
    index += char.length;
  }
  origin.push(text.length);
  return { folded, origin };
}
```

Rồi từ vị trí trong chuỗi về lại `Range`, có thể vắt qua nhiều thẻ:

```ts title=src/lib/tgTextHighlight.ts
export function buildRanges(root: HTMLElement, query: string): Range[] {
  const { text, segments } = readText(root);
  const ranges: Range[] = [];
  let index = 0;
  for (const [start, end] of findSpans(text, query)) {
    while (segments[index].end <= start) index++;
    let last = index;
    while (segments[last].end < end) last++;
    const range = document.createRange();
    range.setStart(segments[index].node, start - segments[index].start);
    range.setEnd(segments[last].node, end - segments[last].start);
    ranges.push(range);
  }
  return ranges;
}
```

::: spoiler Xem toàn bộ src/lib/tgTextHighlight.ts

```ts title=src/lib/tgTextHighlight.ts
/**
 * Tô sáng chữ tìm được mà không sửa DOM, bằng CSS Custom Highlight API. Theo ý tưởng của Telegram Web K
 * (helpers/dom/textHighlight.ts) và Web A (hooks/useTextHighlight.ts). Viết lại từ đầu, thêm tìm tiếng Việt không dấu.
 */
export type Span = readonly [start: number, end: number];

interface Segment {
  node: Text;
  start: number;
  end: number;
}

// ---------------------------------------------------------------- 1. Tìm trong chuỗi

/**
 * Bỏ dấu và hạ chữ thường, nhưng nhớ mỗi ký tự kết quả đến từ vị trí nào trong chuỗi gốc.
 * Cần bảng này vì "ế" có thể là một hoặc ba đơn vị mã, bỏ dấu xong thì vị trí không còn khớp.
 */
export function foldText(text: string) {
  let folded = '';
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const plain = char
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/đ/g, 'd');
    for (let i = 0; i < plain.length; i++) origin.push(index);
    folded += plain;
    index += char.length;
  }
  origin.push(text.length);
  return { folded, origin };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tìm cả cụm trước. Không thấy thì tìm từng từ, rút ngắn dần từ cuối tới khi còn nửa từ
 * ("messages" khớp "message"). Chỉ khớp ở đầu từ.
 */
export function findSpans(text: string, query: string): Span[] {
  const { folded, origin } = foldText(text);
  const needle = foldText(query.trim()).folded;
  if (!needle) return [];

  const findAll = (pattern: string) => {
    const spans: [number, number][] = [];
    for (const match of folded.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}`, 'gu'))) {
      spans.push([origin[match.index], endOf(match.index + match[0].length)]);
    }
    return spans;
  };
  // dấu rời đứng sau chữ cái (dạng NFD) phải được tô cùng chữ đó
  const endOf = (foldedEnd: number) => origin[foldedEnd];

  const phrase = findAll(escapeRegExp(needle));
  if (phrase.length) return mergeSpans(phrase);

  const spans: [number, number][] = [];
  for (const word of needle.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    for (let length = word.length; length >= Math.ceil(word.length / 2); length--) {
      const found = findAll(`${escapeRegExp(word.slice(0, length))}[\\p{L}\\p{N}]*`);
      if (found.length) {
        spans.push(...found);
        break;
      }
    }
  }
  return mergeSpans(spans);
}

export function mergeSpans(spans: [number, number][]): Span[] {
  const merged: [number, number][] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

// ---------------------------------------------------------------- 2. Từ vị trí trong chuỗi sang Range

/** Gộp chữ của mọi text node, nhớ mỗi node chiếm đoạn nào. Nhờ vậy tìm được cụm nằm vắt qua nhiều thẻ. */
function readText(root: HTMLElement) {
  const segments: Segment[] = [];
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    segments.push({ node, start: text.length, end: text.length + node.data.length });
    text += node.data;
  }
  return { text, segments };
}

export function buildRanges(root: HTMLElement, query: string): Range[] {
  const { text, segments } = readText(root);
  const ranges: Range[] = [];
  let index = 0;
  for (const [start, end] of findSpans(text, query)) {
    while (segments[index].end <= start) index++;
    let last = index;
    while (segments[last].end < end) last++;
    const range = document.createRange();
    range.setStart(segments[index].node, start - segments[index].start);
    range.setEnd(segments[last].node, end - segments[last].start);
    ranges.push(range);
  }
  return ranges;
}

// ---------------------------------------------------------------- 3. Đăng ký với trình duyệt

export const isHighlightSupported = () =>
  typeof Highlight === 'function' && typeof CSS !== 'undefined' && 'highlights' in CSS;

/**
 * Tô `query` trong `root`. Nhiều vùng dùng chung một tên: mỗi vùng chỉ thêm và gỡ Range của chính nó.
 * Vùng đổi nội dung thì tự tìm lại. Nhớ gọi dispose().
 */
export function highlightText(root: HTMLElement, query: string, name = 'search') {
  let ranges: Range[] = [];
  const clear = () => {
    const highlight = CSS.highlights.get(name);
    for (const range of ranges) highlight?.delete(range);
    if (highlight?.size === 0) CSS.highlights.delete(name);
    ranges = [];
  };
  const apply = () => {
    clear();
    ranges = buildRanges(root, query);
    if (!ranges.length) return;
    const highlight = CSS.highlights.get(name) ?? new Highlight();
    for (const range of ranges) highlight.add(range);
    CSS.highlights.set(name, highlight);
  };
  const observer = new MutationObserver(apply);
  observer.observe(root, { childList: true, characterData: true, subtree: true });
  apply();
  return {
    count: () => ranges.length,
    dispose() {
      observer.disconnect();
      clear();
    },
  };
}
```

:::

## Đi qua code

- **`origin`** là bảng tra ngược. Chữ "ế" có thể là một ký tự (dựng sẵn) hoặc ba (e, mũ, sắc). Sau khi bỏ dấu nó còn một chữ "e", nên vị trí trong chuỗi đã bỏ dấu không dùng trực tiếp được.
- **Chữ "đ" phải xử lý riêng.** Nó là một chữ cái độc lập trong Unicode, `normalize('NFD')` không tách nó thành "d" cộng dấu.
- **`(?<![\p{L}\p{N}])`** chỉ cho khớp ở đầu từ. Gõ "an" thì "anh" sáng, "lan" thì không.
- **Một `Highlight` dùng chung cho nhiều vùng.** Mỗi vùng chỉ gỡ `Range` của chính nó, nên hai component không xoá nhầm của nhau.

**Khác bản gốc:** thêm tìm không dấu; không có lớp phủ cao hết dòng và hiệu ứng thu hẹp; không có vòng quét 30 giây, thay vào đó người gọi phải tự `dispose()`.

## Edge case và cạm bẫy

- **Chữ vắt qua hai khối.** Cuối đoạn này nối liền đầu đoạn sau trong chuỗi gộp, nên "xong" cộng "rồi" thành "xongrồi". Muốn chắc thì chèn một ký tự xuống dòng giữa các khối, và trừ nó ra khi đổi vị trí.
- **`::highlight()` không có góc bo và khoảng đệm.** Telegram cần ô tô cao hết dòng cho câu trích dẫn, nên họ vẽ thêm một lớp phủ riêng cho trường hợp đó.
- **Trình đọc màn hình** không biết chữ nào được tô, trong khi `<mark>` thì có ngữ nghĩa. Hãy báo số kết quả bằng vùng `aria-live`.
- **Trình duyệt cũ** không có API này. Cứ để chữ không được tô, tìm kiếm vẫn dùng được.

## Dùng trong dự án

Blog này là chỗ hợp nhất: ô tìm kiếm mở một bài, rồi tô sáng từ khoá ngay trong bài viết đã render từ Markdown, xuyên qua `<code>`, `<strong>` và link, không đụng tới HTML mà React quản lý.

```ts
const query = new URLSearchParams(location.search).get('q');
if (query && isHighlightSupported()) highlightText(articleElement, query);
```

Nếu chỉ cần nhảy tới một chỗ thì trình duyệt có sẵn cách còn rẻ hơn, xem phần cuối.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgTextHighlight.test.ts
import { describe, expect, it } from 'vitest';
import { findSpans, foldText, mergeSpans } from './tgTextHighlight';

const words = (text: string, query: string) => findSpans(text, query).map(([start, end]) => text.slice(start, end));

describe('text highlight', () => {
  it('tìm tiếng Việt không dấu, trả đúng chữ gốc', () => {
    expect(words('Đường phố Hà Nội, đường ray', 'duong')).toEqual(['Đường', 'đường']);
    expect(words('Học tiếng Việt', 'tiếng việt')).toEqual(['tiếng Việt']);
  });

  it('chữ dạng tổ hợp (NFD) vẫn được tô trọn cả dấu', () => {
    const text = 'một tiếng'.normalize('NFD');
    expect(words(text, 'tieng')).toEqual(['tiếng'.normalize('NFD')]);
  });

  it('bảng vị trí đúng cả khi có emoji phía trước', () => {
    expect(words('👍🏽 xin chào', 'chao')).toEqual(['chào']);
    expect(foldText('Đế').folded).toBe('de');
  });

  it('chỉ khớp đầu từ, không khớp giữa từ', () => {
    expect(words('hành chính, thành phố', 'hanh')).toEqual(['hành']);
  });

  it('không thấy cả cụm thì tìm từng từ, rút ngắn dần', () => {
    expect(words('I got your message yesterday', 'messages today')).toEqual(['message']);
    expect(words('không có gì', 'xyz')).toEqual([]);
  });

  it('ký tự đặc biệt không làm hỏng biểu thức, đoạn chồng nhau được gộp', () => {
    expect(words('giá (50%) hôm nay', '(50%)')).toEqual(['(50%)']);
    expect(mergeSpans([[5, 9], [0, 3], [2, 6]])).toEqual([[0, 9]]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **mark.js** bọc thẻ, chạy mọi trình duyệt, có tô được xuyên thẻ. Hợp với trang tĩnh, dễ va chạm với React.
- **Text Fragments** (`#:~:text=đường%20phố`): chỉ cần link, trình duyệt tự cuộn tới và tô. Không điều khiển được kiểu tô từ xa và chỉ dùng cho lần mở trang.
- **CodeMirror, Monaco** tự vẽ lớp tô riêng vì chúng vốn đã quản lý từng dòng. Nếu đang dùng chúng thì dùng API sẵn có của chúng.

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

- **#35 Tô sáng chữ bằng CSS Custom Highlight** (bài này)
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
