---
title: 'Học từ Facebook #313: Giữ con trỏ khi đổi ô nhập thường sang trình soạn thảo khối: cộng độ dài khối mà quên ký tự xuống dòng, nên lệch một ký tự mỗi dòng và con trỏ ở cuối thì về đầu'
description: 'getEditorStateFromContentEditableState là hàm Facebook dùng để dựng EditorState của Draft.js từ trạng thái của một ô nhập chữ thường: văn bản, vị trí con trỏ và việc ô có đang focus. Phần khó là đổi hai offset trong chuỗi phẳng thành (khối, offset). Vòng lặp của hàm cộng độ dài từng khối mà không cộng ký tự xuống dòng, không dừng khi đã tìm thấy, và gộp dòng trống cuối. Bài này đi qua từng hậu quả với một ví dụ ba dòng, rồi viết lại bằng hai hàm ngược nhau pointAt và offsetOf, giữ hướng chọn và không xoá dòng trống người dùng gõ.'
date: '2026-12-24T21:50'
series: facebook
seriesOrder: 313
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-caret-flat-to-blocks.png
tags: ['facebook', 'draft-js', 'selection', 'editor', 'javascript']
---

Một ô soạn thảo có thể bắt đầu ở dạng nhẹ, một `textarea` hay ô `contenteditable` chỉ chứa chữ, rồi được thay bằng trình soạn thảo đầy đủ khi cần (gắn thẻ người, chèn emoji, định dạng). Lúc thay, người dùng đang gõ dở: con trỏ ở giữa dòng hai, hay đang bôi đen một từ. Nếu trình soạn thảo mới đặt con trỏ về đầu, họ gõ tiếp vào sai chỗ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hàm `getEditorStateFromContentEditableState` nhận một trạng thái kiểu `plain-text` (văn bản, `selectionOffsets` dạng `{ start, end }`, `hasFocus`) và dựng `EditorState` của Draft.js. Tôi đoán đây là đường nâng cấp ô soạn thảo nhẹ lên Draft; tên kiểu và cách dùng trong code chỉ cho phép suy luận như vậy. Hàm ngắn, và gần như mọi dòng tính offset đều có một trường hợp sai.

> [!TIP]
> **Tóm tắt**
> - Văn bản được tách thành khối theo `\n` (một khối mỗi dòng), sau khi thay một cặp `\n\n` ở cuối bằng một `\n`.
> - Để đổi offset phẳng thành (khối, offset), hàm cộng dồn độ dài từng khối. Nhưng trong chuỗi phẳng, mỗi khối còn chiếm thêm một ký tự xuống dòng, mà phép cộng bỏ qua. Con trỏ ở dòng thứ n lệch n − 1 ký tự sang phải.
> - Vòng lặp không dừng khi tìm thấy: điểm nằm ngay cuối một dòng bị khối sau ghi đè thành đầu dòng sau. Điểm ở cuối văn bản vượt tổng độ dài (đã thiếu các ký tự xuống dòng) nên không tìm được, và con trỏ về đầu khối đầu tiên.
> - Bản viết lại: mỗi khối chiếm `độ dài + 1`, trừ khối cuối; `pointAt` và `offsetOf` ngược nhau; hướng chọn lấy từ anchor và focus; dòng trống cuối chỉ được gộp khi nguồn là `contenteditable`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/caret-flat-to-blocks" title="Demo Giữ con trỏ khi đổi ô nhập thường sang trình soạn thảo khối" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/caret-flat-to-blocks" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/caretBlocks.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/caretBlocks.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Đặt con trỏ đâu đó trong "Ô nhập chữ thường" (ba dòng có sẵn), hoặc bôi đen một đoạn, rồi bấm "Chuyển sang trình soạn thảo". Demo vẽ các khối bản gốc và bản mới dựng ra, với dấu "│" ở vị trí con trỏ. Ở dòng đầu, log ghi "Bản gốc: khớp (con trỏ ở dòng đầu)". Từ dòng hai trở đi, log ghi "Bản gốc: con trỏ lệch … ký tự (bằng số dòng phía trước)" và ô "Bản gốc lệch (ký tự)" cập nhật. "Con trỏ ở cuối rồi chuyển" cho dòng lỗi "Bản gốc: không tìm được điểm, vùng chọn bị bỏ, con trỏ về đầu khối đầu tiên". "Con trỏ đầu dòng 2 rồi chuyển" là trường hợp ghi đè ở ranh giới dòng. "Dòng trống ở cuối" nạp một danh sách kết thúc bằng hai lần xuống dòng và cho thấy bản gốc tách ít hơn bản mới một khối.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// getEditorStateFromContentEditableState, nhánh plain-text (rút gọn, tên đặt lại)
function fromPlainText({ text, selectionOffsets, hasFocus }) {
  const content = ContentState.createFromText(text.replace(/\n\n$/, '\n'));
  let editorState = EditorState.createWithContent(content);
  if (selectionOffsets) {
    let start, end, backward;
    let total = 0;
    for (let block = content.getFirstBlock(); block; block = content.getBlockAfter(block.getKey())) {
      const before = total;
      total += block.getLength();                       // không cộng ký tự xuống dòng
      if (total >= selectionOffsets.start && selectionOffsets.start - before >= 0)
        start = { key: block.getKey(), offset: selectionOffsets.start - before };
      if (total >= selectionOffsets.end && selectionOffsets.end - before >= 0)
        end = { key: block.getKey(), offset: selectionOffsets.end - before };
      if (backward == null)
        backward = end && !start ? true : start && !end ? false : start && end ? start.offset > end.offset : undefined;
    }
    if (start && end) {
      const sel = editorState.getSelection().merge({
        anchorKey: start.key, anchorOffset: start.offset, focusKey: end.key, focusOffset: end.offset, isBackward: !!backward,
      });
      editorState = EditorState.forceSelection(editorState, sel);
    }
  } else if (hasFocus) {
    editorState = EditorState.moveFocusToEnd(editorState);
  }
  return editorState;
}
```

Nhánh còn lại (`editor-state-based`) chỉ gắn decorator vào `EditorState` đã có.

## Bên trong: ba lỗi trong một vòng lặp

Lấy văn bản `ab\ncd\nef`. Chuỗi phẳng có 8 ký tự: `a b ⏎ c d ⏎ e f`, offset từ 0 tới 8. Ba khối `ab`, `cd`, `ef`, mỗi khối dài 2.

**Thiếu ký tự xuống dòng.** Offset 6 là đầu dòng ba (`ab⏎cd⏎` rồi tới `ef`). Vòng lặp: khối 1 kết thúc ở tổng 2, khối 2 ở tổng 4, khối 3 có `before = 4`, nên offset trong khối là 6 − 4 = 2, tức `ef` rồi con trỏ ở cuối. Phép cộng thiếu hai ký tự xuống dòng nên điểm trôi sang phải hai ký tự. Ở dòng thứ n, độ lệch là n − 1.

Dấu │ là vị trí con trỏ:

| Offset phẳng | Vị trí thật | Bản gốc | Bản viết lại |
| --- | --- | --- | --- |
| 1 | `a│b` | `a│b` | `a│b` |
| 2 | `ab│` (cuối dòng 1) | `│cd` (bị ghi đè sang dòng 2) | `ab│` |
| 3 | `│cd` | `c│d` | `│cd` |
| 5 | `cd│` | `e│f` | `cd│` |
| 6 | `│ef` | `ef│` | `│ef` |
| 8 | `ef│` (cuối văn bản) | không tìm được | `ef│` |

**Không dừng.** Điều kiện `total >= start && start - before >= 0` đúng cho khối chứa điểm, và cũng đúng cho khối ngay sau nếu điểm nằm ở cuối khối trước (vì khi đó `start - before` bằng 0 ở khối sau). Không có `break`, nên khối sau ghi đè. Con trỏ ở cuối dòng một nhảy xuống đầu dòng hai.

**Không tìm được ở cuối.** Tổng độ dài các khối (6) nhỏ hơn độ dài chuỗi phẳng (8). Điểm ở offset 7 hay 8 không thoả `total >= start` ở khối nào, `start` không được gán, và nhánh `if (start && end)` bị bỏ qua: `EditorState` giữ vùng chọn mặc định ở đầu khối đầu tiên. Đây là trường hợp phổ biến nhất trong thực tế, vì người đang gõ thường để con trỏ ở cuối. Với văn bản một dòng, không có ký tự xuống dòng nào để thiếu, nên mọi thứ đúng; tôi đoán đó là lý do lỗi ít bị thấy.

**Hướng chọn.** `isBackward` được suy ra từ thứ tự tìm thấy `start` và `end`. Nhưng `selectionOffsets` dạng `{ start, end }` luôn có `start <= end` (giống `selectionStart`/`selectionEnd` của `textarea`), nên thông tin người dùng kéo chọn từ phải sang trái đã mất trước khi vào hàm. `textarea` có `selectionDirection` riêng cho việc đó.

**Dòng trống cuối.** `replace(/\n\n$/, '\n')` gộp hai lần xuống dòng ở cuối. Với `contenteditable`, trình duyệt hay để lại một `\n` thừa sau dòng trống cuối (một `<br>` để dòng có chiều cao), nên gộp là hợp lý. Với `textarea`, `ab\n\n` nghĩa là người dùng đã gõ hai lần Enter; gộp làm mất một dòng, và offset con trỏ ở dòng đó trỏ ra ngoài văn bản.

## Viết lại

::: spoiler `src/lib/caretBlocks.ts`: đổi offset phẳng sang (khối, offset) và ngược lại, cùng bản mô phỏng vòng lặp gốc
```ts /**
 * Đổi vị trí con trỏ trong chuỗi phẳng (ô nhập thường) sang (khối, offset) của trình soạn thảo
 * dạng khối, và ngược lại: bản viết lại ý tưởng của getEditorStateFromContentEditableState
 * (Facebook). Viết lại từ đầu. Các hàm `legacy*` mô phỏng hành vi bản gốc để so sánh.
 */

export interface Block {
  key: string;
  text: string;
}

export interface BlockPoint {
  key: string;
  offset: number;
}

export interface FlatSelection {
  /** Điểm neo (nơi bắt đầu kéo chọn). Có thể lớn hơn `focus` khi chọn ngược. */
  anchor: number;
  focus: number;
}

export interface BlockSelection {
  anchor: BlockPoint;
  focus: BlockPoint;
  isBackward: boolean;
}

/** Bản gốc thay một cặp "\n\n" ở cuối bằng một "\n" trước khi tách khối. */
export function legacyBlocksFromText(text: string): Block[] {
  return text
    .replace(/\n\n$/, '\n')
    .split('\n')
    .map((t, i) => ({ key: `b${i}`, text: t }));
}

/**
 * Tách chuỗi thành khối theo "\n". `contentEditableTail`: bỏ đúng một "\n" thừa ở cuối, thứ mà
 * contenteditable hay để lại sau dòng trống cuối cùng. Ô nhập thường (textarea) không có thói quen
 * đó, nên mặc định giữ nguyên.
 */
export function blocksFromText(text: string, options: { contentEditableTail?: boolean } = {}): Block[] {
  const source = options.contentEditableTail && text.endsWith('\n\n') ? text.slice(0, -1) : text;
  return source.split('\n').map((t, i) => ({ key: `b${i}`, text: t }));
}

/**
 * Mô phỏng vòng lặp bản gốc: cộng dồn độ dài khối mà không cộng ký tự xuống dòng, và không dừng
 * khi đã tìm thấy, nên khối sau ghi đè khối trước nếu điều kiện vẫn đúng.
 */
export function legacySelection(blocks: readonly Block[], sel: { start: number; end: number }): BlockSelection | null {
  let start: BlockPoint | undefined;
  let end: BlockPoint | undefined;
  let backward: boolean | undefined;
  let total = 0;
  for (const b of blocks) {
    const before = total;
    total += b.text.length;
    if (total >= sel.start && sel.start - before >= 0) start = { key: b.key, offset: sel.start - before };
    if (total >= sel.end && sel.end - before >= 0) end = { key: b.key, offset: sel.end - before };
    if (backward === undefined) {
      if (end && !start) backward = true;
      else if (start && !end) backward = false;
      else if (start && end) backward = start.offset > end.offset;
    }
  }
  return start && end ? { anchor: start, focus: end, isBackward: Boolean(backward) } : null;
}

/** Offset phẳng → điểm trong khối. Mỗi khối chiếm `độ dài + 1` ký tự (ký tự xuống dòng), trừ khối cuối. */
export function pointAt(blocks: readonly Block[], offset: number): BlockPoint {
  if (blocks.length === 0) throw new RangeError('Cần ít nhất một khối');
  let rest = Math.max(0, offset);
  for (let i = 0; i < blocks.length; i++) {
    const len = blocks[i].text.length;
    if (rest <= len || i === blocks.length - 1) return { key: blocks[i].key, offset: Math.min(rest, len) };
    rest -= len + 1;
  }
  /* c8 ignore next */
  throw new Error('không tới được');
}

/** Điểm trong khối → offset phẳng. Ngược của `pointAt`. */
export function offsetOf(blocks: readonly Block[], point: BlockPoint): number {
  let total = 0;
  for (const b of blocks) {
    if (b.key === point.key) return total + Math.min(Math.max(0, point.offset), b.text.length);
    total += b.text.length + 1;
  }
  throw new RangeError(`Không có khối ${point.key}`);
}

/** Thứ tự tài liệu của hai điểm: âm nếu a đứng trước b. */
export function comparePoints(blocks: readonly Block[], a: BlockPoint, b: BlockPoint): number {
  return offsetOf(blocks, a) - offsetOf(blocks, b);
}

/** Vùng chọn phẳng → vùng chọn theo khối, giữ hướng chọn. */
export function toBlockSelection(blocks: readonly Block[], sel: FlatSelection): BlockSelection {
  const anchor = pointAt(blocks, sel.anchor);
  const focus = pointAt(blocks, sel.focus);
  return { anchor, focus, isBackward: comparePoints(blocks, anchor, focus) > 0 };
}

/** Vùng chọn theo khối → vùng chọn phẳng, cho chiều chuyển ngược (trình soạn thảo về ô nhập thường). */
export function toFlatSelection(blocks: readonly Block[], sel: BlockSelection): FlatSelection {
  return { anchor: offsetOf(blocks, sel.anchor), focus: offsetOf(blocks, sel.focus) };
}

/** Ghép khối lại thành chuỗi, chèn "|" ở vị trí điểm, để hiển thị và viết test dễ đọc. */
export function renderWithCaret(blocks: readonly Block[], point: BlockPoint): string {
  return blocks.map((b) => (b.key === point.key ? b.text.slice(0, point.offset) + '|' + b.text.slice(point.offset) : b.text)).join('\n');
}
```
:::

## Đi qua code

**`blocksFromText(text, { contentEditableTail })`** tách theo `\n`. Chỉ khi nguồn là `contenteditable` mới bỏ đúng một `\n` cuối nếu chuỗi kết thúc bằng `\n\n`. Mặc định giữ nguyên, nên `ab\n\n` cho ba khối `ab`, rỗng, rỗng.

**`pointAt(blocks, offset)`** đi qua từng khối với phần còn lại `rest`. Nếu `rest <= độ dài khối`, điểm nằm trong khối này (kể cả ở cuối khối, `rest` bằng độ dài): trả ngay, nên không có chuyện khối sau ghi đè. Nếu không, trừ `độ dài + 1` (khối và ký tự xuống dòng sau nó) rồi sang khối sau. Khối cuối nhận mọi phần dư, kẹp về độ dài của nó, nên offset vượt quá văn bản thành cuối văn bản thay vì mất vùng chọn.

**`offsetOf(blocks, point)`** là chiều ngược: cộng `độ dài + 1` của các khối trước khối chứa điểm, cộng offset (kẹp trong khối). Với mọi offset hợp lệ, `offsetOf(blocks, pointAt(blocks, x)) === x`; test bên dưới kiểm tính chất đó trên toàn bộ chuỗi.

**`toBlockSelection(blocks, { anchor, focus })`** nhận anchor và focus thay vì start và end, nên hướng chọn được giữ: `isBackward` là `comparePoints(anchor, focus) > 0`. Từ `textarea`, anchor và focus lấy từ `selectionStart`, `selectionEnd` và `selectionDirection`. **`toFlatSelection`** cho chiều ngược lại, khi hạ trình soạn thảo về ô nhập thường.

**`legacyBlocksFromText`** và **`legacySelection`** mô phỏng đúng vòng lặp gốc trên mảng khối thuần, để demo và test so được hai bản. **`renderWithCaret`** chèn `|` vào vị trí điểm, giúp test đọc như văn bản.

## Tại sao không làm cách khác?

**Dùng tiện ích có sẵn của Draft.js.** Draft có các hàm đổi giữa vị trí DOM và vùng chọn (`getDraftEditorSelection` và họ hàng), nhưng chúng làm việc với DOM của chính trình soạn thảo, không với một chuỗi phẳng từ ô nhập khác. Bài toán ở đây là thuần số học trên chuỗi, nên một hàm nhỏ có test là đủ.

**Giữ ký tự xuống dòng trong khối.** Nếu khối chứa cả `\n` cuối, phép cộng độ dài tự đúng. Nhưng khối trong Draft không chứa ký tự xuống dòng; thêm vào sẽ làm sai mọi thứ khác. Cộng `+ 1` khi đi qua ranh giới là cách gọn hơn.

**Đặt con trỏ ở cuối mỗi khi chuyển.** Bản gốc làm vậy khi không có `selectionOffsets` mà ô đang focus. Đó là phương án dự phòng chấp nhận được; nhưng khi đã có offset, dùng đúng nó tốt hơn nhiều so với rơi về đầu văn bản.

## Edge case và cạm bẫy

- **`\r\n`.** Văn bản dán từ Windows có thể chứa `\r\n`. `textarea` chuẩn hoá về `\n` trong `value` (theo đặc tả HTML), nhưng nguồn khác thì không; chuẩn hoá trước khi tách, và nhớ rằng offset tính trên chuỗi đã chuẩn hoá.
- **Ký tự ngoài BMP.** Offset của `textarea` và của Draft đều tính theo đơn vị UTF-16, nên emoji chiếm hai đơn vị ở cả hai phía và không gây lệch. Lệch chỉ xảy ra nếu một phía đếm theo code point (ví dụ `[...text].length`).
- **Văn bản rỗng.** Một khối rỗng, mọi offset kẹp về 0. `pointAt` ném `RangeError` khi không có khối nào, vì một trình soạn thảo luôn có ít nhất một khối.
- **`selectionDirection` là `none`.** Một số trình duyệt trả `none` khi không biết hướng; coi như chọn xuôi.
- **Văn bản đổi giữa lúc đọc offset và lúc dựng.** Đọc `value` và vùng chọn cùng một lúc, ngay trước khi thay ô, như demo làm (đọc thẳng từ phần tử thay vì từ state đã cũ).

## Dùng trong dự án

```tsx
import { EditorState, ContentState, SelectionState } from 'draft-js';
import { blocksFromText, toBlockSelection } from './lib/caretBlocks';

export function upgradeTextarea(el: HTMLTextAreaElement): EditorState {
  const text = el.value;
  const content = ContentState.createFromText(text);
  const keys = content.getBlocksAsArray().map((b) => b.getKey());
  const blocks = blocksFromText(text).map((b, i) => ({ ...b, key: keys[i] }));
  const backward = el.selectionDirection === 'backward';
  const sel = toBlockSelection(blocks, {
    anchor: backward ? el.selectionEnd : el.selectionStart,
    focus: backward ? el.selectionStart : el.selectionEnd,
  });
  const state = EditorState.createWithContent(content);
  const selection = SelectionState.createEmpty(sel.anchor.key).merge({
    anchorKey: sel.anchor.key,
    anchorOffset: sel.anchor.offset,
    focusKey: sel.focus.key,
    focusOffset: sel.focus.offset,
    isBackward: sel.isBackward,
    hasFocus: document.activeElement === el,
  });
  return EditorState.forceSelection(state, selection);
}
```

`ContentState.createFromText` tách theo dòng giống `blocksFromText` khi không bật `contentEditableTail`, nên chỉ cần thay khoá tạm bằng khoá thật của Draft theo thứ tự.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { blocksFromText, legacyBlocksFromText, legacySelection, offsetOf, pointAt, renderWithCaret, toBlockSelection, toFlatSelection } from './caretBlocks';

const text = 'ab\ncd\nef';
const blocks = blocksFromText(text);
const caret = (x: number) => renderWithCaret(blocks, pointAt(blocks, x));
const oldCaret = (x: number) => {
  const s = legacySelection(blocks, { start: x, end: x });
  return s ? renderWithCaret(blocks, s.anchor) : null;
};

describe('caretBlocks', () => {
  it('bản mới đặt con trỏ đúng ở mọi vị trí', () => {
    expect(caret(2)).toBe('ab|\ncd\nef');
    expect(caret(3)).toBe('ab\n|cd\nef');
    expect(caret(8)).toBe('ab\ncd\nef|');
  });

  it('bản gốc: ghi đè ở ranh giới, lệch theo số dòng, mất điểm ở cuối', () => {
    expect(oldCaret(2)).toBe('ab\n|cd\nef');
    expect(oldCaret(3)).toBe('ab\nc|d\nef');
    expect(oldCaret(6)).toBe('ab\ncd\nef|');
    expect(oldCaret(8)).toBeNull();
  });

  it('pointAt và offsetOf ngược nhau trên toàn bộ chuỗi', () => {
    for (let x = 0; x <= text.length; x++) expect(offsetOf(blocks, pointAt(blocks, x))).toBe(x);
  });

  it('giữ hướng chọn ngược và đổi về được', () => {
    const sel = toBlockSelection(blocks, { anchor: 7, focus: 1 });
    expect(sel.isBackward).toBe(true);
    expect(toFlatSelection(blocks, sel)).toEqual({ anchor: 7, focus: 1 });
  });

  it('dòng trống cuối: textarea giữ, contenteditable bỏ một dòng thừa, bản gốc luôn bỏ', () => {
    expect(blocksFromText('ab\n\n')).toHaveLength(3);
    expect(blocksFromText('ab\n\n', { contentEditableTail: true })).toHaveLength(2);
    expect(legacyBlocksFromText('ab\n\n')).toHaveLength(2);
  });
});
```
:::

## So với thư viện và chuẩn web

- **HTML `textarea`**: `selectionStart`, `selectionEnd` luôn theo thứ tự tăng, hướng nằm ở `selectionDirection`; `value` dùng `\n` cho xuống dòng.
- **Draft.js** `SelectionState` có `anchorKey`, `anchorOffset`, `focusKey`, `focusOffset`, `isBackward`; `EditorState.forceSelection` đặt vùng chọn và buộc DOM theo.
- **Lexical** và **ProseMirror** cũng đánh địa chỉ vị trí theo cấu trúc (nút và offset, hay vị trí số tính cả ranh giới nút). ProseMirror tính mỗi ranh giới khối là một bước vị trí, cùng ý với việc cộng `+ 1` ở đây.
- **Selection API** (`Selection.anchorNode`, `focusNode`) giữ hướng chọn tự nhiên; đổi từ đó sang hai con số cần đúng loại phép tính trong bài này.
- Trong series: [Đổi vùng chọn của trình duyệt thành hai con số, và đổi ngược lại](/blogs/facebook-selection-text-offsets), [Đặt lại vùng chọn có hướng qua nhiều lá chữ](/blogs/facebook-draft-directional-selection), [Ô bình luận tự giãn bằng một textarea gương](/blogs/facebook-textarea-autosize-mirror).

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
- **#313 Giữ con trỏ khi đổi sang soạn thảo khối** (bài này)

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




