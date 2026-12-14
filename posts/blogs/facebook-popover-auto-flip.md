---
title: 'Học từ Facebook #75: Popover tự lật theo phần tràn nhỏ nhất'
description: 'ContextualLayerAutoFlip chọn phía cho popover: vừa thì lấy, không thì chọn phía tràn ít nhất mà không chui dưới thanh điều hướng; kèm cách đặt mũi tên.'
date: '2026-10-28T09:36'
series: facebook
seriesOrder: 75
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-auto-flip.png
tags: ['facebook', 'popover', 'layout', 'ui', 'react']
---

Một popover (menu, tooltip, hộp xác nhận) gắn vào một nút. Mặc định nó mở ở dưới, căn trái. Nút nằm sát đáy màn hình thì popover tràn xuống dưới, phải lật lên trên. Nút nằm sát mép phải thì phải căn phải. Đó là phần ai cũng làm.

Phần khó là khi **không phía nào vừa**: viewport thấp (điện thoại xoay ngang, cửa sổ nhỏ), popover cao. Lúc đó chọn gì? Và nếu lật lên trên làm popover chui xuống dưới thanh điều hướng cố định thì sao? Bài [Popover và tooltip](/blogs/facebook-popover-tooltip) trước đó nói về cách Facebook mở/đóng và định vị popover; bài này đi vào đúng thuật toán chọn phía.

> [!TIP]
> **Tóm tắt**
> - `ContextualLayerAutoFlip` thử lần lượt (căn lề × phía) theo thứ tự ưu tiên; tổ hợp đầu tiên nằm gọn trong viewport thắng.
> - Không tổ hợp nào vừa: chọn phía có **tổng phần tràn** (L1, cộng 4 cạnh) nhỏ nhất, nhưng chỉ xét vị trí còn nằm trong document và không lên trên vạch 43px của thanh điều hướng.
> - Căn lề cuối cùng chọn theo phần giao ngang lớn nhất với viewport.
> - Lỗi nhỏ trong bản gốc: phần tràn của bước 2 được đo với căn lề **còn sót lại** từ vòng lặp bước 1, không phải căn lề tốt nhất, nên có lúc loại nhầm phía tốt hơn.
> - `AbstractContextualDialogArrowBehavior` đặt mũi tên bằng (phần trăm + margin) và dịch cả layer khi nút quá hẹp.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/auto-flip" title="Demo auto-flip" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/auto-flip" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/autoFlip.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/autoFlip.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Facebook gom logic định vị lớp nổi trong `ContextualLayer`: một layer gắn với một "context" (phần tử neo), có `position` (`above`, `below`, `left`, `right`) và `alignment` (`left`, `center`, `right`). Các hành vi bổ sung được cắm vào dưới dạng **behavior**: tự lật, tự ẩn khi cuộn, mũi tên… `ContextualLayerAutoFlip` (bundle `91.js`) là behavior tự lật.

### Bốn bước của `_adjustOrientation`

Mỗi lần layer cần định vị lại (mở, cuộn, đổi kích thước), behavior chạy:

1. **Danh sách ứng viên.** Phía: [phía ưu tiên, phía đối diện]. Căn lề: [căn lề ưu tiên, hai căn lề còn lại]. Với mỗi căn lề, thử từng phía; tổ hợp đầu tiên mà hình chữ nhật của layer nằm gọn trong viewport thì dùng luôn.
2. **Tràn ít nhất.** Nếu layer bật `getPreferMoreContentShownRect`, tính phần tràn của mỗi phía (tổng số pixel thò ra ở 4 cạnh), khởi đầu từ 99999. Chỉ xét những vị trí mà layer vẫn nằm trong document và cạnh trên không nhỏ hơn 43px (chiều cao thanh điều hướng xanh). Phía tràn ít nhất thắng.
3. **Mặc định.** Không có phía nào hợp lệ thì về `below` nếu được.
4. **Căn lề.** Với phía đã chọn, lấy căn lề có phần giao theo chiều ngang với viewport lớn nhất.

Khi layer nằm trong một vùng cuộn riêng (không phải `window`), danh sách phía còn được lọc theo việc phần tử neo có đang nhìn thấy trong vùng cuộn đó không.

### Lỗi "căn lề còn sót"

Bước 2 tính hình chữ nhật của layer cho mỗi phía, nhưng hình chữ nhật cần cả căn lề. Code dùng biến căn lề của vòng lặp bước 1, mà lúc này vòng lặp đã chạy hết, nên biến đang giữ **căn lề cuối danh sách**. Với ưu tiên `left`, đó là `right`.

Hậu quả: nút sát mép trái, ưu tiên căn trái. Căn phải đẩy layer ra ngoài mép trái của document (`left < 0`), nên **cả hai phía** đều bị loại ở bước 2, và bước 3 rơi về `below`, dù `above` + căn trái chỉ tràn 10px so với 24px. Nút "Không chỗ nào vừa" trong demo dựng đúng tình huống này; bảng dưới khung cho thấy kiểu Facebook chọn `below/left` (tràn 24px), bản viết lại chọn `above/left` (tràn 10px).

```mermaid
flowchart TD
  S["bắt đầu"] --> A["thử căn lề × phía theo ưu tiên"]
  A --> B{"có tổ hợp nằm gọn?"}
  B -- có --> Z["dùng tổ hợp đó"]
  B -- không --> C["mỗi phía: tính phần tràn"]
  C --> D{"trong document và dưới vạch 43px?"}
  D -- có --> E["chọn phía tràn ít nhất"]
  D -- "không phía nào" --> F["về below"]
  E --> G["chọn căn lề giao ngang nhiều nhất"]
  F --> G
```

### Mũi tên

`AbstractContextualDialogArrowBehavior` (bundle `25.js`) đặt mũi tên của hộp thoại:

- Với layer ở trên/dưới: mũi tên ở `0%` (căn trái), `50%` (giữa) hoặc `100%` (căn phải) bề rộng layer.
- Thêm một margin: `(center ? 0 : offset) + length × percent / 100`, đổi dấu nếu không phải căn trái. Căn phải: `100% − (offset + length)`, mũi tên cách góc phải đúng `offset`.
- Nếu phần tử neo **hẹp hơn** `length + 2 × offset`, mũi tên ở góc sẽ chỉ ra ngoài phần tử neo. Behavior dịch cả layer đi `length / 2 + offset − contextWidth / 2` (có tính RTL) để đỉnh mũi tên rơi đúng tâm.

Với layer ở trái/phải, phần trăm luôn là 0 bất kể căn lề, nên có lẽ mũi tên của layer `right` căn giữa vẫn nằm sát mép trên thay vì giữa. Code còn đọc kích thước mũi tên bằng `parseInt(Style.get(...))`, sẽ là `NaN` nếu style chưa có.

## Bên trong trình duyệt

Toạ độ cần cho thuật toán: hình chữ nhật của phần tử neo (`getBoundingClientRect`), kích thước layer (phải render layer một lần, ẩn, rồi đo), viewport (`innerWidth`/`innerHeight` hoặc vùng cuộn) và kích thước document. Tất cả là phép **đọc layout**; gộp chúng trước mọi phép ghi để không gây layout thrashing.

Trên điện thoại, `innerHeight` đổi khi thanh địa chỉ co/giãn và khi bàn phím ảo mở. `visualViewport` cho kích thước vùng thực sự nhìn thấy; nếu popover nằm cạnh ô nhập liệu, dùng `visualViewport.height` thay vì `innerHeight`.

## Viết lại

Phần thuật toán là hàm thuần: nhận các hình chữ nhật, trả vị trí. Không đụng DOM nên test dễ và dùng được với bất kỳ framework nào.

```ts title=src/lib/autoFlip.ts
export function choosePlacement(input: PlacementInput): Placement {
  const { preferred, topInset = 43 } = input;
  const positions: Position[] = [preferred.position, opposite(preferred.position)];
  const alignments = alignmentOrder(preferred.alignment);

  for (const a of alignments) {
    for (const p of positions) {
      if (contains(input.viewport, layerRect(input, p, a))) return finish(input, p, a, 'fits');
    }
  }

  let best: { p: Position; score: number } | null = null;
  for (const p of positions) {
    const a = bestAlignment(input, p, alignments);
    const r = layerRect(input, p, a);
    const insideDocument = r.left >= 0 && right(r) <= input.document.width && r.top >= topInset && bottom(r) <= input.document.height;
    if (!insideDocument) continue;
    const score = overflow(input.viewport, r);
    if (!best || score < best.score) best = { p, score };
  }
  if (best) return finish(input, best.p, bestAlignment(input, best.p, alignments), 'least-overflow');

  const fallback = positions.includes('below') ? 'below' : positions[0];
  return finish(input, fallback, bestAlignment(input, fallback, alignments), 'fallback');
}
```

Mũi tên:

```ts title=src/lib/autoFlip.ts
export function arrowPlacement({ alignment, anchorWidth, arrow, rtl = false }: ArrowInput): ArrowPlacement {
  const percent = alignment === 'center' ? 50 : alignment === 'right' ? 100 : 0;
  let margin = (alignment === 'center' ? 0 : arrow.offset) + (arrow.length * percent) / 100;
  if (alignment !== 'left') margin = -margin;

  let layerShift = 0;
  if (alignment !== 'center' && anchorWidth < arrow.length + arrow.offset * 2) {
    const shift = arrow.length / 2 + arrow.offset - anchorWidth / 2;
    // căn trái: kéo layer sang trái; căn phải: đẩy sang phải
    layerShift = alignment === 'left' ? -shift : shift;
  }
  return { side: rtl ? 'right' : 'left', percent, margin, layerShift };
}
```

::: spoiler Xem toàn bộ src/lib/autoFlip.ts

```ts title=src/lib/autoFlip.ts
/**
 * Chọn vị trí cho popover/tooltip quanh một "anchor" (ý tưởng từ ContextualLayerAutoFlip
 * và AbstractContextualDialogArrowBehavior của Facebook):
 *  1. Thử (căn lề × phía) theo thứ tự ưu tiên; cái nào nằm gọn trong viewport thì lấy.
 *  2. Không cái nào vừa: chọn phía có tổng phần tràn ra ngoài viewport nhỏ nhất,
 *     nhưng chỉ xét các vị trí vẫn nằm trong document và không chui dưới thanh điều hướng.
 *  3. Cuối cùng chọn căn lề có phần giao theo chiều ngang với viewport lớn nhất.
 * Mũi tên được đặt bằng (phần trăm + margin), và nếu anchor nhỏ hơn mũi tên thì
 * dịch cả layer để mũi tên chỉ đúng tâm anchor.
 */

export type Position = 'above' | 'below';
export type Alignment = 'left' | 'center' | 'right';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;

export function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.left >= outer.left && inner.top >= outer.top && right(inner) <= right(outer) && bottom(inner) <= bottom(outer)
  );
}

/** Tổng phần tràn (theo pixel) ở 4 cạnh; 0 nghĩa là nằm gọn. */
export function overflow(viewport: Rect, r: Rect): number {
  return (
    Math.max(0, viewport.left - r.left) +
    Math.max(0, right(r) - right(viewport)) +
    Math.max(0, viewport.top - r.top) +
    Math.max(0, bottom(r) - bottom(viewport))
  );
}

/** Độ dài phần giao theo chiều ngang. */
export function horizontalOverlap(viewport: Rect, r: Rect): number {
  return Math.max(0, Math.min(right(viewport), right(r)) - Math.max(viewport.left, r.left));
}

export interface LayerGeometry {
  anchor: Rect;
  size: { width: number; height: number };
  /** khoảng cách giữa anchor và layer (chỗ cho mũi tên) */
  gap: number;
}

export function layerRect({ anchor, size, gap }: LayerGeometry, position: Position, alignment: Alignment): Rect {
  const left =
    alignment === 'left'
      ? anchor.left
      : alignment === 'right'
        ? right(anchor) - size.width
        : anchor.left + anchor.width / 2 - size.width / 2;
  const top = position === 'above' ? anchor.top - gap - size.height : bottom(anchor) + gap;
  return { left, top, width: size.width, height: size.height };
}

export interface PlacementInput extends LayerGeometry {
  /** viewport tính theo toạ độ document */
  viewport: Rect;
  /** kích thước toàn document */
  document: { width: number; height: number };
  preferred: { position: Position; alignment: Alignment };
  /** vùng trên cùng bị thanh điều hướng che (Facebook: 43px) */
  topInset?: number;
}

export interface Placement {
  position: Position;
  alignment: Alignment;
  rect: Rect;
  overflow: number;
  reason: 'fits' | 'least-overflow' | 'fallback';
}

const opposite = (p: Position): Position => (p === 'above' ? 'below' : 'above');
const ALIGNMENTS: Alignment[] = ['left', 'center', 'right'];

function alignmentOrder(preferred: Alignment): Alignment[] {
  return [preferred, ...ALIGNMENTS.filter((a) => a !== preferred)];
}

function bestAlignment(input: PlacementInput, position: Position, order: Alignment[]): Alignment {
  let best = order[0];
  let bestOverlap = 0;
  for (const a of order) {
    const overlap = horizontalOverlap(input.viewport, layerRect(input, position, a));
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = a;
    }
  }
  return best;
}

function finish(input: PlacementInput, position: Position, alignment: Alignment, reason: Placement['reason']): Placement {
  const rect = layerRect(input, position, alignment);
  return { position, alignment, rect, overflow: overflow(input.viewport, rect), reason };
}

/**
 * Bản viết lại. Khác bản gốc ở bước 2: phần tràn của mỗi phía được tính với căn lề
 * tốt nhất của chính phía đó, không phải với căn lề còn sót lại từ vòng lặp bước 1.
 */
export function choosePlacement(input: PlacementInput): Placement {
  const { preferred, topInset = 43 } = input;
  const positions: Position[] = [preferred.position, opposite(preferred.position)];
  const alignments = alignmentOrder(preferred.alignment);

  for (const a of alignments) {
    for (const p of positions) {
      if (contains(input.viewport, layerRect(input, p, a))) return finish(input, p, a, 'fits');
    }
  }

  let best: { p: Position; score: number } | null = null;
  for (const p of positions) {
    const a = bestAlignment(input, p, alignments);
    const r = layerRect(input, p, a);
    const insideDocument = r.left >= 0 && right(r) <= input.document.width && r.top >= topInset && bottom(r) <= input.document.height;
    if (!insideDocument) continue;
    const score = overflow(input.viewport, r);
    if (!best || score < best.score) best = { p, score };
  }
  if (best) return finish(input, best.p, bestAlignment(input, best.p, alignments), 'least-overflow');

  const fallback = positions.includes('below') ? 'below' : positions[0];
  return finish(input, fallback, bestAlignment(input, fallback, alignments), 'fallback');
}

// ---- Mũi tên ----

export interface ArrowInput {
  position: Position;
  alignment: Alignment;
  /** bề rộng anchor */
  anchorWidth: number;
  /** chiều dài cạnh mũi tên và khoảng cách tối thiểu tới góc layer */
  arrow: { length: number; offset: number };
  rtl?: boolean;
}

export interface ArrowPlacement {
  /** cạnh dùng để định vị mũi tên trong layer */
  side: 'left' | 'right';
  /** vị trí theo phần trăm bề rộng layer */
  percent: number;
  /** margin cộng thêm (px), có thể âm */
  margin: number;
  /**
   * Dịch layer theo chiều ngang (px). Anchor hẹp hơn mũi tên + 2×offset thì mũi tên ở góc
   * sẽ lệch khỏi anchor; dịch layer để đỉnh mũi tên rơi đúng tâm anchor.
   */
  layerShift: number;
}

export function arrowPlacement({ alignment, anchorWidth, arrow, rtl = false }: ArrowInput): ArrowPlacement {
  const percent = alignment === 'center' ? 50 : alignment === 'right' ? 100 : 0;
  let margin = (alignment === 'center' ? 0 : arrow.offset) + (arrow.length * percent) / 100;
  if (alignment !== 'left') margin = -margin;

  let layerShift = 0;
  if (alignment !== 'center' && anchorWidth < arrow.length + arrow.offset * 2) {
    const shift = arrow.length / 2 + arrow.offset - anchorWidth / 2;
    // căn trái: kéo layer sang trái; căn phải: đẩy sang phải
    layerShift = alignment === 'left' ? -shift : shift;
  }
  return { side: rtl ? 'right' : 'left', percent, margin, layerShift };
}
```

:::

## Đi qua code

- **`layerRect`** tính hình chữ nhật của layer cho một (phía, căn lề): căn trái thì mép trái trùng phần tử neo, căn phải thì mép phải trùng, căn giữa thì tâm trùng. `gap` là chỗ cho mũi tên.
- **`contains`** và **`overflow`**: nằm gọn hay không, và tràn bao nhiêu pixel ở 4 cạnh. Dùng tổng (L1) giống bản gốc: tràn 10px trên + 10px phải bằng tràn 20px một cạnh.
- **`choosePlacement`** bước 1 giữ đúng thứ tự thử của bản gốc. Bước 2 gọi `bestAlignment` **cho từng phía** trước khi đo phần tràn, nên không còn phụ thuộc vào biến còn sót.
- **`topInset`** là vạch thanh điều hướng (mặc định 43 như Facebook); đặt 0 nếu trang không có thanh cố định.
- **`arrowPlacement`** trả `percent`, `margin` và `layerShift`. CSS chỉ cần `left: calc(<percent>% + <margin>px)` cho mũi tên và cộng `layerShift` vào `left` của layer.

**Khác bản gốc:**

- Phần tràn của mỗi phía đo với căn lề tốt nhất của chính phía đó.
- Chỉ có `above`/`below`, không có `left`/`right`.
- Không có bộ lọc theo vùng cuộn riêng.
- Bước 2 luôn chạy (không cần cờ `getPreferMoreContentShownRect`).

## Tại sao không làm cách khác?

- **Chỉ lật khi tràn, không so phần tràn**: dễ, nhưng khi cả hai phía cùng tràn, popover có thể bị lật sang phía tràn nhiều hơn. So bằng số pixel là cách rẻ nhất để chọn đúng.
- **Chọn phía có nhiều chỗ trống hơn** (so khoảng trống trên và dưới phần tử neo): gần giống, nhưng không tính tới căn lề ngang và vạch thanh điều hướng.
- **Thu nhỏ popover cho vừa** (`max-height` + cuộn bên trong): thường là cách đúng cho menu dài. Có thể kết hợp: chọn phía bằng thuật toán này, rồi đặt `max-height` bằng chỗ trống thật của phía đó.
- **CSS anchor positioning** với `position-try-fallbacks`: trình duyệt tự thử các vị trí dự phòng. Nhưng nó chọn vị trí dự phòng **đầu tiên vừa**, không chọn "tràn ít nhất" khi không có vị trí nào vừa (tính tới 10/2026).

## Edge case và cạm bẫy

- **Đo kích thước layer trước khi hiện**: render với `visibility: hidden` (vẫn chiếm layout) chứ không `display: none` (kích thước 0).
- **Layer đổi kích thước sau khi mở** (ảnh tải xong, nội dung bất đồng bộ): chạy lại thuật toán bằng `ResizeObserver` trên layer.
- **Lật liên tục khi cuộn**: nút ở đúng ranh giới, mỗi pixel cuộn lại lật một lần. Có thể thêm độ trễ (hysteresis): chỉ đổi phía khi phía mới tốt hơn phía hiện tại một khoảng.
- **Vạch 43px là của Facebook**: thanh điều hướng của bạn cao bao nhiêu thì đặt `topInset` bấy nhiêu, và nhớ cả `env(safe-area-inset-top)` trên iPhone.
- **RTL**: căn "trái" trong tiếng Ả Rập là căn về phía bắt đầu dòng. `arrowPlacement` trả `side` để CSS dùng `right` thay cho `left`.

## Dùng trong dự án

```ts
function place(anchorEl: HTMLElement, layerEl: HTMLElement) {
  const a = anchorEl.getBoundingClientRect();
  const size = { width: layerEl.offsetWidth, height: layerEl.offsetHeight };
  const p = choosePlacement({
    anchor: { left: a.left + scrollX, top: a.top + scrollY, width: a.width, height: a.height },
    size,
    gap: 10,
    viewport: { left: scrollX, top: scrollY, width: innerWidth, height: innerHeight },
    document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    preferred: { position: 'below', alignment: 'left' },
    topInset: 56,
  });
  const arrow = arrowPlacement({ ...p, anchorWidth: a.width, arrow: { length: 16, offset: 12 } });
  layerEl.style.transform = `translate(${p.rect.left + arrow.layerShift}px, ${p.rect.top}px)`;
  layerEl.dataset.position = p.position;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { expect, it } from 'vitest';
import { arrowPlacement, choosePlacement } from './autoFlip';
import { choosePlacementFbStyle } from '../demos/autoFlipFbStyle';

const base = {
  size: { width: 220, height: 140 },
  gap: 8,
  viewport: { left: 0, top: 200, width: 360, height: 300 },
  document: { width: 1200, height: 2000 },
  preferred: { position: 'below' as const, alignment: 'left' as const },
};

it('vừa thì giữ ưu tiên', () => {
  const p = choosePlacement({ ...base, anchor: { left: 40, top: 220, width: 60, height: 30 } });
  expect([p.position, p.alignment, p.reason]).toEqual(['below', 'left', 'fits']);
});

it('sát mép trái, không phía nào vừa: bản viết lại chọn phía tràn ít, bản kiểu FB rơi về below', () => {
  const input = { ...base, anchor: { left: 20, top: 340, width: 60, height: 30 } };
  const fixed = choosePlacement(input);
  const fb = choosePlacementFbStyle(input);
  expect(fixed.position).toBe('above');
  expect(fixed.overflow).toBeLessThan(fb.overflow);
  expect(fb.position).toBe('below');
});

it('mũi tên: căn phải ở 100% trừ offset + length; anchor hẹp thì dịch layer', () => {
  expect(
    arrowPlacement({ position: 'below', alignment: 'right', anchorWidth: 200, arrow: { length: 16, offset: 12 } }),
  ).toMatchObject({ percent: 100, margin: -28, layerShift: 0 });
  expect(
    arrowPlacement({ position: 'below', alignment: 'left', anchorWidth: 20, arrow: { length: 16, offset: 12 } }).layerShift,
  ).toBe(-10);
});
```

:::

## So với thư viện và chuẩn web

- **Floating UI** (trước là Popper): middleware `flip` thử các vị trí dự phòng, và có option `fallbackStrategy: 'bestFit'` chọn vị trí **tràn ít nhất** khi không có vị trí nào vừa, đúng ý tưởng bước 2. Middleware `shift` đẩy layer vào trong viewport, `arrow` tính vị trí mũi tên, `size` đặt `max-height`. Với dự án mới, dùng Floating UI thay vì tự viết.
- **CSS Anchor Positioning** (`anchor()`, `position-area`, `position-try-fallbacks: flip-block`): có trong Chrome, Edge, Safari 26 và Firefox (đang triển khai) tính tới 10/2026. Không cần JavaScript để lật, nhưng logic "tràn ít nhất" và vạch thanh điều hướng vẫn phải tự lo (có thể bằng `position-try-order: most-height`).
- **Popover API** (`popover`, `showPopover()`) lo phần top layer, đóng khi bấm ra ngoài, phím Esc. Nó không định vị; kết hợp với anchor positioning hoặc thuật toán ở trên.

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
- **#75 Popover tự lật theo phần tràn nhỏ nhất** (bài này)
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




