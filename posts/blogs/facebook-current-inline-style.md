---
title: 'Học từ Facebook #325: Nút B sáng hay tắt, kiểu chữ tại con trỏ, ký tự đầu vùng chọn và kiểu chờ sống qua Enter'
description: 'Trong Draft.js, getCurrentInlineStyle quyết định nút đậm, nghiêng trên thanh công cụ sáng hay tắt, còn toggleInlineStyle quyết định bấm nút thì thêm hay bỏ. Con trỏ lấy kiểu của ký tự đứng trước, vùng chọn lấy kiểu của ký tự đầu, dòng trống lấy kiểu của dòng không trống phía trên, và bấm nút khi chưa chọn gì thì đặt một kiểu chờ sống qua Enter nhưng mất khi con trỏ di chuyển. Bài này đọc các quy tắc đó, viết lại trên mô hình nhỏ và thêm trạng thái lẫn lộn.'
date: '2026-12-24T23:50'
series: facebook
seriesOrder: 325
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-current-inline-style.png
tags: ['facebook', 'draft-js', 'rich-text', 'editor', 'ux']
---

Đặt con trỏ ngay sau một chữ in đậm, nút B trên thanh công cụ sáng. Gõ tiếp thì chữ mới cũng đậm. Đặt con trỏ ở đầu dòng tiếp theo, nút B tắt. Chọn một đoạn nửa đậm nửa thường, nút B sáng hay tắt? Bấm vào thì cả đoạn thành đậm hay thành thường? Mỗi trình soạn thảo trả lời hơi khác, và người dùng nhận ra ngay khi câu trả lời không như họ đoán.

Draft.js là thư viện trình soạn thảo của Facebook, mã nguồn mở theo giấy phép MIT. Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), câu trả lời nằm ở `EditorState.getCurrentInlineStyle`, `RichTextEditorUtil.toggleInlineStyle` và một danh sách nhỏ trong `EditorState.push`. Vì giấy phép MIT, bài này viết lại khá sát logic, trên một mô hình dữ liệu nhỏ hơn.

> [!TIP]
> **Tóm tắt**
> - Con trỏ (vùng chọn rỗng): lấy kiểu của ký tự **đứng trước** con trỏ. Ở đầu block thì lấy ký tự đầu của block. Block rỗng thì đi ngược lên block không rỗng gần nhất và lấy ký tự cuối của nó; không có thì không có kiểu nào.
> - Vùng chọn: lấy kiểu của ký tự **đầu** vùng chọn; nếu vùng bắt đầu ở cuối block thì lấy ký tự trước đó. Phần còn lại của vùng không được xét.
> - Bấm B khi con trỏ không chọn gì: nội dung không đổi, chỉ có một "kiểu chờ" (inline style override) bằng kiểu hiện tại thêm hoặc bớt B. Chữ gõ tiếp nhận kiểu chờ.
> - Kiểu chờ sống qua ba loại thay đổi: tách block (Enter), đổi loại block, đổi độ sâu. Mọi thay đổi khác (gõ chữ, xoá) và mọi lần đổi vùng chọn đều xoá nó.
> - Bấm B khi có vùng chọn: nếu kiểu hiện tại (tức ký tự đầu) có B thì bỏ B khỏi cả vùng, không thì thêm B cho cả vùng.
> - Bản viết lại giữ các quy tắc trên và thêm `rangeState` ('all' | 'some' | 'none') cho trạng thái lẫn lộn, cùng `toggleByMajority` thêm B khi vùng lẫn lộn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/current-inline-style" title="Demo Nút B sáng hay tắt: kiểu chữ tại con trỏ và kiểu chờ" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/current-inline-style" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/currentInlineStyle.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/currentInlineStyle.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba dòng: "Giá **giảm 30%** hôm nay", một dòng trống, và "_Mua ngay_". Các nút hàng trên đặt con trỏ hoặc vùng chọn. 'Con trỏ ngay sau chữ đậm' làm nút B sáng; 'Con trỏ ở dòng trống' làm nút B tắt, vì ký tự cuối của dòng một là chữ thường. Chọn 'Chọn "giảm 30% hôm" (đầu đậm)': ô 'Nút B theo Draft.js' là "sáng", ô 'B xét cả vùng' là "lẫn lộn"; bấm 'B' thì cả vùng mất đậm, còn bấm 'B, xét cả vùng' thì cả vùng thành đậm. Đặt con trỏ ở dòng trống, bấm 'I', bấm 'Enter', rồi 'Gõ "mới"': chữ "mới" nghiêng, vì kiểu chờ sống qua Enter. Bấm 'I' rồi bấm một nút đặt con trỏ khác thì ô 'Kiểu chờ' về "không có".

## Facebook làm thế nào?

Rút gọn, tên đặt lại (Draft.js, giấy phép MIT):

```js
// EditorState.getCurrentInlineStyle và hai hàm phụ (rút gọn, tên đặt lại)
function currentStyle(editorState) {
  const override = editorState.getInlineStyleOverride();
  if (override != null) return override;
  const content = editorState.getCurrentContent();
  const sel = editorState.getSelection();
  return sel.isCollapsed() ? styleAtCaret(content, sel) : styleAtRangeStart(content, sel);
}
function styleAtCaret(content, sel) {
  const block = content.getBlockForKey(sel.getStartKey());
  const offset = sel.getStartOffset();
  if (offset > 0) return block.getInlineStyleAt(offset - 1);
  return block.getLength() ? block.getInlineStyleAt(0) : styleBefore(content, sel.getStartKey());
}
function styleAtRangeStart(content, sel) {
  const block = content.getBlockForKey(sel.getStartKey());
  const offset = sel.getStartOffset();
  if (offset < block.getLength()) return block.getInlineStyleAt(offset);
  return offset > 0 ? block.getInlineStyleAt(offset - 1) : styleBefore(content, sel.getStartKey());
}
function styleBefore(content, key) {
  const prev = content.getBlockMap().reverse()
    .skipUntil((_, k) => k === key).skip(1)
    .skipUntil((b) => b.getLength()).first();
  return prev ? prev.getInlineStyleAt(prev.getLength() - 1) : OrderedSet();
}

// RichTextEditorUtil.toggleInlineStyle (rút gọn)
function toggle(editorState, style) {
  const sel = editorState.getSelection();
  const cur = editorState.getCurrentInlineStyle();
  if (sel.isCollapsed()) return EditorState.setInlineStyleOverride(editorState, cur.has(style) ? cur.remove(style) : cur.add(style));
  const content = editorState.getCurrentContent();
  const next = cur.has(style)
    ? DraftModifier.removeInlineStyle(content, sel, style)
    : DraftModifier.applyInlineStyle(content, sel, style);
  return EditorState.push(editorState, next, 'change-inline-style');
}

// trong EditorState.push (rút gọn)
const keepOverride = ['adjust-depth', 'change-block-type', 'split-block'].includes(changeType);
// override mới = keepOverride ? override cũ : null
```

## Bên trong: ký tự nào đại diện cho "hiện tại"

**Con trỏ lấy ký tự đứng trước.** Khi bạn gõ, chữ mới nối vào sau chữ vừa gõ, nên kiểu "hiện tại" là kiểu của chữ bên trái. Đặt con trỏ ngay sau "30%" đậm thì gõ tiếp vẫn đậm, đúng cảm giác "đang viết tiếp đoạn đậm". Hệ quả là để thoát khỏi đoạn đậm khi gõ ở cuối, người dùng phải bấm B (đặt kiểu chờ) chứ không thể đặt con trỏ "ra ngoài" đoạn đậm.

**Đầu block lấy ký tự đầu.** Bên trái không có gì, nên lấy bên phải. Gõ ở đầu một dòng đang đậm thì chữ mới đậm theo.

**Block rỗng đi ngược lên.** Dòng trống không có ký tự nào. Draft.js lấy ký tự cuối của dòng không rỗng gần nhất phía trên, tức là chỗ bạn vừa viết xong rồi Enter hai lần. Dòng đầu tiên trống thì không có kiểu nào.

**Vùng chọn chỉ nhìn ký tự đầu.** Đây là lựa chọn đơn giản nhất: một ký tự đại diện cho cả vùng. Với vùng toàn đậm hoặc toàn thường thì đúng. Với vùng lẫn lộn, nút sáng hay tắt tuỳ ký tự đầu, và bấm vào thì làm ngược với trạng thái của ký tự đầu cho cả vùng. Chọn "giảm 30% hôm" (đầu đậm) rồi bấm B: cả vùng mất đậm. Chọn "Giá giảm" (đầu thường) rồi bấm B: cả vùng thành đậm. Người dùng chọn từ trái sang phải hay phải sang trái không đổi kết quả, vì "đầu" là đầu theo thứ tự tài liệu.

**Kiểu chờ.** Bấm B khi không chọn gì thì chưa có chữ nào để tô, nên Draft.js lưu ý định vào `inlineStyleOverride`. Theo tôi biết, phần xử lý gõ phím của Draft.js đọc `getCurrentInlineStyle()` (trả kiểu chờ nếu có) khi chèn ký tự. `push` xoá kiểu chờ sau mọi thay đổi trừ ba loại: Enter để xuống dòng, đổi loại block (đoạn thành tiêu đề), đổi độ sâu (thụt lề danh sách). Ba thao tác này không chèn chữ, nên ý định "chữ sắp gõ sẽ đậm" vẫn còn nguyên. Đổi vùng chọn (`acceptSelection`, `forceSelection`) cũng xoá kiểu chờ: bấm B rồi click chỗ khác thì ý định cũ không còn áp dụng ở đó.

## Viết lại

::: spoiler `src/lib/currentInlineStyle.ts`: quy tắc của Draft.js trên mô hình nhỏ, cộng trạng thái lẫn lộn
```ts /**
 * "Nút B đang sáng hay tắt?": kiểu chữ hiện tại tại con trỏ hoặc vùng chọn, cộng "kiểu chờ"
 * (override) khi bấm B lúc chưa chọn gì. Viết lại sát logic của Draft.js
 * (EditorState.getCurrentInlineStyle, RichTextEditorUtil.toggleInlineStyle, EditorState.push;
 * Draft.js © Meta Platforms, Inc., giấy phép MIT), trên một mô hình dữ liệu nhỏ hơn.
 *
 * Quy tắc của Draft.js:
 *  - con trỏ (vùng chọn rỗng): lấy kiểu của ký tự NGAY TRƯỚC con trỏ; ở đầu block thì lấy ký tự đầu;
 *    block rỗng thì đi ngược lên block không rỗng gần nhất và lấy ký tự cuối của nó;
 *  - vùng chọn: lấy kiểu của ký tự ĐẦU vùng chọn (không xét phần còn lại);
 *  - bấm B lúc con trỏ: không sửa nội dung, chỉ đặt override; chữ gõ tiếp nhận override;
 *  - override sống qua Enter (split-block), đổi loại block, đổi độ sâu; mất khi có thay đổi khác
 *    (gõ chữ, xoá...) hoặc khi con trỏ di chuyển;
 *  - bấm B lúc có vùng chọn: nếu kiểu hiện tại (ký tự đầu) có B thì bỏ B khỏi CẢ vùng, không thì
 *    thêm B cho cả vùng.
 * Phần thêm (không có trong Draft.js): `rangeState` trả 'all' | 'some' | 'none' để nút hiện trạng thái
 * "lẫn lộn", và `toggleByMajority` chọn thêm/bỏ theo cả vùng thay vì ký tự đầu.
 */

export type Style = 'BOLD' | 'ITALIC' | 'UNDERLINE';

export interface Char {
  ch: string;
  styles: ReadonlySet<Style>;
}

export interface Block {
  key: string;
  chars: Char[];
}

/** Điểm đầu và cuối đã sắp theo thứ tự tài liệu. offset tính theo ký tự trong `chars`. */
export interface Selection {
  startBlock: number;
  startOffset: number;
  endBlock: number;
  endOffset: number;
}

export type ChangeType = 'insert-characters' | 'split-block' | 'change-block-type' | 'adjust-depth' | 'change-inline-style' | 'backspace-character';

export interface EditorState {
  blocks: Block[];
  selection: Selection;
  override: ReadonlySet<Style> | null;
  lastChange: ChangeType | null;
}

const EMPTY: ReadonlySet<Style> = new Set();

export const isCollapsed = (s: Selection) => s.startBlock === s.endBlock && s.startOffset === s.endOffset;
export const caret = (block: number, offset: number): Selection => ({ startBlock: block, startOffset: offset, endBlock: block, endOffset: offset });

export function fromText(lines: Array<Array<[string, Style[]]>>): Block[] {
  return lines.map((parts, i) => ({
    key: `b${i}`,
    chars: parts.flatMap(([text, styles]) => Array.from(text).map((ch) => ({ ch, styles: new Set(styles) }))),
  }));
}

export function createState(blocks: Block[], selection: Selection = caret(0, 0)): EditorState {
  return { blocks, selection, override: null, lastChange: null };
}

/** Block không rỗng gần nhất phía trên, lấy kiểu ký tự cuối. */
function styleBeforeBlock(blocks: Block[], index: number): ReadonlySet<Style> {
  for (let i = index - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.chars.length > 0) return b.chars[b.chars.length - 1].styles;
  }
  return EMPTY;
}

export function styleAtCaret(blocks: Block[], sel: Selection): ReadonlySet<Style> {
  const block = blocks[sel.startBlock];
  if (sel.startOffset > 0) return block.chars[sel.startOffset - 1].styles;
  return block.chars.length > 0 ? block.chars[0].styles : styleBeforeBlock(blocks, sel.startBlock);
}

export function styleAtRangeStart(blocks: Block[], sel: Selection): ReadonlySet<Style> {
  const block = blocks[sel.startBlock];
  if (sel.startOffset < block.chars.length) return block.chars[sel.startOffset].styles;
  return sel.startOffset > 0 ? block.chars[sel.startOffset - 1].styles : styleBeforeBlock(blocks, sel.startBlock);
}

export function currentStyle(state: EditorState): ReadonlySet<Style> {
  if (state.override != null) return state.override;
  return isCollapsed(state.selection) ? styleAtCaret(state.blocks, state.selection) : styleAtRangeStart(state.blocks, state.selection);
}

/** Các ký tự nằm trong vùng chọn. */
function forEachSelected(state: EditorState, fn: (c: Char, block: number, offset: number) => void) {
  const s = state.selection;
  for (let b = s.startBlock; b <= s.endBlock; b++) {
    const chars = state.blocks[b].chars;
    const from = b === s.startBlock ? s.startOffset : 0;
    const to = b === s.endBlock ? s.endOffset : chars.length;
    for (let i = from; i < to; i++) fn(chars[i], b, i);
  }
}

function withStyle(styles: ReadonlySet<Style>, style: Style, on: boolean): ReadonlySet<Style> {
  const next = new Set(styles);
  if (on) next.add(style);
  else next.delete(style);
  return next;
}

function setRangeStyle(state: EditorState, style: Style, on: boolean): Block[] {
  const blocks = state.blocks.map((b) => ({ ...b, chars: b.chars.slice() }));
  forEachSelected(state, (c, b, i) => {
    blocks[b].chars[i] = { ch: c.ch, styles: withStyle(c.styles, style, on) };
  });
  return blocks;
}

/** Override chỉ sống qua ba loại thay đổi này (theo EditorState.push). */
const KEEPS_OVERRIDE: ChangeType[] = ['adjust-depth', 'change-block-type', 'split-block'];

function push(state: EditorState, blocks: Block[], selection: Selection, change: ChangeType): EditorState {
  return {
    blocks,
    selection,
    lastChange: change,
    override: KEEPS_OVERRIDE.includes(change) ? state.override : null,
  };
}

/** Hành vi Draft.js. */
export function toggleInlineStyle(state: EditorState, style: Style): EditorState {
  const cur = currentStyle(state);
  if (isCollapsed(state.selection)) return { ...state, override: withStyle(cur, style, !cur.has(style)) };
  return push(state, setRangeStyle(state, style, !cur.has(style)), state.selection, 'change-inline-style');
}

export type RangeState = 'all' | 'some' | 'none';

/** Phần thêm: xét cả vùng chọn. */
export function rangeState(state: EditorState, style: Style): RangeState {
  if (isCollapsed(state.selection)) return currentStyle(state).has(style) ? 'all' : 'none';
  let yes = 0;
  let total = 0;
  forEachSelected(state, (c) => {
    total++;
    if (c.styles.has(style)) yes++;
  });
  if (total === 0 || yes === 0) return 'none';
  return yes === total ? 'all' : 'some';
}

/** Phần thêm: vùng lẫn lộn thì THÊM cho cả vùng (giống nhiều trình soạn thảo văn bản). */
export function toggleByMajority(state: EditorState, style: Style): EditorState {
  if (isCollapsed(state.selection)) return toggleInlineStyle(state, style);
  const on = rangeState(state, style) !== 'all';
  return push(state, setRangeStyle(state, style, on), state.selection, 'change-inline-style');
}

/** Gõ chữ tại con trỏ: dùng override nếu có, không thì kiểu tại con trỏ. */
export function insertText(state: EditorState, text: string): EditorState {
  if (!isCollapsed(state.selection)) throw new Error('demo này chỉ gõ khi con trỏ không chọn gì');
  const styles = currentStyle(state);
  const { startBlock: b, startOffset: o } = state.selection;
  const blocks = state.blocks.map((x, i) =>
    i === b ? { ...x, chars: [...x.chars.slice(0, o), ...Array.from(text).map((ch) => ({ ch, styles })), ...x.chars.slice(o)] } : x,
  );
  return push(state, blocks, caret(b, o + Array.from(text).length), 'insert-characters');
}

/** Enter: tách block tại con trỏ. */
export function splitBlock(state: EditorState): EditorState {
  const { startBlock: b, startOffset: o } = state.selection;
  const cur = state.blocks[b];
  const left = { key: cur.key, chars: cur.chars.slice(0, o) };
  const right = { key: `${cur.key}.${state.blocks.length}`, chars: cur.chars.slice(o) };
  const blocks = [...state.blocks.slice(0, b), left, right, ...state.blocks.slice(b + 1)];
  return push(state, blocks, caret(b + 1, 0), 'split-block');
}

/** Đổi vùng chọn (click, phím mũi tên): override mất. */
export function select(state: EditorState, selection: Selection): EditorState {
  return { ...state, selection, override: null };
}

export function plainText(state: EditorState): string {
  return state.blocks.map((b) => b.chars.map((c) => c.ch).join('')).join('\n');
}

/** Hiển thị kiểu chữ dạng markup ngắn: **đậm**, _nghiêng_ (chỉ để demo, không xử lý lồng nhau phức tạp). */
export function describe(blocks: Block[]): string[] {
  return blocks.map((b) => {
    let out = '';
    let prev = '';
    for (const c of b.chars) {
      const tag = `${c.styles.has('BOLD') ? 'B' : ''}${c.styles.has('ITALIC') ? 'I' : ''}${c.styles.has('UNDERLINE') ? 'U' : ''}`;
      if (tag !== prev) {
        if (prev) out += `]`;
        if (tag) out += `[${tag}:`;
        prev = tag;
      }
      out += c.ch;
    }
    if (prev) out += ']';
    return out || '(trống)';
  });
}
```
:::

## Đi qua code

**Mô hình.** `Block` là mảng `Char`, mỗi `Char` có chữ và một `Set` kiểu. `Selection` đã sắp thứ tự (đầu trước, cuối sau); offset tính theo ký tự trong mảng, không phải UTF-16. `EditorState` gồm block, vùng chọn, kiểu chờ và loại thay đổi cuối.

**`styleAtCaret`, `styleAtRangeStart`, `styleBeforeBlock`** là ba hàm của Draft.js, viết bằng vòng lặp thay cho chuỗi `reverse().skipUntil().skip(1).skipUntil().first()` của Immutable.js.

**`currentStyle`** trả kiểu chờ nếu có, không thì chọn một trong hai hàm theo vùng chọn rỗng hay không.

**`toggleInlineStyle`**: con trỏ thì chỉ đổi `override`; vùng chọn thì `setRangeStyle` thêm hoặc bỏ kiểu cho mọi ký tự trong vùng, rồi `push` với loại 'change-inline-style' (nên kiểu chờ, nếu có, bị xoá).

**`push`** giữ kiểu chờ cho ba loại trong `KEEPS_OVERRIDE`, xoá cho các loại khác. `select` đổi vùng chọn và luôn xoá kiểu chờ.

**`insertText`** chèn chữ tại con trỏ với `currentStyle(state)`, rồi `push` 'insert-characters'. **`splitBlock`** tách block tại con trỏ, `push` 'split-block'.

**Phần thêm.** `rangeState` đếm số ký tự trong vùng có kiểu đó: tất cả, một phần, hoặc không có. `toggleByMajority` thêm kiểu cho cả vùng trừ khi cả vùng đã có, khi đó mới bỏ.

## Tại sao không làm cách khác?

**Xét cả vùng như Google Docs, Word.** Theo tôi biết, các trình soạn thảo văn bản lớn hiện nút ở trạng thái tắt hoặc lẫn lộn khi vùng chọn không đồng nhất, và bấm vào thì áp kiểu cho cả vùng. Cách đó cần đi qua mọi ký tự trong vùng mỗi lần vùng chọn đổi, tức mỗi lần di chuyển chuột khi đang kéo chọn. Draft.js nhắm tới ô bình luận và ô đăng bài, vùng chọn ngắn, nên chi phí không lớn; tôi đoán việc chỉ nhìn ký tự đầu là để đơn giản và nhất quán với cách tính khi con trỏ, hơn là vì hiệu năng.

**Không có kiểu chờ, bấm B là tô từ con trỏ tới cuối từ.** Một số trình soạn thảo làm vậy khi con trỏ đứng giữa một từ. Draft.js không làm; bấm B ở giữa từ chỉ ảnh hưởng chữ gõ tiếp.

**Giữ kiểu chờ qua mọi thay đổi.** Thì gõ một chữ rồi chữ sau vẫn dùng kiểu chờ cũ, dù có thể con trỏ đã nằm cạnh chữ có kiểu khác. Sau khi chữ đầu tiên được chèn với kiểu chờ, kiểu "hiện tại" tự nhiên đã là kiểu đó (ký tự đứng trước), nên xoá kiểu chờ không làm mất gì.

**Kiểu chờ sống qua cả việc đổi vùng chọn.** Bấm B ở dòng một, click xuống dòng ba, gõ: chữ đậm ở chỗ không ai yêu cầu. Xoá khi đổi vùng chọn là đúng.

## Edge case và cạm bẫy

- **Nhiều kiểu cùng lúc.** Kiểu là một tập; bấm B khi đang nghiêng giữ nghiêng và thêm đậm. `rangeState` xét từng kiểu riêng.
- **Vùng chọn bắt đầu ở cuối block.** Kéo chọn từ cuối dòng một xuống giữa dòng hai thì ký tự đầu "trong vùng" không có trên dòng một; Draft.js lấy ký tự trước đó, tức ký tự cuối dòng một, dù nó không nằm trong vùng.
- **Dán chữ.** Chữ dán vào giữ kiểu của nguồn hoặc không, tuỳ phần xử lý dán; kiểu chờ không áp cho chữ dán trong Draft.js (bài [#228](/blogs/facebook-draft-paste-decision) đọc đường đi của một lần dán).
- **IME.** Gõ tiếng Việt bằng bộ gõ, chữ đi qua quá trình composition; kiểu chờ phải còn khi composition kết thúc, nên đừng xoá nó trong các sự kiện trung gian.
- **Thứ tự hiển thị nút.** Nút đọc `currentStyle` sau mỗi lần đổi vùng chọn; nếu thanh công cụ là thành phần riêng, nó phải lắng nghe cả thay đổi vùng chọn chứ không chỉ thay đổi nội dung.

## Dùng trong dự án

```ts
import { currentStyle, rangeState, select, toggleByMajority, type EditorState } from './lib/currentInlineStyle';

let state: EditorState = loadDocument();

function onSelectionChange(sel: EditorState['selection']) {
  state = select(state, sel);
  renderToolbar();
}

function renderToolbar() {
  const s = rangeState(state, 'BOLD');
  boldButton.setAttribute('aria-pressed', s === 'all' ? 'true' : s === 'some' ? 'mixed' : 'false');
  italicButton.setAttribute('aria-pressed', String(currentStyle(state).has('ITALIC')));
}

boldButton.onclick = () => {
  state = toggleByMajority(state, 'BOLD');
  renderToolbar();
};
```

`loadDocument`, `boldButton` và `italicButton` là của dự án. `aria-pressed="mixed"` là giá trị hợp lệ cho nút bật tắt có trạng thái lẫn lộn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { caret, createState, currentStyle, fromText, insertText, rangeState, select, splitBlock, toggleByMajority, toggleInlineStyle } from './currentInlineStyle';

const doc = () =>
  createState(
    fromText([
      [
        ['Giá ', []],
        ['giảm', ['BOLD']],
        [' nay', []],
      ],
      [],
    ]),
    caret(0, 8),
  );

describe('currentInlineStyle', () => {
  it('con trỏ lấy ký tự đứng trước, đầu dòng lấy ký tự đầu, dòng trống đi ngược lên', () => {
    let s = doc();
    expect(currentStyle(s).has('BOLD')).toBe(true);
    s = select(s, caret(0, 0));
    expect(currentStyle(s).has('BOLD')).toBe(false);
    s = select(s, caret(1, 0));
    expect([...currentStyle(s)]).toEqual([]);
  });

  it('vùng chọn chỉ nhìn ký tự đầu', () => {
    const s = select(doc(), { startBlock: 0, startOffset: 4, endBlock: 0, endOffset: 12 });
    expect(currentStyle(s).has('BOLD')).toBe(true);
    expect(rangeState(s, 'BOLD')).toBe('some');
    const off = toggleInlineStyle(s, 'BOLD');
    expect(rangeState(off, 'BOLD')).toBe('none');
    const on = toggleByMajority(s, 'BOLD');
    expect(rangeState(on, 'BOLD')).toBe('all');
  });

  it('kiểu chờ sống qua Enter, áp cho chữ gõ, rồi mất', () => {
    let s = select(doc(), caret(1, 0));
    s = toggleInlineStyle(s, 'ITALIC');
    s = splitBlock(s);
    expect(s.override?.has('ITALIC')).toBe(true);
    s = insertText(s, 'hi');
    expect(s.override).toBeNull();
    expect(s.blocks[2].chars.every((c) => c.styles.has('ITALIC'))).toBe(true);
    expect(currentStyle(s).has('ITALIC')).toBe(true);
  });

  it('đổi vùng chọn xoá kiểu chờ', () => {
    let s = toggleInlineStyle(doc(), 'BOLD');
    expect(s.override?.has('BOLD')).toBe(false);
    s = select(s, caret(0, 2));
    expect(s.override).toBeNull();
  });

  it('bấm B lúc con trỏ không đổi nội dung', () => {
    const s = doc();
    const t = toggleInlineStyle(s, 'BOLD');
    expect(t.blocks).toBe(s.blocks);
  });
});
```
:::

## So với thư viện và chuẩn web

- **`document.queryCommandState('bold')`** của `contenteditable` trả trạng thái đậm tại vùng chọn; API này bị đánh dấu lỗi thời và mỗi trình duyệt tính hơi khác.
- **Lexical** (trình soạn thảo mới hơn của Meta) giữ kiểu chờ trong thuộc tính `format` của vùng chọn; theo tôi biết `RangeSelection.hasFormat` dùng định dạng của vùng chọn, được tính từ các nút văn bản trong vùng.
- **ProseMirror** có `storedMarks`: dấu định dạng chờ cho chữ gõ tiếp, bị xoá khi vùng chọn đổi, cùng ý tưởng với kiểu chờ của Draft.js.
- **Slate** có `Editor.marks(editor)` trả dấu tại vùng chọn và `editor.marks` cho dấu chờ.
- Trong series: [Cây lá của khối chữ trong Draft.js](/blogs/facebook-draft-block-tree-leaves), [Lấy khung vùng chọn để đặt thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar), [Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities).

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
- **#325 Nút B sáng hay tắt và kiểu chờ** (bài này)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




