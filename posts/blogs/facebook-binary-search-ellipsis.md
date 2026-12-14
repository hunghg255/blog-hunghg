---
title: 'Học từ Facebook #259: cắt chữ nhiều nút cho vừa N dòng bằng tìm nhị phân trên chiều cao đo được'
description: 'Một dòng tin trên News Feed thường là chữ thường xen link: tên người, tên trang, tên địa điểm. CSS line-clamp cắt được, nhưng không chọn được chỗ cắt và không cho biết đã cắt hay chưa. LitestandEllipsis của Facebook ghi thử chữ vào DOM, đo chiều cao, và tìm nhị phân số từ giữ lại, lùi dần từ nút chữ cuối. Bài này đọc thuật toán, đếm số lần đo, chỉ ra hai lỗi nhỏ ở biên, và viết lại có test.'
date: '2026-12-17T16:50'
series: facebook
seriesOrder: 259
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-binary-search-ellipsis.png
tags: ['facebook', 'dom', 'text', 'binary-search', 'layout']
---

[#73](/blogs/facebook-autolink-safe-truncate) đã cắt chữ theo **số ký tự**, sao cho không cắt giữa một link. Còn khi giới hạn là **số dòng trên màn hình** thì số ký tự không nói được gì: 80 ký tự có thể là một dòng ở máy tính, ba dòng ở điện thoại, tuỳ phông chữ và bề rộng.

Cách chắc chắn duy nhất là đo. `LitestandEllipsis` (Litestand là tên nội bộ cũ của News Feed, theo tôi biết) làm đúng vậy: ghi một phiên bản cắt thử vào DOM, đọc `offsetHeight`, và dùng tìm nhị phân để số lần thử chỉ tăng theo log của số từ.

> [!TIP]
> **Tóm tắt**
> - Gỡ mọi `<br>`, đo cả khối; thấp hơn giới hạn thì thôi.
> - Gom mọi nút chữ (text node) theo thứ tự tài liệu. Bắt đầu từ nút cuối.
> - Tìm nhị phân `k` lớn nhất sao cho "k từ đầu của nút + …" làm khối cao không quá giới hạn + 1 px. Có ít nhất một từ thì xong.
> - Không giữ nổi một từ thì tìm nhị phân số ký tự của từ đầu tiên.
> - Vẫn không được thì xoá trắng nút này và lùi sang nút trước.
> - Mỗi lần thử là một lần ghi DOM rồi đọc chiều cao, tức một lần tính layout đồng bộ. Đoạn 1000 từ mất khoảng 11 lần đo.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/fit-ellipsis" title="Demo cắt chữ nhiều nút bằng tìm nhị phân" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/fit-ellipsis" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fitEllipsis.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fitEllipsis.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một dòng tin có bốn nút: tên người (link), một đoạn chữ, tên quán (link), và một câu dài. Khung bên trái do thư viện cắt, khung bên phải là `line-clamp` của CSS để so. Bấm "1 dòng", "2 dòng", "3 dòng" và "rộng 180px", "rộng 280px", "rộng 380px": ô "Số lần đo" cho biết đã ghi và đo bao nhiêu lần. Khi chỗ quá hẹp, câu dài bị xoá trắng hẳn và việc cắt lùi sang nút trước; bên phải, `line-clamp` luôn cắt ở chỗ dòng hết, kể cả giữa một từ hay một link. "Bật lỗi gốc" dùng giới hạn tìm theo ký tự của bản gốc; khác biệt chỉ thấy khi phải cắt giữa một từ ngắn.

## Facebook làm thế nào?

Hàm chính, với hai hàm dựng chuỗi:

```js
// LitestandEllipsis (rút gọn, tên đặt lại)
const ELLIPSIS = '…';
const byWords = (words, k, idx) => { let s = words.slice(0, k).join(' ') + ELLIPSIS; if (idx === 0) s = s.trimLeft(); return s; };
const byChars = (word, n, idx) => { let s = word.substr(0, n).trimRight() + ELLIPSIS; if (idx === 0) s = s.trimLeft(); return s; };

add(node, maxHeight, measured = node) {
  DOMQuery.scry(node, 'br').forEach((br) => br.parentNode?.removeChild(br));
  if ((measured.offsetHeight || 0) <= maxHeight) return;
  const texts = textNodes(node);
  const target = maxHeight + 1;
  for (let g = texts.length - 1; g >= 0; g--) {
    const words = getElementText(texts[g]).split(/[\n\s]/g);
    let k = BinarySearch.greatestLowerBound(
      (n) => { setText(texts[g], byWords(words, n, g)); return measured.offsetHeight || 0; },
      target, 0, words.length, (a, b) => a - b);
    if (k > 0) { setText(texts[g], byWords(words, k, g)); return; }
    k = BinarySearch.greatestLowerBound(
      (n) => { setText(texts[g], byChars(words[0], n, g)); return measured.offsetHeight || 0; },
      target, 0, words[0].length - ELLIPSIS.length - 2, (a, b) => a - b);
    if (k > -1) { setText(texts[g], byChars(words[0], k, g)); return; }
    setText(texts[g], '');
  }
}
```

Gom nút chữ bằng đệ quy, và ghi chữ bằng `textContent` (hoặc `innerText` nếu trình duyệt không có `textContent`, chọn một lần rồi nhớ):

```js
// LitestandEllipsis (rút gọn)
const textNodes = (n) => (isTextNode(n) ? [n] : concatMap(textNodes, Array.from(n.childNodes)));
```

`greatestLowerBound(f, target, lo, hi, cmp)` trong `BinarySearch` trả chỉ số lớn nhất `i` trong `[lo, hi)` mà `f(i) <= target`, hoặc `lo - 1` nếu không có. Nó được viết là "chỉ số nhỏ nhất mà `f(i) > target`, trừ 1".

## Bên trong: vì sao tìm nhị phân được, và tốn bao nhiêu

Tìm nhị phân cần hàm đơn điệu: giữ thêm từ thì khối không thể thấp đi. Với chữ chảy thường, điều đó đúng (thêm chữ chỉ có thể đẩy xuống dòng mới). Hàm đo ở đây là `offsetHeight` của khối, nên mỗi lần gọi `f(n)` là: ghi chữ vào nút, rồi đọc kích thước, buộc trình duyệt tính lại layout ngay. Đó là chi phí chính, không phải phép so sánh.

Với `n` từ trong nút cuối, bản tìm này đo khoảng ⌈log₂ n⌉ + 1 lần (thêm một lần ở bước kiểm tra cuối của `BinarySearch`). Bản viết lại đo ⌈log₂ n⌉ lần cho mỗi lượt tìm, cộng một lần đo cả khối lúc đầu. Thử với 1000 từ, giới hạn ba dòng, bộ đo giả: 11 lần đo. Tìm tuyến tính (bỏ từng từ ở cuối cho tới khi vừa) có thể mất hàng trăm lần.

Khi phải lùi qua nhiều nút, mỗi nút tốn thêm một lượt tìm theo từ và một lượt theo ký tự, rồi một lần ghi chuỗi rỗng. Nút cuối thường là đoạn dài nhất, nên hầu hết trường hợp dừng ở nút cuối.

Giới hạn thật là `maxHeight + 1`. Tôi đoán 1 px dư ra là để chịu chiều cao lẻ (line-height 1.4 với cỡ 14 px cho 19,6 px một dòng, `offsetHeight` làm tròn thành số nguyên).

## Viết lại

Bản viết lại tách phần DOM ra: thư viện nhận một mảng chuỗi (mỗi phần tử là một nút chữ) và một hàm `measure(segments)` trả chiều cao. Trong trình duyệt, `measure` ghi chuỗi vào các `<span>` rồi đọc `offsetHeight`; trong test, nó là một bộ đếm dòng giả.

::: spoiler `src/lib/fitEllipsis.ts`: cắt chữ nhiều nút bằng tìm nhị phân trên chiều cao đo được
```ts /**
 * Cắt chữ cho vừa N dòng và thêm "…", với nội dung có nhiều nút chữ (chữ thường xen link, tên người),
 * bằng tìm nhị phân trên chiều cao đo được.
 *
 * - Đo cả khối; vừa thì thôi.
 * - Bắt đầu từ nút chữ cuối: tìm nhị phân số từ lớn nhất `k` sao cho `k từ đầu + "…"` còn vừa. Có ít
 *   nhất một từ thì dừng.
 * - Không vừa nổi một từ thì cắt theo ký tự trong từ đầu tiên của nút đó.
 * - Vẫn không vừa thì xoá trắng nút này và lùi sang nút trước.
 * - "Vừa" nghĩa là chiều cao ≤ giới hạn + 1 px, để chịu sai số làm tròn.
 * - Mỗi lần thử phải ghi chữ vào DOM rồi đọc chiều cao, nên số lần đo (`probes`) là chi phí thật:
 *   khoảng log2(số từ) lần cho mỗi nút.
 * - Bản gốc chỉ thử cắt ký tự tới `độ dài từ - 3`, nên từ đầu ngắn hơn 4 ký tự không bao giờ được cắt
 *   ký tự: nút đó bị xoá trắng luôn. Ở đây thử đủ mọi độ dài; `legacyCharRange: true` giữ cách gốc.
 * - Bản gốc tách từ theo từng ký tự trắng, nên nút bắt đầu bằng dấu cách cho ra một "từ" rỗng: giữ một
 *   từ rỗng + "…" đã được tính là thành công. Ở đây bỏ từ rỗng và giữ khoảng trắng đầu nút.
 *
 * Ý tưởng từ LitestandEllipsis của Facebook. Đây là bản viết lại.
 */

export const ELLIPSIS = '…';

export interface FitOptions {
  tolerance?: number;
  legacyCharRange?: boolean;
}

export interface FitResult {
  segments: string[];
  probes: number;
  truncated: boolean;
}

/** Chỉ số lớn nhất i trong [lo, hi) mà f(i) ≤ target; -1 nếu không có (f phải tăng dần). */
export function lastFitting(f: (i: number) => number, target: number, lo: number, hi: number): number {
  let a = lo,
    b = hi;
  while (a < b) {
    const m = (a + b) >> 1;
    if (f(m) <= target) a = m + 1;
    else b = m;
  }
  return a - 1 >= lo ? a - 1 : -1;
}

export function fitEllipsis(segments: string[], measure: (segs: string[]) => number, maxHeight: number, o: FitOptions = {}): FitResult {
  const segs = segments.slice();
  let probes = 0;
  const probe = () => {
    probes++;
    return measure(segs);
  };
  if (probe() <= maxHeight) return { segments: segs, probes, truncated: false };
  const target = maxHeight + (o.tolerance ?? 1);
  for (let g = segs.length - 1; g >= 0; g--) {
    const lead = /^\s*/.exec(segments[g])![0];
    const words = segments[g].split(/\s+/).filter(Boolean);
    const byWords = (k: number) => {
      let s = lead + words.slice(0, k).join(' ') + ELLIPSIS;
      if (g === 0) s = s.trimStart();
      return s;
    };
    const k = lastFitting(
      (n) => {
        segs[g] = byWords(n);
        return probe();
      },
      target,
      0,
      words.length,
    );
    if (k > 0) {
      segs[g] = byWords(k);
      return { segments: segs, probes, truncated: true };
    }
    const w0 = words[0] ?? '';
    const byChars = (c: number) => {
      let s = lead + w0.slice(0, c).trimEnd() + ELLIPSIS;
      if (g === 0) s = s.trimStart();
      return s;
    };
    const hiC = o.legacyCharRange ? w0.length - ELLIPSIS.length - 2 : w0.length;
    const c = lastFitting(
      (n) => {
        segs[g] = byChars(n);
        return probe();
      },
      target,
      0,
      Math.max(0, hiC),
    );
    if (c > -1) {
      segs[g] = byChars(c);
      return { segments: segs, probes, truncated: true };
    }
    segs[g] = '';
  }
  return { segments: segs, probes, truncated: true };
}

/** Bộ đo giả cho test và demo không có DOM: xuống dòng theo từ, `perLine` ký tự một dòng. */
export function monoMeasure(perLine: number, lineHeight = 20) {
  return (segs: string[]) => {
    const words = segs.join('').split(/(\s+)/).filter((w) => w && !/^\s+$/.test(w));
    let lines = 0,
      col = 0;
    for (const w of words) {
      let len = w.length;
      if (col > 0 && col + 1 + len <= perLine) {
        col += 1 + len;
        continue;
      }
      if (col > 0) lines++;
      col = 0;
      while (len > perLine) {
        lines++;
        len -= perLine;
      }
      col = len;
    }
    if (col > 0) lines++;
    return lines * lineHeight;
  };
}
```
:::

## Đi qua code

**`lastFitting(f, target, lo, hi)`** là `greatestLowerBound` viết gọn: vòng `while (a < b)` kiểu "tìm vị trí chèn", trả `a - 1`, hoặc `-1` nếu không có chỉ số nào vừa. Kết quả giống bản gốc khi `lo = 0`, nhưng không cần lượt đo thêm ở cuối.

**`fitEllipsis(segments, measure, maxHeight, o)`** làm việc trên bản sao `segs`; hàm `probe` đếm số lần đo. Đo lần đầu, vừa thì trả nguyên.

**Theo từ:** `lead` giữ khoảng trắng đầu nút (để " đã chia sẻ" vẫn cách tên người phía trước), `words` là các từ không rỗng. Khoảng tìm là `[0, words.length)` như bản gốc: giữ đủ mọi từ không cần thử, vì cả khối đã không vừa.

**Theo ký tự:** `hiC` mặc định là độ dài của từ đầu tiên; `legacyCharRange` dùng `độ dài - 3` như bản gốc.

**`monoMeasure(perLine, lineHeight)`** là bộ đo cho test: ngắt dòng theo từ với độ rộng cố định `perLine` ký tự, từ dài hơn một dòng thì bẻ ra.

## Tại sao không làm cách khác?

- **CSS `line-clamp`.** Không cần JavaScript, không có chi phí đo, và chạy trên mọi trình duyệt lớn (qua dạng có tiền tố `-webkit-line-clamp`). Nhưng nó cắt ở chỗ dòng hết, có thể giữa một từ hoặc giữa một link, không cho chèn một nút "Xem thêm" ngay sau dấu "…", và JavaScript không biết chữ đã bị cắt hay chưa (phải tự so `scrollHeight` với `clientHeight`). Khi những điều đó không quan trọng, nên dùng `line-clamp`.
- **Đo bằng canvas `measureText`.** Không động tới layout ([web-multiline-truncate-measure-text](/blogs/web-multiline-truncate-measure-text) làm cách này). Nhưng phải tự ngắt dòng, tự xử lý phông khác nhau cho link, chữ đậm, emoji. Ghi vào DOM rồi đo thì trình duyệt lo hết.
- **Tìm tuyến tính từ cuối.** Đơn giản, đúng, và chậm theo tỉ lệ số từ thừa. Với đoạn ngắn vừa hơn giới hạn một chút thì tuyến tính có khi đo ít hơn, nhưng không đoán được trước.
- **Gộp mọi nút thành một chuỗi rồi cắt.** Mất link và định dạng. Cắt từng nút chữ, từ cuối lên, giữ nguyên cấu trúc DOM: link vẫn là link, chỉ chữ bên trong ngắn đi hoặc rỗng.

## Edge case và cạm bẫy

- **Từ đầu ngắn không bao giờ được cắt theo ký tự (bản gốc).** Khoảng tìm `[0, độ dài - 3)` rỗng khi từ có 3 ký tự hoặc ít hơn, nên nút đó bị xoá trắng luôn dù "a…" có thể vừa. Từ 4 ký tự chỉ thử được 0 ký tự (chỉ còn "…"). Trong demo, bật "Bật lỗi gốc" rồi chọn chỗ hẹp nhất để thấy. Thử nhanh: hai nút `"ab"`, `" xyz"` với bộ đo 2 ký tự một dòng, giới hạn một dòng: bản gốc cho hai chuỗi rỗng, bản viết lại cho `"a…"`.
- **Từ rỗng (bản gốc).** Tách theo `/[\n\s]/g` (từng ký tự trắng) nên `" đã chia sẻ"` có từ đầu là chuỗi rỗng. Giữ `k = 1` từ là giữ chuỗi rỗng cộng "…", được tính là thành công: kết quả là một dấu "…" đứng trơ, mất luôn khoảng trắng ngăn với nút trước. Bản viết lại bỏ từ rỗng và giữ `lead`.
- **Gỡ `<br>` là sửa DOM vĩnh viễn.** Gọi lại `add` sau khi đổi bề rộng thì không có lại chữ gốc lẫn `<br>`: chữ chỉ có thể ngắn đi. Bản gốc dùng cho dòng tin dựng một lần. Muốn cắt lại khi đổi kích thước thì phải giữ chữ gốc (bản viết lại luôn cắt từ `segments` gốc).
- **Đo phải đúng khối.** Tham số thứ ba của bản gốc (`measured`) cho đo một khối khác với khối chứa chữ, ví dụ khối cha có cả nút "Xem thêm". Đo sai khối thì kết quả sai mà không báo gì.
- **Ép layout liên tục.** Mỗi lần đo là một lần tính layout đồng bộ. Cắt 50 dòng tin trong một vòng lặp là khoảng 500 lần như vậy trong một khung hình. Nên đo trong `requestAnimationFrame`, gộp việc ghi và đọc, hoặc chỉ cắt những dòng đang hiện.
- **Phông chưa tải.** Đo trước khi phông web tải xong thì kết quả theo phông dự phòng. Có thể đợi `document.fonts.ready`, hoặc cắt lại khi phông đổi.

## Dùng trong dự án

Một component React cắt chữ có link, đo trong một khối ẩn có cùng bề rộng:

```tsx
import { useLayoutEffect, useRef, useState } from 'react';
import { fitEllipsis } from './fitEllipsis';

export function Clamp({ parts, lines, lineHeight = 20 }: { parts: { text: string; href?: string }[]; lines: number; lineHeight?: number }) {
  const probe = useRef<HTMLDivElement>(null);
  const [out, setOut] = useState(parts.map((p) => p.text));
  useLayoutEffect(() => {
    const box = probe.current!;
    const spans = Array.from(box.children) as HTMLElement[];
    const r = fitEllipsis(parts.map((p) => p.text), (segs) => (segs.forEach((s, i) => (spans[i].textContent = s)), box.offsetHeight), lines * lineHeight);
    setOut(r.segments);
  }, [parts, lines, lineHeight]);
  return (
    <div style={{ position: 'relative', lineHeight: `${lineHeight}px` }}>
      {parts.map((p, i) => (p.href ? <a key={i} href={p.href}>{out[i]}</a> : <span key={i}>{out[i]}</span>))}
      <div ref={probe} aria-hidden style={{ position: 'absolute', inset: '0 0 auto 0', visibility: 'hidden' }}>
        {parts.map((_, i) => <span key={i} />)}
      </div>
    </div>
  );
}
```

Khối ẩn kế thừa bề rộng và phông của khối thật. Muốn cắt lại khi đổi kích thước thì thêm một `ResizeObserver` và đưa bề rộng vào danh sách phụ thuộc.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { fitEllipsis, lastFitting, monoMeasure } from './fitEllipsis';

describe('lastFitting', () => {
  it('chỉ số lớn nhất còn vừa, -1 nếu không có', () => {
    expect(lastFitting((i) => i * 10, 35, 0, 10)).toBe(3);
    expect(lastFitting((i) => i * 10 + 100, 35, 0, 10)).toBe(-1);
  });
});

describe('fitEllipsis', () => {
  const m = monoMeasure(10, 20);

  it('vừa sẵn thì giữ nguyên, đo một lần', () => {
    expect(fitEllipsis(['ngắn'], m, 40)).toEqual({ segments: ['ngắn'], probes: 1, truncated: false });
  });

  it('cắt theo từ cho vừa hai dòng', () => {
    const r = fitEllipsis(['một hai ba bốn năm sáu bảy tám'], m, 40);
    expect(r.segments).toEqual(['một hai ba bốn năm…']);
    expect(r.truncated).toBe(true);
  });

  it('giữ nút trước và khoảng trắng đầu nút cuối', () => {
    const r = fitEllipsis(['Lan', ' xem ảnh của bạn và nhiều người khác nữa'], m, 20);
    expect(r.segments).toEqual(['Lan', ' xem…']);
  });

  it('lùi sang nút trước và cắt theo ký tự khi cần', () => {
    expect(fitEllipsis(['Nguyễn', ' abc'], monoMeasure(4, 20), 20).segments).toEqual(['Ngu…', '']);
  });

  it('khoảng ký tự của bản gốc bỏ qua từ ngắn', () => {
    const m2 = monoMeasure(2, 20);
    expect(fitEllipsis(['ab', ' xyz'], m2, 20).segments).toEqual(['a…', '']);
    expect(fitEllipsis(['ab', ' xyz'], m2, 20, { legacyCharRange: true }).segments).toEqual(['', '']);
  });

  it('số lần đo tăng theo log số từ', () => {
    const words = Array.from({ length: 1000 }, (_, i) => 'w' + i).join(' ');
    expect(fitEllipsis([words], monoMeasure(40, 20), 60).probes).toBeLessThan(13);
  });
});
```
:::

## So với thư viện và chuẩn web

- **CSS `line-clamp`**: chuẩn hoá trong CSS Overflow Module Level 4, hiện vẫn dùng dưới dạng `-webkit-line-clamp` cùng `display: -webkit-box`. Đủ cho phần lớn trường hợp không cần biết chỗ cắt.
- **Clamp.js, react-truncate, react-lines-ellipsis**: theo tôi biết đều đo DOM tương tự, một số tìm nhị phân, một số bỏ từng từ; react-lines-ellipsis có bản "HTML" cắt mà giữ thẻ.
- **`text-wrap: balance` / `pretty`** chỉ đổi cách ngắt dòng, không cắt chữ, nhưng làm số dòng thay đổi: nên đo sau khi đã áp dụng.
- **Đo chữ không qua DOM** (canvas `measureText` rồi tự ngắt dòng) tránh được việc ép layout, đổi lại phải tự lo phông, emoji và quy tắc ngắt dòng của từng ngôn ngữ.
- Trong series: [#9 mẹo calc 9999 và dấu "…" chỉ hiện khi tràn](/blogs/facebook-css-9999-trick), [#73 auto-link và cắt chữ an toàn](/blogs/facebook-autolink-safe-truncate); ngoài series: [web lớn #25: cắt chữ nhiều dòng chính xác](/blogs/web-multiline-truncate-measure-text).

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
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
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
- **#259 Cắt chữ nhiều nút bằng tìm nhị phân** (bài này)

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




