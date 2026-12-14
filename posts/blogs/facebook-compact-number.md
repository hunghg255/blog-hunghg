---
title: 'Học từ Facebook #124: Rút gọn số "1,2K", và chuyện 999.950 lượt thích'
description: 'Số lượt thích, bình luận, người theo dõi trên Facebook được rút gọn bằng intlSummarizeNumber: mỗi bậc có một mẫu, và một bước kiểm tra tràn để 999.950 thành "1 triệu" chứ không phải "1000K". Bài này đi qua cách nó chạy, lỗi toFixed làm 1.150 thành "1,1K", và so với Intl.NumberFormat compact.'
date: '2026-12-13T21:20'
series: facebook
seriesOrder: 124
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-compact-number.png
tags: ['facebook', 'i18n', 'number-format', 'intl', 'rounding']
---

"1,2K lượt thích", "3,4 triệu người theo dõi". Chuỗi ngắn đó trông như một dòng `toFixed` là xong, cho tới khi bài viết có 999.950 lượt thích và màn hình hiện "1000K".

Facebook có một hàm riêng cho việc này, `intlSummarizeNumber`, dài khoảng 2 KB. Nó không dùng `Intl.NumberFormat` mà đọc một bảng mẫu theo ngôn ngữ do server gửi xuống. Bài này đi qua bảng đó, bước kiểm tra tràn khi làm tròn, một lỗi nhỏ do làm tròn trên số thực, và so với API có sẵn của trình duyệt.

> [!TIP]
> **Tóm tắt**
> - **Bậc** = số chữ số trừ 1 (`floor(log10(|n|))`), kẹp ở 14. Dưới bậc 3 thì in số thường.
> - **Mỗi bậc một mẫu**: bao nhiêu chữ số nguyên, hậu tố gì. Tiếng Việt: bậc 3–5 "K", 6–8 " triệu", 9–11 " tỷ", 12–14 " NT" (bản dài: nghìn, triệu, tỷ, nghìn tỷ).
> - **Một chữ số lẻ** ở bậc từ 3 trở lên, và bỏ ",0" khi tròn: 1.000 là "1K", 1.234 là "1,2K".
> - **Kiểm tra tràn**: làm tròn ra nhiều chữ số nguyên hơn mẫu cho phép (999,95 thành 1000,0) thì tính lại ở bậc kế: "1 triệu".
> - **Có chế độ cắt bớt**: 999.999 thành "999,9K" thay vì "1 triệu".
> - **Lỗi**: làm tròn bằng `toFixed` trên số thực, nên 1.150 ra "1,1K" (vì 1,15 thực ra là 1,1499…). `Intl.NumberFormat` cho "1,2 N".

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/compact-number" title="Demo compact-number" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/compact-number" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/compactNumber.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/compactNumber.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Bảng mẫu tên là `IntlCompactDecimalNumberFormatConfig`, được nhúng vào trang theo ngôn ngữ của người dùng. Bản tiếng Việt trong codebase trông như sau (rút gọn):

```js
short_patterns: {
  3: { 24: { min_integer_digits: 1, positive_suffix_pattern: 'K', min_fraction_digits: null } },
  4: { 24: { min_integer_digits: 2, positive_suffix_pattern: 'K', ... } },
  5: { 24: { min_integer_digits: 3, positive_suffix_pattern: 'K', ... } },
  6: { 24: { min_integer_digits: 1, positive_suffix_pattern: ' triệu', ... } },
  // 7, 8: triệu; 9–11: ' tỷ'; 12–14: ' NT'
}
```

Khoá ngoài là bậc. Khoá trong (`24`) là biến thể số nhiều: một số ngôn ngữ đổi hậu tố theo giá trị (tiếng Nga, tiếng Ba Lan có nhiều dạng số nhiều), tiếng Việt chỉ có một. ` ` là dấu cách không ngắt dòng, để "3,4" và "triệu" không bị tách xuống hai dòng.

Hàm chính, viết lại với tên dễ đọc:

```js
const MIN_EXP = 3;
const MAX_EXP = 14;

function intlSummarizeNumber(n, fractionDigits, style = 'SHORT', mode = 'ROUND') {
  const patterns = config[style === 'SHORT' ? 'short_patterns' : 'long_patterns'];
  let exp = n === 0 ? 0 : Math.floor(Math.log10(Math.abs(n)));
  if (exp > MAX_EXP) exp = MAX_EXP;

  let [value, digits, overflow] = scale(n, exp, fractionDigits, mode, patterns);
  if (overflow) {
    exp += 1;
    [value, digits] = scale(n, exp, fractionDigits, mode, patterns);
  }

  const pattern = patterns[exp]?.[pluralVariation(value)];
  if (!pattern || exp < MIN_EXP || (pattern.prefix === '' && pattern.suffix === '')) {
    return formatWithThousands(n, fractionDigits ?? 0);
  }
  return pattern.prefix + formatWithThousands(value, digits) + pattern.suffix;
}
```

Và hàm thu nhỏ:

```js
function scale(n, exp, fractionDigits, mode, patterns) {
  const pattern = patterns[exp]?.[OTHER];
  const intDigits = pattern?.min_integer_digits || exp + 1;
  const scaled = Math.abs(n) / Math.pow(10, exp - intDigits + 1);

  const userDigits = fractionDigits != null;
  let d = userDigits ? fractionDigits : pattern?.min_fraction_digits;
  if (d == null) d = exp > 2 ? 1 : 0;

  const text = mode === 'TRUNCATE' ? truncateLongNumber(String(scaled), d) : scaled.toFixed(d);
  const value = parseFloat(text) * (n < 0 ? -1 : 1);
  const overflow = text.length > intDigits + (d > 0 ? d + 1 : 0) && exp < MAX_EXP;
  return [value, value % 1 === 0 && !userDigits ? 0 : d, overflow];
}
```

Phép kiểm tra tràn trong bản gốc còn có thêm một số hạng `(j >= 0 ? 0 : 1)`, trong đó `j` là giá trị tuyệt đối đã chia, nên luôn không âm và số hạng đó luôn bằng 0. Có lẽ là phần còn lại của một phiên bản từng xử lý số âm ở đây.

## Bên trong: "bậc" và "số chữ số nguyên"

Lấy 12.345. `log10(12345) ≈ 4,09`, bậc 4. Mẫu bậc 4 nói "2 chữ số nguyên, hậu tố K". Muốn còn 2 chữ số nguyên thì chia cho `10^(4 - 2 + 1) = 1000`: được 12,345. Một chữ số lẻ: "12,3". Ghép hậu tố: "12,3K".

Cách mô tả "mỗi bậc một mẫu" thay vì "cứ ba bậc chia một lần" nghe thừa, nhưng nó là thứ cho phép các ngôn ngữ khác nhau nhóm số khác nhau. Tiếng Nhật và tiếng Trung đếm theo vạn (10^4): 12.345 là "1.2万" (Intl cho tiếng Nhật in đúng như vậy), không phải "12K". Một bảng theo bậc diễn tả được cả hai mà không cần sửa code.

## Bên trong: bước kiểm tra tràn

Lấy 999.950. Bậc 5, mẫu "3 chữ số nguyên, K". Chia cho 1000: 999,95. Làm tròn một chữ số lẻ: **1000,0**. Bốn chữ số nguyên, trong khi mẫu chỉ cho ba.

Cách làm ngây thơ (chọn bậc trước, làm tròn sau) in ra "1000K". Facebook phát hiện bằng cách đếm độ dài chuỗi sau khi làm tròn: "1000.0" dài 6 ký tự, lớn hơn 3 + 2 (ba chữ số nguyên, dấu chấm, một chữ số lẻ). Tràn, nên tăng bậc lên 6 và làm lại: 999.950 / 10^6 = 0,99995, làm tròn thành 1,0, bỏ ",0": **"1 triệu"**.

Cùng hiện tượng xảy ra ở mọi ranh giới: 9.999 thành "10K" (bậc 3 tràn sang bậc 4), 99.950 thành "100K". Demo có cột "ngây thơ" để thấy cả hàng "1000K", "1000 triệu".

Chỉ cần thử lại **một** lần: làm tròn ở bậc mới không thể tràn thêm, vì giá trị ở bậc mới nhỏ hơn 10 lần.

## Bên trong: làm tròn hay cắt bớt?

Với số lượt thích, "1 triệu" khi thực tế là 999.999 có thể bị coi là nói quá. Chế độ `TRUNCATE` cắt thay vì làm tròn: 999.999 thành "999,9K", 1.999 thành "1,9K". Con số hiển thị không bao giờ lớn hơn con số thật.

Bản gốc cắt bằng cách thao tác trên chuỗi của số (`truncateLongNumber`), không dùng `Math.floor`, để tránh lỗi số thực khi nhân chia.

## Bên trong: lỗi `toFixed`

`toFixed` làm tròn trên giá trị nhị phân thật của số, không phải trên số thập phân bạn thấy. 1,15 không biểu diễn chính xác được trong số thực 64 bit; giá trị thật là 1,149999999999999911…. Nên:

```js
(1.15).toFixed(1)   // "1.1"
(2.45).toFixed(1)   // "2.5" (2,45 thực ra là 2,4500000000000001…)
(9.95).toFixed(1)   // "9.9"
```

Hậu quả: 1.150 lượt thích hiện "1,1K", 9.950 hiện "9,9K" thay vì "10K". Không nghiêm trọng, nhưng không nhất quán: 1.250 lại ra "1,3K".

Bản viết lại tránh bằng cách làm tròn trên số nguyên. 1.150 chia cho 100 (không chia cho 1000) được 11,5, một số biểu diễn chính xác; `Math.round(11.5)` là 12; đặt dấu phẩy vào: "1,2". Với số nguyên đầu vào, phép chia cho lũy thừa của 10 ra đúng ,5 khi giá trị thật là ,5, nên `Math.round` không bị lệch.

## Viết lại

::: spoiler `src/lib/compactNumber.ts`: bảng mẫu, summarizeNumber, scaleAt

```ts title=src/lib/compactNumber.ts
export interface CompactPattern { minInt: number; suffix: string; prefix?: string }
export type PatternTable = Record<number, CompactPattern>;

export const VI_SHORT = table([['K', 3], [' triệu', 6], [' tỷ', 9], [' NT', 12]]);

export function scaleAt(abs: number, exp: number, pattern: CompactPattern | undefined, opts: CompactOptions): Step {
  const minInt = pattern?.minInt ?? exp + 1;
  const shift = exp - minInt + 1;
  const d = opts.fractionDigits ?? (exp > 2 ? 1 : 0);
  let text: string;
  if (opts.arithmetic === 'tofixed') {
    const x = abs / 10 ** shift;
    text = opts.mode === 'truncate' ? truncateText(x.toString(), d) : x.toFixed(d);
  } else {
    const k = shift - d;
    const units = k >= 0 ? abs / 10 ** k : abs * 10 ** -k;
    const r = opts.mode === 'truncate' ? Math.floor(units + 1e-9) : Math.round(units);
    const s = String(r).padStart(d + 1, '0');
    text = d > 0 ? `${s.slice(0, -d)}.${s.slice(-d)}` : s;
  }
  const intLen = text.split('.')[0].length;
  return { exp, scaledText: text, overflow: intLen > minInt && exp < MAX_EXP };
}

export function summarizeNumber(n: number, opts: CompactOptions = {}): string {
  const patterns = opts.patterns ?? VI_SHORT;
  const abs = Math.abs(n);
  let exp = abs === 0 ? 0 : Math.min(MAX_EXP, Math.floor(Math.log10(abs)));
  let step = scaleAt(abs, exp, patterns[exp], opts);
  if (step.overflow) {
    exp += 1;
    step = scaleAt(abs, exp, patterns[exp], opts);
  }
  const pattern = patterns[exp];
  if (exp < MIN_EXP || !pattern) return formatPlain(n, opts.fractionDigits ?? 0, decimal, group);
  let [int, frac = ''] = step.scaledText.split('.');
  if (opts.fractionDigits === undefined && /^0*$/.test(frac)) frac = '';
  return (n < 0 ? '-' : '') + (pattern.prefix ?? '') + groupInt(int, group) + (frac ? decimal + frac : '') + pattern.suffix;
}
```

:::

## Đi qua code

1. **`table()`** dựng bảng theo kiểu "ba bậc một hậu tố", số chữ số nguyên 1, 2, 3. Muốn đếm theo vạn thì viết bảng tay, code không đổi.
2. **`scaleAt` trả về chuỗi**, không trả về số. Bản gốc `parseFloat` rồi format lại; trả chuỗi tránh thêm một vòng số thực.
3. **Kiểm tra tràn bằng độ dài phần nguyên**, không bằng độ dài cả chuỗi. Cùng ý với bản gốc, ít phải tính dấu chấm, chữ số lẻ.
4. **`arithmetic: 'tofixed'`** giữ cách làm tròn của bản gốc để demo so sánh. Kết quả của mình khớp với bản gốc (mình chép lại để đối chiếu) trên mọi số thử, trừ đúng những chỗ `toFixed` lệch như 1.150 và 9.950.
5. **`+ 1e-9` khi cắt bớt** chống trường hợp phép chia ra 11,999999… thay vì 12.
6. **`formatPlain`** cho số dưới 1.000: dấu chấm phân cách nghìn, dấu phẩy thập phân, đổi được qua tuỳ chọn `decimal` và `group`.
7. **`summarizeNaive`** là cách làm ngây thơ, chỉ để demo.

## Tại sao không làm cách khác?

**`Intl.NumberFormat` với `notation: 'compact'`.** Đây là lựa chọn đầu tiên ngày nay:

```js
new Intl.NumberFormat('vi', { notation: 'compact' }).format(1150)    // "1,2 N"
new Intl.NumberFormat('vi', { notation: 'compact' }).format(999950)  // "1 Tr"
new Intl.NumberFormat('vi', { notation: 'compact', compactDisplay: 'long' }).format(1234567) // "1,2 triệu"
```

(Kết quả trên Node 22 với ICU 78; dữ liệu CLDR có thể khác chút giữa các phiên bản.) Nó làm tròn đúng, xử lý tràn, biết số nhiều. Khác biệt với Facebook: mặc định là 2 chữ số có nghĩa (12.345 thành "12 N", Facebook "12,3K"), và hậu tố tiếng Việt ngắn là "N", "Tr", "T" theo CLDR, không phải "K" và " triệu". Facebook cần chuỗi của riêng mình, đồng bộ với ứng dụng di động, và dùng được trên trình duyệt cũ lúc `notation: 'compact'` chưa có (Chrome 77, Safari 14.1).

**Chia cho 1000 rồi `toFixed(1)`.** Ra "1000K" ở mọi ranh giới, và gắn chặt vào cách nhóm ba chữ số.

**Làm ở server.** Một số giao diện nhận sẵn chuỗi từ server. Nhưng số lượt thích đổi trực tiếp trên máy (bấm thích là +1 ngay), nên client vẫn phải tự format.

## Edge case và cạm bẫy

- **Số âm**: bản gốc có `negative_prefix_pattern` trong bảng nhưng không dùng; dấu trừ đến từ `parseFloat(...) * -1` rồi format. Bản viết lại thêm "-" ở đầu.
- **Từ bậc 15 trở lên**: kẹp ở bậc 14, nên 10^16 thành "10.000 NT". Đủ cho lượt thích.
- **Dấu cách không ngắt dòng**: nếu so chuỗi trong test, nhớ rằng " triệu" trong bảng ngắn có ` `, không phải dấu cách thường.
- **Số không nguyên** (điểm trung bình 4,56): bậc 0, in thường với `fractionDigits` bạn đưa.
- **Thay đổi nhảy cóc**: bấm thích ở 999.949 (hiện "999,9K") làm thành 999.950 ("1 triệu"). Đó là đúng, nhưng nếu có hiệu ứng số chạy thì nên chạy trên số thật, format ở từng khung hình.
- **Đọc màn hình**: "1,2K" đọc lên khó hiểu. Gắn `aria-label` bằng số đầy đủ hoặc bản dài ("1,2 nghìn").

## Dùng trong dự án

```tsx
import { summarizeNumber, VI_LONG } from './compactNumber';

function LikeCount({ count }: { count: number }) {
  const short = summarizeNumber(count, { mode: 'truncate' });   // không bao giờ nói quá
  const long = summarizeNumber(count, { patterns: VI_LONG, mode: 'truncate' });
  return <span aria-label={`${long} lượt thích`}>{short}</span>;
}
```

Nếu không cần đúng chuỗi riêng, dùng thẳng `Intl.NumberFormat` và nhớ cache đối tượng formatter, vì tạo mới mỗi lần render tốn hơn nhiều so với gọi `format`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { EN_SHORT, summarizeNumber } from './compactNumber';

const NBSP = ' ';

describe('summarizeNumber', () => {
  it('bậc và chữ số lẻ', () => {
    expect(summarizeNumber(999)).toBe('999');
    expect(summarizeNumber(1000)).toBe('1K');
    expect(summarizeNumber(12345)).toBe('12,3K');
    expect(summarizeNumber(1234567)).toBe(`1,2${NBSP}triệu`);
  });

  it('tràn sang bậc kế', () => {
    expect(summarizeNumber(9999)).toBe('10K');
    expect(summarizeNumber(999950)).toBe(`1${NBSP}triệu`);
  });

  it('làm tròn trên số nguyên, không lệch như toFixed', () => {
    expect(summarizeNumber(1150)).toBe('1,2K');
    expect(summarizeNumber(1150, { arithmetic: 'tofixed' })).toBe('1,1K');
  });

  it('cắt bớt không bao giờ nói quá', () => {
    expect(summarizeNumber(999999, { mode: 'truncate' })).toBe('999,9K');
    expect(summarizeNumber(1234567, { patterns: EN_SHORT, decimal: '.', group: ',' })).toBe('1.2M');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Intl.NumberFormat` `notation: 'compact'`**: chuẩn, đúng, có `roundingMode: 'trunc'` (Chrome 106, Safari 15.4, Firefox 116) cho kiểu cắt bớt. Dùng `maximumFractionDigits: 1` để gần kiểu Facebook hơn.
- **CLDR "compact decimal format"** là nguồn dữ liệu của cả `Intl` lẫn (có lẽ) bảng của Facebook: cùng khái niệm mẫu theo bậc, số chữ số nguyên, biến thể số nhiều.
- **`numeral.js`** (`numeral(1234).format('0.0a')` cho "1.2k") và **`millify`**: tiện, nhưng chỉ hiểu tiếng Anh hoặc vài ngôn ngữ, và cùng kiểu làm tròn số thực.
- **`d3-format`** với `~s` cho tiền tố SI ("1.2k", "3.4M"): hợp cho biểu đồ (xem [#64 vạch chia trục](/blogs/facebook-nice-axis-ticks)), không hợp cho giao diện người dùng thường vì "G" thay vì "B" cho tỷ.

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- **#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn** (bài này)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




