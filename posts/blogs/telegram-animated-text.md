---
title: 'Học từ Telegram #63: Chữ đổi, chỉ phần khác nhau chuyển động'
description: '1.299 thành 1.300, "đang gõ" thêm một người. AnimatedTextView của Telegram Android so hai chuỗi, cho phần giống trượt tới chỗ mới, phần khác trồi lên và chìm xuống.'
date: '2027-01-01T09:16'
series: telegram
seriesOrder: 63
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-animated-text.png
tags: ['telegram', 'animation', 'text', 'ux', 'accessibility']
---

Số người đăng ký nhảy từ 1.299 lên 1.300. Thay chữ thẳng thì mắt không biết cái gì vừa đổi. Cho cả dòng mờ đi rồi hiện lại thì ồn. Telegram Android có một view dùng ở khắp nơi, `AnimatedTextView`: nó **so hai chuỗi**, phần giống đứng yên hoặc trượt tới chỗ mới, phần khác thì cũ chìm đi, mới trồi lên.

Cái khó không phải chuyển động mà là so thế nào. Số và chữ cần hai cách so khác nhau, và thư viện diff tổng quát cho kết quả "đúng" mà nhìn rất kỳ.

> [!TIP]
> **Tóm tắt**
> - Với câu chữ: giữ đoạn đầu chung và đoạn cuối chung, thay phần giữa.
> - Với số: so theo vị trí **từ bên phải**. Hàng đơn vị so với hàng đơn vị.
> - Phần giống mà lệch chỗ thì trượt ngang. Phần khác đi dọc và mờ dần.
> - Chữ thật luôn nằm nguyên trong DOM. Các mảnh chuyển động chỉ là lớp phủ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-animated-text" title="Demo tg-animated-text" loading="lazy" style="height: 480px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-animated-text" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgTextDiff.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgTextDiff.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bật **Chạy chậm**, bấm **+1** vài lần rồi **+8.701** để số dài thêm một chữ số: các chữ số cũ trượt sang phải nhường chỗ. Bấm **Đổi trạng thái** để xem cách so cho câu chữ. Dòng cuối cho thấy kết quả so: xanh là mới, đỏ là cũ.

## Telegram làm thế nào?

### Ba cách so

[AnimatedTextView.diff](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/AnimatedTextView.java#L898-L932) có nhiều chế độ do nơi dùng bật. Chế độ `startEndDiff` dò từ hai đầu vào:

```java
while (prefixEnd < minLength && partEquals(newText, oldText, prefixEnd, prefixEnd)) {
    prefixEnd++;
}
```

Chế độ [preserveIndex](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/AnimatedTextView.java#L933-L1000) so từng vị trí, và với `startFromEnd` thì đếm vị trí từ cuối chuỗi. Đó là chế độ cho số.

Chế độ còn lại so kiểu tổng quát hơn và có thể tách theo từ.

### Vẽ

Mỗi phần giống nhau nhớ chỉ số của nó ở chuỗi kia (`toOppositeIndex`). [draw](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/AnimatedTextView.java#L322-L340) rẽ hai nhánh: có chỉ số thì nội suy toạ độ ngang từ chỗ cũ sang chỗ mới, không có thì dịch dọc theo cỡ chữ. Chiều rộng của cả view cũng nội suy, để những thứ đứng cạnh không nhảy.

### Web A: đơn giản và biết giới hạn

[AnimatedCounter](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/AnimatedCounter.tsx#L83-L106) cũng so từ bên phải, chỉ dành cho số. Hay ở [scheduleAnimation](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/AnimatedCounter.tsx#L71-L81): trong một lượt render, tối đa 10 bộ đếm được chuyển động, từ cái thứ 11 thì đổi luôn. Mở một kênh có 50 bài, mỗi bài ba con số cùng nhảy, chẳng ai xem được 150 chuyển động.

## Cơ chế bên dưới: diff "tốt nhất" không phải diff đẹp nhất

Thuật toán diff quen thuộc (Myers) tìm chuỗi con chung **dài nhất**. Với "1.299 → 1.300", nó có thể ghép những chữ số chẳng liên quan gì về ý nghĩa. Với "Lan đang gõ → Lan, Minh và 2 người nữa đang gõ", nó có thể nhặt chữ "n" trong "Lan" ghép với "n" trong "người", và các chữ cái bay tứ tung.

| | Diff tổng quát | Giữ hai đầu | Theo vị trí từ phải |
| --- | --- | --- | --- |
| Câu chữ | nhiều mảnh vụn bay chéo | một khối thay đổi ở giữa | gần như đổi hết |
| 1.299 → 1.300 | có thể ghép sai hàng | ba chữ số cuối đổi | ba chữ số cuối đổi |
| 999 → 1.000 | tuỳ | đổi hết | đổi hết, số thêm ở bên trái |
| 1.298 → 11.298 | tuỳ | chèn một số 1 | chèn một số 1 bên trái |

Mắt theo được **một hai** thứ chuyển động. Nên mục tiêu là ít khối nhất, không phải ít ký tự nhất.

## Viết lại

```ts title=src/lib/tgTextDiff.ts
/**
 * - `edges`: giữ đoạn đầu chung và đoạn cuối chung, thay phần giữa. Hợp với câu chữ.
 * - `end`: so từng vị trí tính từ bên phải. Hợp với số: hàng đơn vị so với hàng đơn vị.
 */
export function diffText(before: string, after: string, align: Align = 'edges', byWord = false): TextPart[] {
  const a = split(before, byWord);
  const b = split(after, byWord);
  const parts: TextPart[] = [];
  const push = (kind: TextPart['kind'], tokens: string[]) => {
    if (!tokens.length) return;
    const last = parts.at(-1);
    if (kind === 'same' && last?.kind === 'same') last.text += tokens.join('');
    else parts.push({ kind, text: tokens.join('') });
  };

  if (align === 'edges') {
    const shortest = Math.min(a.length, b.length);
    let head = 0;
    while (head < shortest && a[head] === b[head]) head++;
    let tail = 0;
    // không để đoạn cuối ăn lấn sang đoạn đầu: "aa" -> "aaa" chỉ thêm một chữ
    while (tail < shortest - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    push('same', b.slice(0, head));
    push('out', a.slice(head, a.length - tail));
    push('in', b.slice(head, b.length - tail));
    push('same', b.slice(b.length - tail));
    return parts;
  }

  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const old = a[i - (length - a.length)];
    const now = b[i - (length - b.length)];
    if (old === now) push('same', [now]);
    else {
      push('out', old === undefined ? [] : [old]);
      push('in', now === undefined ? [] : [now]);
    }
  }
  return parts;
}
```

::: spoiler Xem toàn bộ src/lib/tgTextDiff.ts

```ts title=src/lib/tgTextDiff.ts
/**
 * Chữ đổi thì chỉ phần khác nhau chuyển động, phần giống trượt tới chỗ mới. Theo ý tưởng AnimatedTextView của
 * Telegram Android. Viết lại từ đầu.
 */
export interface TextPart {
  kind: 'same' | 'in' | 'out';
  text: string;
}

/** Cắt theo ký tự người đọc thấy, để không xẻ đôi emoji hay chữ có dấu. */
const split = (text: string, byWord: boolean) =>
  byWord ? (text.match(/\s+|[^\s]+/g) ?? []) : Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);

export type Align = 'edges' | 'end';

/**
 * - `edges`: giữ đoạn đầu chung và đoạn cuối chung, thay phần giữa. Hợp với câu chữ.
 * - `end`: so từng vị trí tính từ bên phải. Hợp với số: hàng đơn vị so với hàng đơn vị.
 */
export function diffText(before: string, after: string, align: Align = 'edges', byWord = false): TextPart[] {
  const a = split(before, byWord);
  const b = split(after, byWord);
  const parts: TextPart[] = [];
  const push = (kind: TextPart['kind'], tokens: string[]) => {
    if (!tokens.length) return;
    const last = parts.at(-1);
    if (kind === 'same' && last?.kind === 'same') last.text += tokens.join('');
    else parts.push({ kind, text: tokens.join('') });
  };

  if (align === 'edges') {
    const shortest = Math.min(a.length, b.length);
    let head = 0;
    while (head < shortest && a[head] === b[head]) head++;
    let tail = 0;
    // không để đoạn cuối ăn lấn sang đoạn đầu: "aa" -> "aaa" chỉ thêm một chữ
    while (tail < shortest - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    push('same', b.slice(0, head));
    push('out', a.slice(head, a.length - tail));
    push('in', b.slice(head, b.length - tail));
    push('same', b.slice(b.length - tail));
    return parts;
  }

  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const old = a[i - (length - a.length)];
    const now = b[i - (length - b.length)];
    if (old === now) push('same', [now]);
    else {
      push('out', old === undefined ? [] : [old]);
      push('in', now === undefined ? [] : [now]);
    }
  }
  return parts;
}

export interface AnimateOptions {
  align?: Align;
  byWord?: boolean;
  /** chữ mới trồi từ dưới lên (số tăng) hay từ trên xuống (số giảm) */
  direction?: 1 | -1;
  duration?: number;
}

/** Thay chữ trong `host` có chuyển động. Chữ thật luôn nằm nguyên trong DOM, lớp chuyển động chỉ để nhìn. */
export function animateText(host: HTMLElement, after: string, { align, byWord, direction = 1, duration = 260 }: AnimateOptions = {}) {
  const before = host.dataset.text ?? host.textContent ?? '';
  if (before === after) return;
  host.querySelector('.tgtd-layer')?.remove(); // đang chạy dở thì bỏ, lấy chữ đích cũ làm điểm xuất phát
  host.dataset.text = after;
  host.textContent = after;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const layer = document.createElement('span');
  layer.className = 'tgtd-layer';
  layer.ariaHidden = 'true';
  layer.style.color = getComputedStyle(host).color; // lấy trước khi CSS cho chữ thật thành trong suốt
  host.append(layer);
  const timing = { duration, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)', fill: 'both' } as const;
  // đo bề rộng từng mảnh bằng chính lớp này, rồi suy ra vị trí trong dòng cũ và dòng mới
  const spans = diffText(before, after, align, byWord).map((part) => {
    const span = document.createElement('span');
    span.textContent = part.text;
    layer.append(span);
    return { part, span };
  });
  const widths = spans.map(({ span }) => span.getBoundingClientRect().width);
  let oldX = 0;
  let newX = 0;
  const animations = spans.map(({ part, span }, i) => {
    const from = oldX;
    const to = newX;
    if (part.kind !== 'in') oldX += widths[i];
    if (part.kind !== 'out') newX += widths[i];
    const shift = `${0.7 * direction}em`;
    if (part.kind === 'same') return span.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], timing);
    if (part.kind === 'in')
      return span.animate(
        [
          { transform: `translate(${to}px, ${shift})`, opacity: 0 },
          { transform: `translate(${to}px, 0)`, opacity: 1 },
        ],
        timing,
      );
    return span.animate(
      [
        { transform: `translate(${from}px, 0)`, opacity: 1 },
        { transform: `translate(${from}px, calc(-1 * ${shift}))`, opacity: 0 },
      ],
      timing,
    );
  });
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => layer.remove());
}
```

:::

::: spoiler Xem toàn bộ src/lib/tgTextDiff.css

```css title=src/lib/tgTextDiff.css
/* Trong lúc chạy, chữ thật tàng hình nhưng vẫn giữ chỗ và vẫn chọn, đọc được; lớp phủ vẽ các mảnh chuyển động. */
[data-text] { position: relative; display: inline-block; white-space: pre; }
[data-text]:has(> .tgtd-layer) { color: transparent; }
.tgtd-layer { position: absolute; inset: 0 auto auto 0; pointer-events: none; }
.tgtd-layer > span { position: absolute; left: 0; top: 0; white-space: pre; }
```

:::

## Đi qua code

- **`Intl.Segmenter`** cắt theo ký tự người đọc thấy. Cắt bằng chỉ số thì 👨‍👩‍👧 vỡ thành ba người, và "ế" viết kiểu tổ hợp mất dấu. Tiếng Việt gặp chuyện này thật.
- **`tail < shortest - head`** chặn đoạn cuối ăn lấn đoạn đầu. "aa" thành "aaa" mà thiếu điều kiện này thì một chữ "a" bị tính hai lần.
- **Chữ thật nằm trong `host`, chỉ trong suốt khi chạy.** Trình đọc màn hình, chép chữ và tìm trong trang luôn thấy chuỗi đúng. Lớp phủ có `aria-hidden` và biến mất khi xong.
- **Đổi tiếp giữa chừng:** bỏ lớp phủ cũ, lấy chữ đích cũ làm điểm xuất phát. Kết quả cuối luôn đúng; lúc chuyển có thể hơi giật nếu đổi quá dồn dập.
- **`direction`**: số tăng thì chữ mới trồi từ dưới, giảm thì từ trên xuống. Chi tiết nhỏ giúp nhìn thoáng qua là biết lên hay xuống.

**Khác bản gốc:** hai cách so thay vì bốn, Web Animations thay cho vẽ từng khung, và chiều rộng đổi ngay thay vì nội suy.

## Edge case và cạm bẫy

- **Font có chữ số rộng khác nhau** làm số giật ngang mỗi lần đổi. Thêm `font-variant-numeric: tabular-nums`.
- **Khoảng cách giữa chữ cái ghép cặp** (kerning) mất khi cắt thành nhiều mảnh, nên lúc chạy có thể lệch nửa pixel so với chữ thật.
- **Chữ nhiều dòng** không được hỗ trợ: các mảnh xếp trên một dòng.
- **Trong React**, đừng để React vẽ chữ trong phần tử này. Nó không biết bạn đã đổi `textContent` và sẽ ghi đè. Demo để trống `<span>` rồi chỉ sửa qua ref.
- **Giảm chuyển động:** `prefers-reduced-motion` thì đổi chữ ngay.

## Dùng trong dự án

Điểm số, giá đang đổi, số người đang xem, đồng hồ đếm ngược, trạng thái nút ("Lưu" → "Đang lưu" → "Đã lưu"). Hãy chép luôn giới hạn của Web A: đặt trần số chuyển động cùng lúc, và bỏ chuyển động khi số nhảy quá nhanh.

## Kiểm thử

Test quan trọng nhất là tính chất: ghép mọi phần "giống" và "mới" thì phải ra đúng chuỗi mới, với mọi cặp chuỗi.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgTextDiff.test.ts
import { describe, expect, it } from 'vitest';
import { diffText } from './tgTextDiff';

const show = (...args: Parameters<typeof diffText>) =>
  diffText(...args)
    .map(({ kind, text }) => (kind === 'same' ? text : kind === 'in' ? `+${text}` : `-${text}`))
    .join('|');

describe('text diff', () => {
  it('số: so hàng đơn vị với hàng đơn vị', () => {
    expect(show('1299', '1300', 'end')).toBe('1|-2|+3|-9|+0|-9|+0');
    expect(show('99', '100', 'end')).toBe('+1|-9|+0|-9|+0');
  });

  it('câu: giữ đầu và cuối, thay phần giữa', () => {
    expect(show('Lan đang gõ', 'Lan và Minh đang gõ')).toBe('Lan |+và Minh |đang gõ');
  });

  it('chữ lặp không bị tính hai lần', () => {
    expect(show('aa', 'aaa')).toBe('aa|+a');
  });

  it('không xẻ đôi emoji ghép', () => {
    expect(show('👨‍👩‍👧 2', '👨‍👩‍👧 3')).toBe('👨‍👩‍👧 |-2|+3');
  });

  it('ghép lại ra đúng chữ cũ và chữ mới', () => {
    const parts = diffText('12.999 lượt', '13.000 lượt', 'end');
    expect(parts.filter((p) => p.kind !== 'in').map((p) => p.text).join('')).toBe('12.999 lượt');
    expect(parts.filter((p) => p.kind !== 'out').map((p) => p.text).join('')).toBe('13.000 lượt');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`<NumberFlow>`** làm riêng cho số, rất chau chuốt: mỗi chữ số lăn qua các số ở giữa, có cả `Intl.NumberFormat`.
- **View Transitions** với `view-transition-name` cho từng chữ số cũng được, nhưng mỗi tên phải duy nhất trong trang và nó chụp cả trang mỗi lần.
- **CSS `@property` + `counter()`** chạy số mượt không cần JavaScript, nhưng chỉ ra số nguyên và không định dạng hàng nghìn.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#63 Chữ đổi, chỉ phần khác nhau chuyển động** (bài này)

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
