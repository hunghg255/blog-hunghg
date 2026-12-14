---
title: 'Học từ Facebook #143: Lấy khung vùng chọn để đặt thanh công cụ nổi, và cách đo "đầu dòng" khi chữ tự xuống dòng'
description: 'Draft.js có ba hàm nhỏ quanh vùng chọn: getRangeClientRects đi ngược cây DOM để lấy đủ hình chữ nhật trên Chrome, getRangeBoundingClientRect gộp chúng nhưng bỏ hình rộng 0, getVisibleSelectionRect coi khung toàn số 0 là không có vùng chọn. expandRangeToStartOfLine dùng chính các hình đó để tìm đầu dòng hiển thị cho Cmd+Backspace. Bài này đi qua từng hàm và viết lại kèm cách đặt thanh công cụ tự lật và kẹp trong khung nhìn.'
date: '2026-12-14T00:30'
series: facebook
seriesOrder: 143
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-selection-rect-toolbar.png
tags: ['facebook', 'selection', 'range', 'draft-js', 'editor']
---

Bôi đen một đoạn chữ trong trình soạn thảo kiểu Medium hay Notion, một thanh nhỏ hiện ngay trên đoạn đó: **B**, *I*, liên kết. Để đặt thanh đúng chỗ, cần biết **khung** của vùng chọn trên màn hình. API có sẵn: `selection.getRangeAt(0).getBoundingClientRect()`. Nghe đơn giản, nhưng vùng chọn vắt qua nhiều dòng tạo ra những hình chữ nhật kỳ lạ, và một hình sai là thanh công cụ nhảy sang mép phải màn hình.

Draft.js giải chuyện này bằng vài hàm nhỏ, cùng nằm trong bộ mã: `getRangeClientRects` (`142.js`), `getRangeBoundingClientRect` (`233.js`), `getVisibleSelectionRect` (`294.js`). Hàm thứ tư, `expandRangeToStartOfLine` (`142.js`), dùng cùng các hình chữ nhật đó để trả lời một câu hỏi khó hơn: **dòng hiển thị** hiện tại bắt đầu ở đâu.

> [!TIP]
> **Tóm tắt**
> - **`getRangeClientRects(range)`**: trên Chrome, đi từ `endContainer` ngược lên tổ tiên chung, lấy `getClientRects()` cho từng đoạn rồi ghép lại; trình duyệt khác dùng thẳng `range.getClientRects()`.
> - **`getRangeBoundingClientRect(range)`**: gộp các hình, **bỏ** hình rộng hoặc cao bằng 0. Hình đầu rộng 0 (vùng chọn bắt đầu ở cuối dòng trước) thì lấy hình thứ hai làm gốc.
> - **`getVisibleSelectionRect(window)`**: không có range, hoặc khung gộp có `top`, `right`, `bottom`, `left` đều bằng 0, thì trả `null`.
> - **`expandRangeToStartOfLine(range)`**: đo chiều cao một chữ "M", rồi lùi điểm đầu của range tới khi các hình không còn nằm trên một dòng. Dùng cho Cmd+Backspace (xoá tới đầu dòng).
> - **Viết lại**: `unionRects`, `isSingleLine`, `placeToolbar` là hàm thuần; `getVisibleSelectionBox` nối với `window` thật.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/selection-rect" title="Demo selection-rect" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/selection-rect" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/selectionRects.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/selectionRects.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### getRangeClientRects

Ở cấp module, hàm kiểm tra `UserAgent.isBrowser('Chrome')` một lần. Không phải Chrome thì hàm xuất ra chỉ là `Array.from(range.getClientRects())`. Là Chrome thì chạy vòng lặp sau (đặt lại tên biến):

```js
const r = range.cloneRange();
const parts = [];
for (let node = range.endContainer; node != null; node = node.parentNode) {
  const atCommon = node === range.commonAncestorContainer;
  if (atCommon) r.setStart(range.startContainer, range.startOffset);
  else r.setStart(r.endContainer, 0);
  parts.push(Array.from(r.getClientRects()));
  if (atCommon) return parts.reverse().flat();
  r.setEndBefore(node);
}
```

Mỗi vòng lấy một **đoạn** của range: từ đầu node hiện tại tới điểm cuối. Sau đó dời điểm cuối ra trước node đó và leo lên cha. Tới tổ tiên chung thì đoạn cuối cùng bắt đầu đúng ở điểm đầu thật của range. Các đoạn được đảo lại cho đúng thứ tự rồi ghép.

Lý do có nhánh riêng cho Chrome không được ghi trong mã. Cách chia đoạn gợi ý rằng `getClientRects()` của Chrome từng trả thiếu hoặc sai hình khi range vắt qua nhiều phần tử lồng nhau, và chia nhỏ theo từng cấp là cách né.

### getRangeBoundingClientRect

```js
let base = rects.length > 1 && rects[0].width === 0 ? rects[1] : rects[0];
let { top, right, bottom, left } = base;
for (let i = 1; i < rects.length; i++) {
  const r = rects[i];
  if (r.height !== 0 && r.width !== 0) {
    top = Math.min(top, r.top); right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom); left = Math.min(left, r.left);
  }
}
return { top, right, bottom, left, width: right - left, height: bottom - top };
```

Không có hình nào thì trả khung toàn số 0.

### getVisibleSelectionRect

```js
const sel = window.getSelection();
if (!sel.rangeCount) return null;
const box = getRangeBoundingClientRect(sel.getRangeAt(0));
return box.top === 0 && box.right === 0 && box.bottom === 0 && box.left === 0 ? null : box;
```

Đây là API công khai của Draft.js cho đúng việc dựng thanh công cụ nổi. Trong bộ mã tôi có, không module nào gọi nó; ứng dụng dùng Draft.js tự gọi.

### expandRangeToStartOfLine

Hàm nhận một range đã thu gọn (con trỏ) và trả về range từ **đầu dòng hiển thị** tới con trỏ:

1. **Đo chiều cao một dòng**: tạo `div` định vị tuyệt đối, chép `fontFamily`, `fontSize`, `fontStyle`, `fontWeight`, `lineHeight` từ phần tử chứa con trỏ, đặt nội dung "M", đo `getBoundingClientRect().height`, gỡ đi.
2. **Hàm "một dòng"**: bỏ hình rộng 0 hoặc 1 (con trỏ, dấu xuống dòng), rồi kiểm tra đỉnh lớn nhất vẫn không thấp hơn đáy nhỏ nhất, và độ lệch giữa các đỉnh, giữa các đáy đều nhỏ hơn một dòng.
3. **Leo cây**: đặt điểm đầu về đầu node, và chừng nào range vẫn là một dòng thì dời điểm đầu ra trước node đó (leo lên cha). Gặp phần tử không phải `inline` (một khối) thì dừng.
4. **Dò ngược trong node**: từ vị trí tìm được, lùi từng offset; mỗi bước đặt lại điểm đầu và hỏi "còn một dòng không". Bỏ qua vị trí nằm giữa một cặp surrogate. Gặp node con thì đi xuống node đó và tiếp tục.

`keyCommandBackspaceToStartOfLine` gọi hàm này khi người dùng nhấn Cmd+Backspace trên macOS, rồi xoá đoạn trả về.

## Bên trong: hình chữ nhật rộng 0

Chọn từ giữa dòng 1 tới giữa dòng 3 của một đoạn văn, `getClientRects()` thường trả về một hình cho mỗi dòng: dòng 1 từ điểm đầu tới mép phải, dòng 2 cả dòng, dòng 3 từ mép trái tới điểm cuối. Gộp lại được khung bao trọn ba dòng, đúng ý.

Giờ chọn từ **đúng cuối dòng 1** (sau chữ cuối cùng, trước chỗ chữ tự xuống dòng) tới giữa dòng 2. Vị trí "cuối dòng 1" và "đầu dòng 2" là cùng một offset trong chuỗi, nhưng trình duyệt có thể vẽ nó ở cuối dòng 1. Kết quả là một hình **rộng 0** nằm sát mép phải của dòng 1, cộng một hình thật trên dòng 2. Gộp cả hai thì khung kéo từ mép trái dòng 2 tới mép phải dòng 1: rộng gần hết khung, và thanh công cụ căn giữa khung đó nằm lệch hẳn sang phải so với chữ đang chọn.

Bỏ hình rộng 0 sửa được chuyện đó. Quy tắc "hình đầu rộng 0 thì lấy hình thứ hai làm gốc" xử lý đúng trường hợp phổ biến nhất; vòng lặp bỏ thêm mọi hình rộng hoặc cao 0 ở giữa (dòng trống, phần tử rỗng). Demo vẽ từng hình: hình đỏ là hình rộng 0.

## Bên trong: khung toàn số 0

Vùng chọn có thể tồn tại mà không hiển thị: nằm trong phần tử `display: none`, trong một node vừa bị gỡ khỏi DOM, hay trong lúc React đang thay nội dung. `getClientRects()` khi đó trả mảng rỗng hoặc toàn hình 0, và khung gộp là (0, 0, 0, 0). Đặt thanh công cụ ở đó nghĩa là thanh hiện ở góc trên bên trái màn hình, một lỗi dễ thấy và khó tái hiện. Trả `null` buộc người gọi xử lý trường hợp "không có gì để chỉ vào".

Lưu ý: hàm gốc không kiểm tra vùng chọn thu gọn. Con trỏ đang nhấp nháy cũng có một hình rộng 0 với toạ độ thật, nên `getVisibleSelectionRect` trả về một khung rộng 0 thay vì `null`. Thanh công cụ phải tự kiểm tra `selection.isCollapsed`.

## Viết lại

::: spoiler `src/lib/selectionRects.ts`: gộp hình bỏ hình rộng 0, kiểm tra một dòng, đặt thanh công cụ

```ts
/**
 * Lấy khung của vùng chọn văn bản để đặt thanh công cụ nổi (in đậm, nghiêng, link).
 *
 * Viết lại từ ý tưởng của getRangeBoundingClientRect, getVisibleSelectionRect và
 * expandRangeToStartOfLine trong Draft.js. Ba việc khó:
 * 1. range.getClientRects() trả về nhiều hình chữ nhật, có cái rộng 0 (chỗ xuống
 *    dòng, đầu dòng mới) làm khung tổng bị kéo sai.
 * 2. Chọn xong rồi bỏ chọn, khung toàn số 0: phải coi là "không có vùng chọn".
 * 3. Thanh công cụ phải lật xuống dưới khi vùng chọn sát mép trên, và không tràn
 *    ra ngoài hai bên.
 */

export interface Box {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export const EMPTY_BOX: Box = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };

const toBox = (r: Pick<Box, 'top' | 'left' | 'right' | 'bottom'>): Box => ({
  top: r.top,
  left: r.left,
  right: r.right,
  bottom: r.bottom,
  width: r.right - r.left,
  height: r.bottom - r.top,
});

/**
 * Hợp các hình chữ nhật của một range, bỏ qua cái rộng hoặc cao bằng 0.
 * Cùng quy tắc với getRangeBoundingClientRect: nếu có hơn một hình và hình đầu
 * rộng 0 (vùng chọn bắt đầu ở cuối dòng trước), lấy hình thứ hai làm gốc.
 */
export function unionRects(rects: ArrayLike<Pick<Box, 'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'>>): Box {
  if (rects.length === 0) return EMPTY_BOX;
  let start = 0;
  if (rects.length > 1 && rects[0].width === 0) start = 1;
  let { top, left, right, bottom } = rects[start];
  for (let i = start + 1; i < rects.length; i++) {
    const r = rects[i];
    if (r.width === 0 || r.height === 0) continue;
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return toBox({ top, left, right, bottom });
}

/** Khung toàn số 0 nghĩa là vùng chọn đã biến mất (getVisibleSelectionRect trả null). */
export function isEmptyBox(b: Box): boolean {
  return b.top === 0 && b.left === 0 && b.right === 0 && b.bottom === 0 && b.width === 0 && b.height === 0;
}

/**
 * Các hình có nằm trên cùng một dòng không. Ý tưởng lấy từ expandRangeToStartOfLine:
 * bỏ hình rộng 0 hoặc 1 (con trỏ, dấu xuống dòng), rồi kiểm tra đáy nhỏ nhất vẫn ở
 * dưới đỉnh lớn nhất và độ lệch đỉnh, lệch đáy đều nhỏ hơn một dòng.
 */
export function isSingleLine(rects: ArrayLike<Box>, lineHeight: number): boolean {
  let minTop = Infinity;
  let maxTop = -Infinity;
  let minBottom = Infinity;
  let maxBottom = -Infinity;
  let count = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.width === 0 || r.width === 1) continue;
    count++;
    minTop = Math.min(minTop, r.top);
    maxTop = Math.max(maxTop, r.top);
    minBottom = Math.min(minBottom, r.bottom);
    maxBottom = Math.max(maxBottom, r.bottom);
  }
  if (count === 0) return true;
  return maxTop <= minBottom && maxTop - minTop < lineHeight && maxBottom - minBottom < lineHeight;
}

export interface Placement {
  top: number;
  left: number;
  side: 'above' | 'below';
}

/**
 * Đặt thanh công cụ rộng w, cao h, căn giữa trên vùng chọn. Không đủ chỗ phía trên
 * thì lật xuống dưới; kẹp hai bên trong khung nhìn với lề margin.
 */
export function placeToolbar(
  sel: Box,
  size: { w: number; h: number },
  viewport: { width: number; height: number },
  gap = 8,
  margin = 8,
): Placement {
  const center = sel.left + sel.width / 2;
  const maxLeft = Math.max(margin, viewport.width - size.w - margin);
  const left = Math.min(Math.max(center - size.w / 2, margin), maxLeft);
  const above = sel.top - gap - size.h;
  if (above >= margin) return { top: above, left, side: 'above' };
  return { top: sel.bottom + gap, left, side: 'below' };
}

/** Khung vùng chọn hiện tại trong cửa sổ, hoặc null khi không có gì được chọn. */
export function getVisibleSelectionBox(win: Window = window): Box | null {
  const sel = win.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const box = unionRects(sel.getRangeAt(0).getClientRects());
  return isEmptyBox(box) ? null : box;
}

/**
 * Các hình của range, kèm cách bản gốc xử lý riêng cho Chrome: đi từ endContainer
 * ngược lên tổ tiên chung, lấy getClientRects từng đoạn rồi ghép lại, vì Chrome
 * từng trả thiếu hình khi range vắt qua nhiều phần tử lồng nhau. Ngày nay
 * range.getClientRects() là đủ; hàm này để so sánh trong demo.
 */
export function rectsBySegments(range: Range): Box[] {
  const r = range.cloneRange();
  const out: Box[][] = [];
  for (let node: Node | null = r.endContainer; node != null; node = node.parentNode) {
    const atCommon = node === r.commonAncestorContainer;
    if (atCommon) r.setStart(r.startContainer, r.startOffset);
    else r.setStart(r.endContainer, 0);
    out.push(Array.from(r.getClientRects(), toBox));
    if (atCommon) break;
    r.setEndBefore(node);
  }
  return out.reverse().flat();
}
```

:::

## Đi qua code

- **`unionRects(rects)`** là `getRangeBoundingClientRect` trên một mảng bất kỳ (nhận cả `DOMRectList`), trả về đủ sáu trường. Mảng rỗng thì trả `EMPTY_BOX`.
- **`isEmptyBox(box)`** là phép thử toàn số 0 của `getVisibleSelectionRect`.
- **`isSingleLine(rects, lineHeight)`** chép quy tắc trong `expandRangeToStartOfLine`. Không còn hình nào sau khi lọc thì coi là một dòng, giống bản gốc (vòng lặp không chạy, các giá trị vô cực làm điều kiện đúng).
- **`placeToolbar(sel, size, viewport)`** không có trong Draft.js. Hàm căn giữa thanh theo vùng chọn, kẹp mép trái trong khoảng `[margin, viewport.width - w - margin]`, đặt phía trên nếu đủ chỗ, không thì lật xuống dưới. Trả về cả `side` để vẽ mũi tên đúng hướng.
- **`getVisibleSelectionBox(win)`** nối các mảnh, và trả `null` cho vùng chọn thu gọn, khác bản gốc.
- **`rectsBySegments(range)`** là vòng lặp Chrome của `getRangeClientRects`, giữ lại để so sánh. Trình duyệt hiện nay trả đủ hình bằng `range.getClientRects()`.

## Tại sao không làm cách khác?

**Chỉ dùng `range.getBoundingClientRect()`.** Trình duyệt tự gộp, nhưng gộp **cả** hình rộng 0, đúng chỗ gây lệch ở trên. Đây là cách nhanh nhất để có một thanh công cụ thỉnh thoảng nhảy sang phải.

**Đặt thanh theo vị trí chuột lúc thả.** Đơn giản và không cần range, nhưng không chạy khi chọn bằng bàn phím (Shift+mũi tên) hay chạm đúp trên điện thoại, và thanh hiện ở chỗ chuột dừng chứ không ở chỗ chữ.

**Thư viện định vị (Floating UI).** Floating UI nhận một "phần tử ảo" có `getBoundingClientRect()` và `getClientRects()`, nên có thể đưa range vào và để nó lo lật, kẹp, theo cuộn. Đó là cách nên dùng trong dự án thật. Nhưng hình rộng 0 vẫn phải được lọc trước, vì thư viện tin vào khung bạn đưa.

**Đo đầu dòng bằng `Selection.modify`.** `selection.modify('extend', 'backward', 'lineboundary')` cho trình duyệt tự tìm đầu dòng hiển thị, không cần đo. Hàm này chưa có trong đặc tả chính thức nhưng có ở các trình duyệt lớn. Draft.js tự đo, nhiều khả năng vì lúc viết chưa trình duyệt nào cũng hỗ trợ `lineboundary`.

## Edge case và cạm bẫy

- **Toạ độ là của khung nhìn.** `getClientRects()` trả toạ độ so với viewport. Thanh `position: fixed` dùng thẳng được; thanh `absolute` trong một khung cuộn phải trừ toạ độ khung và cộng vị trí cuộn. Cuộn trang thì phải tính lại; demo nghe `scroll` ở pha capture để bắt cả khung cuộn con.
- **`selectionchange` bắn rất dày.** Kéo chuột chọn chữ bắn hàng chục lần mỗi giây. Gộp về một lần mỗi khung hình bằng `requestAnimationFrame`.
- **Bấm vào thanh làm mất vùng chọn.** Nhấn chuột lên nút thường chuyển focus và xoá vùng chọn trước khi `click` chạy. Chặn `mousedown` mặc định (`e.preventDefault()`) trên thanh giữ được vùng chọn.
- **Vùng chọn ngoài trình soạn thảo.** `selectionchange` là sự kiện của cả `document`. Kiểm tra `anchorNode` và `focusNode` nằm trong vùng soạn thảo trước khi hiện thanh.
- **Chữ hai chiều.** Với chữ Ả Rập hay Do Thái trộn chữ Latinh, một vùng chọn liền trong chuỗi có thể thành nhiều hình rời trên cùng một dòng. Gộp vẫn ra khung đúng, nhưng căn giữa khung có thể không trùng với chỗ người dùng vừa thả chuột.
- **Bàn phím ảo trên điện thoại.** Bàn phím che nửa dưới màn hình; `window.innerHeight` có thể chưa đổi. `visualViewport` cho kích thước vùng thật sự nhìn thấy.
- **Chiều cao chữ "M".** `expandRangeToStartOfLine` coi chiều cao một chữ "M" là chiều cao dòng. Dòng có ảnh nội dòng hoặc chữ to hơn sẽ có hình cao hơn, và phép thử "lệch nhỏ hơn một dòng" có thể sai.

## Dùng trong dự án

```tsx
import { useEffect, useState } from 'react';
import { getVisibleSelectionBox, placeToolbar, type Placement } from './selectionRects';

export function useSelectionToolbar(editor: HTMLElement | null, size = { w: 168, h: 38 }) {
  const [place, setPlace] = useState<Placement | null>(null);
  useEffect(() => {
    if (!editor) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const sel = document.getSelection();
        const box = getVisibleSelectionBox();
        const inside = sel && editor.contains(sel.anchorNode) && editor.contains(sel.focusNode);
        const vv = window.visualViewport;
        setPlace(box && inside ? placeToolbar(box, size, { width: vv?.width ?? innerWidth, height: vv?.height ?? innerHeight }) : null);
      });
    };
    document.addEventListener('selectionchange', update);
    addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('selectionchange', update);
      removeEventListener('scroll', update, true);
    };
  }, [editor, size.w, size.h]);
  return place;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { isSingleLine, placeToolbar, unionRects } from './selectionRects';

const r = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });

describe('unionRects', () => {
  it('bỏ hình rộng 0 ở cuối dòng trước', () => {
    expect(unionRects([r(300, 0, 0, 20), r(0, 20, 100, 20), r(0, 40, 50, 20)])).toMatchObject({ left: 0, right: 100, top: 20, bottom: 60 });
  });
  it('không có hình thì trả khung toàn số 0', () => {
    expect(unionRects([])).toMatchObject({ top: 0, left: 0, width: 0, height: 0 });
  });
});

describe('isSingleLine', () => {
  it('hai hình lệch nhau vài pixel vẫn là một dòng', () => {
    expect(isSingleLine([r(0, 0, 50, 20), r(50, 2, 30, 18)], 20)).toBe(true);
  });
  it('hai hình chồng lên nhau theo chiều dọc là hai dòng', () => {
    expect(isSingleLine([r(0, 0, 50, 20), r(0, 20, 30, 20)], 20)).toBe(false);
  });
});

describe('placeToolbar', () => {
  const vp = { width: 400, height: 600 };
  it('đủ chỗ thì đặt phía trên, căn giữa', () => {
    expect(placeToolbar(unionRects([r(100, 200, 80, 20)]), { w: 120, h: 36 }, vp)).toEqual({ top: 156, left: 80, side: 'above' });
  });
  it('sát mép trên thì lật xuống, sát mép trái thì kẹp', () => {
    expect(placeToolbar(unionRects([r(2, 10, 30, 20)]), { w: 120, h: 36 }, vp)).toEqual({ top: 38, left: 8, side: 'below' });
  });
});
```

:::

## So với thư viện và chuẩn web

- **DOM Range**: `getClientRects()` và `getBoundingClientRect()` trên `Range` nằm trong CSSOM View. `Selection.modify` có ở các trình duyệt lớn nhưng chưa vào đặc tả Selection API.
- **Floating UI** (`@floating-ui/dom`): `inline()` middleware được viết riêng cho phần tử tham chiếu nhiều dòng như vùng chọn, chọn hình đúng dòng thay vì khung gộp.
- **Draft.js** là mã nguồn mở (facebook/draft-js, đã ngừng phát triển). **Lexical** là trình soạn thảo kế nhiệm của Meta.
- Trong series: [#75](/blogs/facebook-popover-auto-flip) (popover tự lật), [#98](/blogs/facebook-markdown-shortcuts-editor) (phím tắt Markdown trong trình soạn thảo), [#99](/blogs/facebook-codepoint-offset-bugs) (lỗi offset code point).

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
- **#143 Khung vùng chọn và thanh công cụ nổi** (bài này)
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




