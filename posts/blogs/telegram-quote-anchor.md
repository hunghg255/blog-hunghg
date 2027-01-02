---
title: 'Học từ Telegram #94: Tin gốc bị sửa, đoạn trích vẫn trỏ đúng chỗ'
description: 'Lưu vị trí thì sai khi tin bị sửa. Lưu đoạn chữ thì không biết là lần xuất hiện nào. TDLib lưu cả hai, rồi tìm từ chỗ cũ lan ra hai bên. Viết lại bằng TypeScript với hai lệnh tìm có sẵn của trình duyệt.'
date: '2027-01-02T01:29'
series: telegram
seriesOrder: 94
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-quote-anchor.png
tags: ['telegram', 'text', 'algorithms', 'ux', 'editor']
---

Bạn trả lời một tin dài và trích đúng một câu trong đó. Người đọc bấm vào đoạn trích, app cuộn tới tin gốc và tô sáng câu ấy.

Giờ người viết sửa tin gốc, thêm một dòng ở đầu. Câu được trích nằm ở đâu?

- Lưu **vị trí** (ký tự 120 tới 138): giờ nó tô sáng nhầm nửa câu khác.
- Lưu **đoạn chữ**: câu "họp lúc 9 giờ" có ba lần trong tin. Tô câu nào?

> [!TIP]
> **Tóm tắt**
> - Lưu cả hai: đoạn chữ để nhận ra, vị trí cũ để làm gợi ý.
> - Tìm từ chỗ cũ lan ra hai phía. Gặp đầu tiên là gần nhất, và gần nhất gần như luôn đúng.
> - `lastIndexOf` và `indexOf` làm được việc đó mà không cần vòng lặp nào.
> - Không thấy thì nói là không thấy. Đừng đoán.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-quote-anchor" title="Demo tg-quote-anchor" loading="lazy" style="height: 490px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-quote-anchor" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgQuoteAnchor.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgQuoteAnchor.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Thêm một dòng ở đầu** rồi **Xoá lịch thứ hai**. Khung bên trái vẫn bám lịch thứ sáu. Khung bên phải, dùng `indexOf` thường, luôn nhảy về chỗ đầu tiên.

Rồi bấm **Trả lại** và thêm dòng **hai lần** liền. Lần này khung bên trái cũng nhầm sang thứ tư. Cách này không hoàn hảo, và phần dưới nói rõ lúc nào nó sai.

## Telegram làm thế nào?

Mỗi lần trả lời có trích dẫn, Telegram gửi [cả đoạn chữ lẫn quote_offset](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageQuote.cpp#L215-L236). Khi cần tô sáng, app gọi [search_quote](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageQuote.cpp#L287-L345):

```cpp
for (int32 i = 0; quote_position - i >= 0 || quote_position + i + 1 <= length - quote_length; i++) {
  if (check_position(quote_position - i)) {
    return quote_position - i;
  }
  if (check_position(quote_position + i + 1)) {
    return quote_position + i + 1;
  }
}
return -1;
```

Lùi một bước, tiến một bước, lùi hai bước, tiến hai bước. Tin không bị sửa thì trúng ngay lần đầu.

Phép thử mỗi vị trí cũng có đường tắt: [so chữ đầu tiên trước](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageQuote.cpp#L324-L334), khớp mới so cả đoạn.

Hai chi tiết nhỏ hơn mà đáng học:

- **Vị trí tính theo UTF-16**, vì mọi app của Telegram thống nhất như vậy, trong khi TDLib lưu chữ bằng UTF-8. Nên nó dựng trước [một bảng đổi vị trí](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageQuote.cpp#L312-L323), và đánh dấu riêng nửa sau của emoji để không bao giờ khớp vào giữa một ký tự.
- **Bỏ định dạng trước khi so.** Người viết in đậm thêm một chữ thì câu vẫn là câu đó.

## Cơ chế bên dưới

Vì sao "gần nhất" là quy tắc tốt? Người ta sửa tin chủ yếu theo ba kiểu: chữa lỗi gõ, thêm vào cuối, thêm vào đầu. Hai kiểu đầu gần như không dời gì. Kiểu thứ ba dời mọi thứ đi cùng một đoạn, và các câu giống nhau vẫn cách nhau xa như cũ. Gần nhất chỉ sai khi đoạn dời đi lớn hơn nửa khoảng cách giữa hai câu giống nhau.

Trong JavaScript, chạy từng bước như trên là một vòng lặp dài khi không tìm thấy. Nhưng "gần nhất về bên trái" và "gần nhất về bên phải" là hai hàm có sẵn:

```ts
text.lastIndexOf(quote, from); // lần cuối cùng bắt đầu ở from hoặc trước đó
text.indexOf(quote, from);     // lần đầu tiên từ from trở đi
```

Văn bản 108.000 ký tự, đoạn trích không còn trong đó, Node 22.24 trên máy ảo Xeon 2,1 GHz: 0,001 ms so với 0,64 ms. Cả hai đều nhanh. Lý do thật để chọn cách này là nó ngắn hơn và khó sai hơn.

## Viết lại

```ts title=src/lib/tgQuoteAnchor.ts
/** Trả về vị trí gần chỗ cũ nhất, hoặc -1. Hai chỗ cách đều thì lấy chỗ đứng trước. */
export function findQuote(text: string, { text: quote, at }: Quote) {
  if (!quote || quote.length > text.length) return -1;
  const from = Math.max(0, Math.min(at, text.length - quote.length));
  // hai lần tìm của trình duyệt thay cho một vòng lặp thử từng vị trí
  const before = text.lastIndexOf(quote, from);
  // không cần nhìn xa hơn khoảng cách đã có ở phía trước
  const reach = before === -1 ? text.length : Math.min(text.length, from + (from - before) + quote.length);
  const window = text.slice(from, reach);
  const after = window.indexOf(quote);
  if (after === -1) return before;
  if (before === -1) return from + after;
  return from - before <= after ? before : from + after;
}
```

::: spoiler Xem toàn bộ src/lib/tgQuoteAnchor.ts

```ts title=src/lib/tgQuoteAnchor.ts
/**
 * Tìm lại một đoạn trích sau khi văn bản gốc bị sửa, bắt đầu từ chỗ cũ rồi lan ra hai bên.
 * Theo ý tưởng MessageQuote::search_quote của TDLib. Viết lại từ đầu.
 */
export interface Quote {
  text: string;
  /** vị trí lúc trích, tính theo đơn vị UTF-16 như mọi chuỗi trong JavaScript */
  at: number;
}

/** Trả về vị trí gần chỗ cũ nhất, hoặc -1. Hai chỗ cách đều thì lấy chỗ đứng trước. */
export function findQuote(text: string, { text: quote, at }: Quote) {
  if (!quote || quote.length > text.length) return -1;
  const from = Math.max(0, Math.min(at, text.length - quote.length));
  // hai lần tìm của trình duyệt thay cho một vòng lặp thử từng vị trí
  const before = text.lastIndexOf(quote, from);
  // không cần nhìn xa hơn khoảng cách đã có ở phía trước
  const reach = before === -1 ? text.length : Math.min(text.length, from + (from - before) + quote.length);
  const window = text.slice(from, reach);
  const after = window.indexOf(quote);
  if (after === -1) return before;
  if (before === -1) return from + after;
  return from - before <= after ? before : from + after;
}

/** Đúng như bản gốc: thử từng vị trí, xen kẽ trái phải. Để đối chiếu kết quả. */
export function findQuoteByStep(text: string, { text: quote, at }: Quote) {
  const last = text.length - quote.length;
  if (!quote || last < 0) return -1;
  const from = Math.max(0, Math.min(at, last));
  for (let i = 0; from - i >= 0 || from + i <= last; i++) {
    if (from - i >= 0 && text.startsWith(quote, from - i)) return from - i;
    if (from + i <= last && text.startsWith(quote, from + i)) return from + i;
  }
  return -1;
}

/** Lấy đoạn đang bôi chọn, kèm số lần đoạn đó xuất hiện để biết có cần vị trí hay không. */
export function makeQuote(text: string, start: number, end: number): Quote & { copies: number } {
  const quote = text.slice(start, end);
  return { text: quote, at: start, copies: quote ? text.split(quote).length - 1 : 0 };
}
```

:::

## Đi qua code

- **`reach`** giới hạn lần tìm bên phải. Bên trái đã có kết quả cách 10 ký tự thì bên phải không cần nhìn quá 10 ký tự.
- **Kẹp `from`.** Tin bị cắt ngắn thì vị trí cũ nằm ngoài văn bản. Kéo nó về vị trí cuối cùng còn chỗ cho đoạn trích.
- **Cách đều hai bên thì lấy bên trái**, đúng như thứ tự thử của bản gốc.
- **`findQuoteByStep`** giữ lại cách từng bước, chỉ để test hai cách ra cùng kết quả.

**Khác bản gốc:** chưa bỏ định dạng, và chưa chặn khớp vào giữa emoji. Với JavaScript điều thứ hai chỉ xảy ra khi đoạn trích tự nó bắt đầu bằng nửa emoji.

## Edge case và cạm bẫy

- **Câu được trích bị sửa một chữ** thì trả về `-1`. Hiện đoạn trích kèm dòng "tin gốc đã sửa" là trung thực hơn cố đoán.
- **Khoảng trắng và dạng Unicode.** Chữ "ế" gõ trên macOS có thể là hai hoặc ba ký tự ghép. Gọi `normalize('NFC')` cho cả hai bên, và nhớ rằng vị trí cũ cũng phải đổi theo.
- **Đoạn trích quá ngắn.** Trích chữ "ok" thì gần nhất cũng chỉ là may rủi. Hiện thêm chữ xung quanh, hoặc yêu cầu tối thiểu vài ký tự.
- **Chuyện riêng tư.** Người viết xoá câu đó vì hối hận, mà đoạn trích còn giữ nguyên. Đây là quyết định sản phẩm, hãy quyết định nó một cách có ý thức.

## Dùng trong dự án

Ghi chú bên lề tài liệu, tô sáng khi đọc báo, góp ý trên bản nháp, kết quả AI kèm trích dẫn nguồn. Trường hợp cuối rất hợp: mô hình trả về câu trích và vị trí áng chừng, còn bạn tự tìm chỗ thật. Không tìm thấy nghĩa là câu trích bị bịa.

## Kiểm thử

Chuỗi chỉ gồm hai chữ `a` và `b` tạo ra rất nhiều chỗ trùng, nên lỗi lệch một đơn vị lộ ra ngay.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgQuoteAnchor.test.ts
import { expect, it } from 'vitest';
import { findQuote, findQuoteByStep } from './tgQuoteAnchor';

it('chọn chỗ gần vị trí cũ nhất, không phải chỗ đầu tiên', () => {
  const text = 'ok. Mai họp nhé. ok. Nhớ mang máy. ok.';
  expect(findQuote(text, { text: 'ok', at: 16 })).toBe(17);
  expect(findQuote(text, { text: 'ok', at: 400 })).toBe(35);
  expect(findQuote(text, { text: 'không có', at: 3 })).toBe(-1);
  expect(findQuote(text, { text: '', at: 3 })).toBe(-1);
});

it('luôn trùng với cách thử từng vị trí', () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: random(40) }, () => 'ab'[random(2)]).join('');
    const quote = { text: Array.from({ length: 1 + random(4) }, () => 'ab'[random(2)]).join(''), at: random(50) };
    expect(findQuote(text, quote)).toBe(findQuoteByStep(text, quote));
  }
});
```

:::

## So với thư viện và chuẩn web

- **W3C Web Annotation** gọi hai cách này là `TextPositionSelector` và `TextQuoteSelector`. Cái sau thêm vài chữ **trước và sau** đoạn trích (`prefix`, `suffix`), phân biệt tốt hơn vị trí khi văn bản bị xáo trộn nhiều.
- **Link tới đoạn chữ** trong trình duyệt, `#:~:text=trước-,câu cần tìm`, cũng dùng chữ xung quanh.
- **Hypothesis** thử lần lượt nhiều cách rồi mới tìm gần đúng, cho trường hợp câu bị sửa vài chữ.
- **CRDT như Yjs** cho vị trí bám theo từng ký tự, không bao giờ phải tìm lại. Chỉ dùng được khi bạn nắm cả trình soạn thảo.
- **[Bài 35](/blogs/telegram-css-custom-highlight)** chỉ cách tô sáng chỗ vừa tìm được mà không đụng tới DOM.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- **#94 Trích dẫn bám chỗ cũ khi tin bị sửa** (bài này)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
