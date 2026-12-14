---
title: 'Học từ Facebook #196: Đặt lại vùng chọn có hướng qua nhiều lá chữ, collapse rồi extend, và ẩn danh DOM khi lỗi'
description: 'Sau mỗi lần gõ, trình soạn thảo Draft.js vẽ lại các span rồi phải đặt lại vùng chọn của trình duyệt cho khớp mô hình. Range không có hướng, nên vùng chọn ngược (kéo từ phải sang trái) chỉ dựng được bằng addRange thu gọn rồi Selection.extend. Mỗi lá chữ chỉ thấy phần của mình, nên lá chứa focus đặt một điểm tạm và lá chứa anchor quay lại extend về điểm đó. Khi offset sai, Draft ghi log kèm DOM đã xoá chữ. Bài này đọc setDraftEditorSelection và viết lại.'
date: '2026-12-14T09:20'
series: facebook
seriesOrder: 196
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-directional-selection.png
tags: ['facebook', 'draft-js', 'selection', 'contenteditable', 'javascript']
---

Kéo chuột chọn chữ từ phải sang trái rồi bấm Shift+← . Vùng chọn mở rộng thêm về bên trái, vì điểm bạn đang "cầm" (focus) nằm bên trái. Kéo từ trái sang phải rồi bấm Shift+← thì vùng chọn co lại. Trình duyệt nhớ **hướng** của vùng chọn.

Một trình soạn thảo có mô hình riêng như Draft.js vẽ lại DOM sau mỗi lần thay đổi. Vẽ xong, nó phải đặt lại vùng chọn của trình duyệt cho khớp với `SelectionState` trong mô hình, kể cả hướng. Nếu đặt sai hướng, Shift+mũi tên chạy ngược ý người dùng. `setDraftEditorSelection` (Draft.js, MIT, trong `all.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) làm việc đó, và phải làm trong điều kiện khó: mỗi lá chữ tự đặt phần của mình, không ai nhìn thấy toàn cục.

> [!TIP]
> **Tóm tắt**
> - Một `Range` không có hướng. Muốn vùng chọn ngược thì đặt một range **thu gọn** tại anchor bằng `addRange`, rồi `selection.extend(focusNode, focusOffset)`.
> - Mỗi `DraftEditorLeaf` (một span, một nút văn bản) gọi `setDraftEditorSelection` sau khi mount hoặc update, nếu vùng chọn có một đầu nằm trong nó. Lá kiểm tra anchor và focus có nằm trong `[start, end]` của mình không (tính cả hai biên).
> - Chọn xuôi: lá chứa anchor đặt điểm, lá chứa focus extend tới. Chọn ngược: lá chứa focus (đến trước trong tài liệu) đặt điểm tạm; lá chứa anchor nhớ `focusNode/focusOffset` hiện tại, đặt lại tại anchor rồi extend về điểm đã nhớ.
> - Trình duyệt không có `extend` (IE) thì đổi anchor và focus để vùng chọn thành xuôi, và mở rộng bằng `range.setEnd`.
> - Offset lớn hơn độ dài nút hoặc `extend` ném lỗi thì ghi log kèm **bản DOM đã xoá chữ**: mỗi nút văn bản thành `[text N]`, có nhãn "active element", "selection anchor node", "selection focus node".

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/directional-selection" title="Demo directional-selection" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/directional-selection" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/directionalSelection.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/directionalSelection.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Đoạn chữ có ba lá, gạch chân ba màu. Để anchor 14 và focus 3 (chọn ngược, từ giữa chữ "Facebook" về chữ "chào"), bấm "Áp vùng chọn": danh sách bên dưới cho thấy lá 1 thu gọn tại focus, lá 2 nhớ điểm đó rồi đặt lại tại anchor và extend về. Ô "Trình duyệt thấy" báo `backward`. Gõ Shift+← để thấy vùng chọn mở rộng về bên trái. Bật "Giả trình duyệt không có extend" rồi áp lại: vùng chọn thành xuôi. "Thử offset quá dài" làm một lá nhận offset vượt độ dài nút, và demo hiện bản DOM ẩn danh sẽ được gửi đi.

## Facebook làm thế nào?

### Ai gọi, khi nào

```js
// DraftEditorLeaf.react (rút gọn)
_setSelection() {
  var selection = this.props.selection;
  if (selection == null || !selection.getHasFocus()) return;
  var blockKey = this.props.block.getKey(),
      start = this.props.start,
      end = start + this.props.text.length;
  if (!selection.hasEdgeWithin(blockKey, start, end)) return;
  var child = this.leaf.firstChild, node;
  if (child.nodeType === Node.TEXT_NODE) node = child;
  else if (isHTMLBRElement(child)) node = this.leaf;
  else node = child.firstChild;
  setDraftEditorSelection(selection, node, blockKey, start, end);
}
componentDidMount() { this._setSelection(); }
componentDidUpdate() { this._setSelection(); }
```

Lá chỉ re-render khi `textContent` khác chữ mới, `styleSet` khác (so bằng `!==`) hoặc `forceSelection`. Khi render, React gọi `componentDidMount`/`componentDidUpdate` của các con trước cha, và các anh em theo thứ tự. Tôi suy ra từ đó rằng các lá được xử lý theo thứ tự trong tài liệu, và thuật toán dưới đây dựa vào điều này.

### Đặt vùng chọn cho một lá

```js
// setDraftEditorSelection (rút gọn, đổi tên biến)
function setDraftEditorSelection(sel, node, blockKey, start, end) {
  var doc = getCorrectDocumentFromNode(node);
  if (!containsNode(doc.documentElement, node)) return;
  var s = doc.defaultView.getSelection();
  var aKey = sel.getAnchorKey(), aOff = sel.getAnchorOffset(),
      fKey = sel.getFocusKey(),  fOff = sel.getFocusOffset(),
      backward = sel.getIsBackward();
  if (!s.extend && backward) { /* đổi anchor <-> focus */ backward = false; }

  var hasAnchor = aKey === blockKey && start <= aOff && end >= aOff;
  var hasFocus  = fKey === blockKey && start <= fOff && end >= fOff;
  if (hasAnchor && hasFocus) {
    s.removeAllRanges();
    addPointToSelection(s, node, aOff - start, sel);
    addFocusToSelection(s, node, fOff - start, sel);
    return;
  }
  if (!backward) {
    if (hasAnchor) { s.removeAllRanges(); addPointToSelection(s, node, aOff - start, sel); }
    if (hasFocus) addFocusToSelection(s, node, fOff - start, sel);
  } else {
    if (hasFocus) { s.removeAllRanges(); addPointToSelection(s, node, fOff - start, sel); }
    if (hasAnchor) {
      var savedNode = s.focusNode, savedOffset = s.focusOffset;
      s.removeAllRanges();
      addPointToSelection(s, node, aOff - start, sel);
      addFocusToSelection(s, savedNode, savedOffset, sel);
    }
  }
}
```

### Hai thao tác cơ bản

```js
// addPointToSelection (rút gọn)
var range = doc.createRange();
if (offset > nodeLength(node)) {
  DraftJsDebugLogging.logSelectionStateFailure({ anonymizedDom: getAnonymizedEditorDOM(node), ... });
  DraftEffects.handleExtensionCausedError();
}
range.setStart(node, offset);
if (isIE) { try { s.addRange(range); } catch (e) {} } else s.addRange(range);

// addFocusToSelection (rút gọn)
var active = getActiveElement();
if (s.extend && node != null && containsNode(active, node)) {
  if (offset > nodeLength(node)) logSelectionStateFailure({ ... });
  try { s.rangeCount > 0 && s.extend(node, offset); }
  catch (e) { logSelectionStateFailure({ anonymizedDom: ...có nhãn..., extraParams: {...} }); throw e; }
} else if (node && s.rangeCount > 0) {
  var r = s.getRangeAt(0);
  r.setEnd(node, offset);
  s.addRange(r.cloneRange());
}
```

`extend` chỉ được gọi khi nút nằm trong phần tử đang focus. Ngược lại (hoặc trình duyệt không có `extend`), Draft dời điểm cuối của range đầu tiên. Tên `handleExtensionCausedError` cho thấy đội Draft tin rằng offset sai thường do extension trình duyệt sửa DOM sau lưng React (ví dụ extension dịch trang hay sửa chính tả).

### DOM ẩn danh

```js
// getAnonymizedDOM (rút gọn)
function anonymize(node, getLabels) {
  var labels = getLabels ? getLabels(node) : [];
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode("[text " + node.textContent.length + (labels.length ? " | " + labels.join(", ") : "") + "]");
  }
  var copy = node.cloneNode();
  if (copy.nodeType === 1 && labels.length) copy.setAttribute("data-labels", labels.join(", "));
  node.childNodes.forEach(c => copy.appendChild(anonymize(c, getLabels)));
  return copy;
}
// tìm tổ tiên có contenteditable rồi lấy outerHTML của bản sao
```

Log có cấu trúc thẻ, thuộc tính, độ dài từng nút văn bản và vị trí của anchor, focus, phần tử active, nhưng không có chữ người dùng gõ.

## Bên trong: vì sao chọn ngược phải đi hai bước

Với chọn xuôi, mọi thứ đơn giản: lá chứa anchor đến trước, đặt điểm; lá chứa focus đến sau, extend tới. Với chọn ngược, focus nằm **trước** anchor trong tài liệu, nên lá chứa focus được xử lý trước. Lúc đó chưa biết anchor ở đâu, mà `extend` cần một điểm bắt đầu đã có sẵn. Draft giải bằng cách dùng chính vùng chọn của trình duyệt làm chỗ nhớ tạm:

1. Lá chứa focus: `removeAllRanges`, đặt range thu gọn tại focus. Lúc này `s.focusNode/focusOffset` chính là điểm focus.
2. Lá chứa anchor: đọc lại `s.focusNode/focusOffset` (điểm lá trước để lại), xoá, đặt range thu gọn tại anchor, rồi `extend` về điểm đã đọc.

Không lá nào cần biết lá kia. Cái giá là phụ thuộc vào thứ tự gọi: nếu lá chứa anchor cập nhật mà lá chứa focus không (vì `shouldComponentUpdate` trả false), bước 2 extend về một điểm cũ nào đó còn trong vùng chọn. Draft có `forceSelection` để buộc lá vẽ lại khi cần.

Biên được tính cả hai đầu (`start <= offset <= end`). Offset 9 ở ranh giới hai lá thuộc cả lá 1 (cuối) và lá 2 (đầu); lá xử lý sau thắng. Điều đó hợp lý vì kết quả cuối vẫn là cùng một vị trí trong chữ.

## Viết lại

::: spoiler `src/lib/directionalSelection.ts`: lập kế hoạch cho từng lá, áp lên Selection thật, ẩn danh DOM

```ts /**
 * Viết lại ý tưởng của `setDraftEditorSelection` (Draft.js, MIT): đặt vùng chọn của trình duyệt theo
 * vùng chọn trong mô hình, giữ đúng HƯỚNG (kéo chuột từ phải sang trái thì con trỏ nằm ở đầu trái).
 * - Mỗi "lá" (một đoạn chữ cùng định dạng, một nút văn bản) tự đặt phần vùng chọn của mình; các lá được
 *   xử lý theo thứ tự trong tài liệu;
 * - một Range không có hướng, nên cách giữ hướng là: đặt một Range thu gọn tại anchor, rồi `extend`
 *   tới focus. Chọn ngược thì lá chứa focus đến trước: lá đó đặt điểm tạm, lá chứa anchor đến sau
 *   thì đặt lại tại anchor và extend về điểm tạm;
 * - trình duyệt không có `extend` (IE cũ) thì đổi vùng chọn ngược thành xuôi;
 * - offset vượt quá độ dài nút thì ghi log kèm một bản DOM đã xoá chữ (chỉ còn độ dài), để gỡ lỗi
 *   mà không gửi nội dung người dùng gõ.
 */

export interface ModelSelection {
  anchorKey: string;
  anchorOffset: number;
  focusKey: string;
  focusOffset: number;
  isBackward: boolean;
}

export interface Leaf {
  blockKey: string;
  /** Offset của lá trong khối, nửa mở [start, end] theo kiểu bản gốc: start <= offset <= end */
  start: number;
  end: number;
}

export type Op =
  | { op: 'removeAll' }
  | { op: 'collapse'; at: 'anchor' | 'focus'; offset: number }
  | { op: 'extend'; at: 'anchor' | 'focus'; offset: number }
  | { op: 'extendToSaved'; offset: number };

/** Bỏ hướng khi không có `extend`: đổi chỗ anchor và focus để vùng chọn thành xuôi. */
export function normalizeForBrowser(sel: ModelSelection, supportsExtend: boolean): ModelSelection {
  if (supportsExtend || !sel.isBackward) return sel;
  return {
    anchorKey: sel.focusKey,
    anchorOffset: sel.focusOffset,
    focusKey: sel.anchorKey,
    focusOffset: sel.anchorOffset,
    isBackward: false,
  };
}

/**
 * Các bước một lá cần làm. `extendToSaved` nghĩa là: nhớ focus hiện tại của trình duyệt (do lá trước
 * đặt), đặt lại tại anchor, rồi extend về điểm đã nhớ.
 */
export function planLeaf(selIn: ModelSelection, leaf: Leaf, supportsExtend: boolean): Op[] {
  const sel = normalizeForBrowser(selIn, supportsExtend);
  const hasAnchor = sel.anchorKey === leaf.blockKey && leaf.start <= sel.anchorOffset && leaf.end >= sel.anchorOffset;
  const hasFocus = sel.focusKey === leaf.blockKey && leaf.start <= sel.focusOffset && leaf.end >= sel.focusOffset;
  const a = sel.anchorOffset - leaf.start;
  const f = sel.focusOffset - leaf.start;
  const ops: Op[] = [];
  if (hasAnchor && hasFocus) {
    ops.push({ op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: a }, { op: 'extend', at: 'focus', offset: f });
    return ops;
  }
  if (!sel.isBackward) {
    if (hasAnchor) ops.push({ op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: a });
    if (hasFocus) ops.push({ op: 'extend', at: 'focus', offset: f });
  } else {
    if (hasFocus) ops.push({ op: 'removeAll' }, { op: 'collapse', at: 'focus', offset: f });
    if (hasAnchor) ops.push({ op: 'extendToSaved', offset: a });
  }
  return ops;
}

/** Phần của Selection mà thuật toán dùng; cho phép thay bằng bản giả khi test. */
export interface SelectionLike {
  readonly rangeCount: number;
  readonly focusNode: Node | null;
  readonly focusOffset: number;
  removeAllRanges(): void;
  addRange(range: Range): void;
  getRangeAt(i: number): Range;
  extend?: (node: Node, offset: number) => void;
}

export interface Problem {
  kind: 'offset-out-of-range' | 'extend-threw';
  offset: number;
  length: number;
  anonymizedDom: string;
}

export function nodeLength(node: Node): number {
  return node.nodeValue === null ? node.childNodes.length : node.nodeValue.length;
}

/**
 * Bản sao cấu trúc DOM đã xoá chữ: mỗi nút văn bản thành "[text N]", có thể kèm nhãn
 * (ví dụ "selection focus node"). Thẻ và thuộc tính giữ nguyên để nhìn ra cấu trúc.
 */
export function anonymizeDom(node: Node, label?: (n: Node) => string[]): string {
  const walk = (n: Node): string => {
    const labels = label ? label(n) : [];
    if (n.nodeType === 3) return `[text ${(n.nodeValue ?? '').length}${labels.length ? ' | ' + labels.join(', ') : ''}]`;
    if (n.nodeType !== 1) return '';
    const el = n as Element;
    const attrs = Array.from(el.attributes)
      .map((x) => ` ${x.name}="${x.value}"`)
      .join('');
    const extra = labels.length ? ` data-labels="${labels.join(', ')}"` : '';
    const tag = el.tagName.toLowerCase();
    return `<${tag}${attrs}${extra}>${Array.from(el.childNodes).map(walk).join('')}</${tag}>`;
  };
  return walk(node);
}

/** Đi lên tới phần tử contenteditable gần nhất rồi ẩn danh cả khối đó. */
export function anonymizeEditorAround(node: Node, label?: (n: Node) => string[]): string {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === 1 && (cur as Element).hasAttribute('contenteditable')) return anonymizeDom(cur, label);
    cur = cur.parentNode;
  }
  return 'Không tìm thấy phần tử contenteditable bao quanh';
}

/** Áp các bước của một lá lên vùng chọn thật. `node` là nút văn bản của lá. */
export function applyLeaf(
  selection: SelectionLike,
  node: Node,
  ops: Op[],
  doc: Document,
  report: (p: Problem) => void = () => {},
): void {
  const check = (offset: number) => {
    const len = nodeLength(node);
    if (offset > len) report({ kind: 'offset-out-of-range', offset, length: len, anonymizedDom: anonymizeEditorAround(node) });
  };
  const collapse = (offset: number) => {
    check(offset);
    const r = doc.createRange();
    r.setStart(node, Math.min(offset, nodeLength(node)));
    selection.addRange(r);
  };
  const extendTo = (target: Node, offset: number) => {
    if (selection.extend) {
      if (selection.rangeCount === 0) return;
      try {
        selection.extend(target, offset);
      } catch {
        report({ kind: 'extend-threw', offset, length: nodeLength(target), anonymizedDom: anonymizeEditorAround(target) });
      }
    } else if (selection.rangeCount > 0) {
      // không có extend: chỉ dời điểm cuối, vùng chọn luôn xuôi
      const r = selection.getRangeAt(0);
      r.setEnd(target, offset);
      selection.addRange(r.cloneRange());
    }
  };
  for (const op of ops) {
    if (op.op === 'removeAll') selection.removeAllRanges();
    else if (op.op === 'collapse') collapse(op.offset);
    else if (op.op === 'extend') {
      check(op.offset);
      extendTo(node, Math.min(op.offset, nodeLength(node)));
    } else {
      const savedNode = selection.focusNode;
      const savedOffset = selection.focusOffset;
      selection.removeAllRanges();
      collapse(op.offset);
      if (savedNode) extendTo(savedNode, savedOffset);
    }
  }
}

/** Gói tiện: áp vùng chọn cho cả danh sách lá (theo thứ tự tài liệu). */
export function applySelection(
  selection: SelectionLike,
  sel: ModelSelection,
  leaves: { leaf: Leaf; node: Node }[],
  doc: Document,
  options: { supportsExtend?: boolean; report?: (p: Problem) => void } = {},
): void {
  const supportsExtend = options.supportsExtend ?? typeof selection.extend === 'function';
  const target: SelectionLike = supportsExtend ? selection : { ...bindSelection(selection), extend: undefined };
  for (const { leaf, node } of leaves) applyLeaf(target, node, planLeaf(sel, leaf, supportsExtend), doc, options.report);
}

function bindSelection(s: SelectionLike): SelectionLike {
  return {
    get rangeCount() {
      return s.rangeCount;
    },
    get focusNode() {
      return s.focusNode;
    },
    get focusOffset() {
      return s.focusOffset;
    },
    removeAllRanges: () => s.removeAllRanges(),
    addRange: (r) => s.addRange(r),
    getRangeAt: (i) => s.getRangeAt(i),
  };
}

/** Hướng hiện tại của vùng chọn thật: so vị trí anchor với focus. */
export function selectionDirection(s: Selection): 'forward' | 'backward' | 'none' {
  if (!s.anchorNode || !s.focusNode || s.isCollapsed) return 'none';
  if (s.anchorNode === s.focusNode) return s.anchorOffset <= s.focusOffset ? 'forward' : 'backward';
  const pos = s.anchorNode.compareDocumentPosition(s.focusNode);
  return pos & Node.DOCUMENT_POSITION_FOLLOWING ? 'forward' : 'backward';
}
```

:::

## Đi qua code

- **`planLeaf(sel, leaf, supportsExtend)`** là phần quyết định, tách khỏi DOM. Nó trả danh sách bước: `removeAll`, `collapse`, `extend`, `extendToSaved`. Test được bằng mảng, không cần trình duyệt. Thuật toán giữ đúng nhánh của bản gốc.
- **`normalizeForBrowser`** đổi anchor và focus khi không có `extend`, như bản gốc.
- **`applyLeaf`** thực thi các bước trên một `SelectionLike`. Offset vượt độ dài thì gọi `report` với DOM ẩn danh rồi **kẹp** offset lại, thay vì để `setStart` ném `IndexSizeError`. `extend` ném lỗi thì báo rồi nuốt, không ném lại. Đây là chọn lựa khác bản gốc: tôi muốn vùng chọn sai còn hơn trang đứng.
- **Không kiểm tra phần tử active.** Bản gốc chỉ `extend` khi nút nằm trong `document.activeElement`. Bản viết lại để nơi gọi quyết định (`supportsExtend`); demo focus ô soạn thảo trước khi áp.
- **Không `addRange` khi đã có range.** Nhánh không có `extend` dời `setEnd` trên range đầu tiên rồi `addRange(clone)` như bản gốc. Theo đặc tả Selection API hiện nay, `addRange` không làm gì khi đã có một range, và range từ `getRangeAt(0)` gắn trực tiếp với vùng chọn, nên `setEnd` đã đủ; lệnh `addRange` còn lại để không đổi hành vi ở trình duyệt cũ.
- **`anonymizeDom`** trả chuỗi thay cho một cây DOM sao chép, tham số `label` cho phép gắn nhãn tuỳ ý.
- **`selectionDirection`** đọc hướng của `Selection` thật bằng `compareDocumentPosition`, để demo và test kiểm tra kết quả.

## Tại sao không làm cách khác?

**`setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)`.** Một lệnh, có hướng, có ở mọi trình duyệt hiện đại. Đây là lựa chọn tốt nhất khi một chỗ biết cả hai đầu. Draft đặt vùng chọn từ bên trong từng lá, và hồi đó còn phải hỗ trợ IE, nên không dùng được. Nếu bạn viết trình soạn thảo mới, gom vùng chọn ở một chỗ (component gốc) và gọi `setBaseAndExtent`.

**Một component cha đặt vùng chọn sau khi mọi lá đã vẽ.** Tránh được phụ thuộc thứ tự. Cái giá là cha phải tìm nút DOM của lá theo `offsetKey`, tức là thêm một bước tra cứu mỗi lần gõ. Draft chọn để lá tự làm vì lá đã có sẵn nút.

**Bỏ hướng, luôn đặt xuôi.** Đơn giản, và là đúng điều Draft làm trên IE. Người dùng sẽ thấy Shift+mũi tên chạy ngược sau mỗi lần trình soạn thảo vẽ lại.

**Ghi log cả chữ để dễ gỡ lỗi.** Nhanh hơn cho kỹ sư, nhưng gửi nội dung người dùng gõ (tin nhắn, mật khẩu dán nhầm) lên máy chủ log. Độ dài và cấu trúc thường đủ để thấy extension chèn thêm nút.

## Edge case và cạm bẫy

- **Lá không vẽ lại.** Như trên: lá chứa focus không cập nhật thì lá chứa anchor extend về điểm sai. Khi bạn đổi vùng chọn mà không đổi chữ, buộc các lá liên quan vẽ lại.
- **Nút `<br>`.** Dòng trống trong Draft là một `<br>`; Draft dùng chính span làm nút và offset tính theo số con. `nodeLength` trả `childNodes.length` khi `nodeValue` là `null`.
- **Extension sửa DOM.** Extension kiểm tra chính tả hay dịch trang có thể chèn hoặc tách nút văn bản. Offset của mô hình không còn khớp. Kẹp offset và báo lỗi tốt hơn ném lỗi giữa lúc gõ.
- **Iframe và Shadow DOM.** Bản gốc lấy `document` từ chính nút (`getCorrectDocumentFromNode`) chứ không dùng `window.document` toàn cục, để trình soạn thảo trong iframe vẫn chạy. Trong Shadow DOM, `getSelection()` có hành vi khác nhau giữa các trình duyệt.
- **Nút không còn trong tài liệu.** Bản gốc thoát sớm nếu nút đã bị gỡ khỏi DOM. Bản viết lại để nơi gọi đảm bảo.
- **Log có thể quá nhiều.** Mỗi lần gõ có thể gọi nhiều lá. Giới hạn log (xem bài #125) nếu offset sai lặp lại.

## Dùng trong dự án

Nếu một chỗ biết cả hai đầu, dùng `setBaseAndExtent`. Nếu vùng chọn phải đặt từ nhiều mảnh độc lập (ví dụ mỗi dòng của một trình soạn thảo code là một component), thuật toán của Draft vẫn dùng được:

```ts
import { applyLeaf, planLeaf, type ModelSelection } from './directionalSelection';

// Mỗi dòng gọi sau khi vẽ, theo thứ tự từ trên xuống
function syncLine(model: ModelSelection, line: { key: string; start: number; end: number; text: Text }) {
  const ops = planLeaf(model, { blockKey: line.key, start: line.start, end: line.end }, true);
  if (ops.length === 0) return;
  applyLeaf(window.getSelection()!, line.text, ops, document, (p) => reportOnce('selection', p));
}
```

Phần ẩn danh DOM dùng riêng cũng tốt: gắn `anonymizeDom(editorRoot, labelFn)` vào mọi báo lỗi liên quan tới `contenteditable`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { normalizeForBrowser, planLeaf, type ModelSelection } from './directionalSelection';

const leaf = (start: number, end: number) => ({ blockKey: 'b', start, end });
const sel = (anchorOffset: number, focusOffset: number): ModelSelection => ({
  anchorKey: 'b', anchorOffset, focusKey: 'b', focusOffset, isBackward: anchorOffset > focusOffset,
});

describe('planLeaf', () => {
  it('cả hai đầu trong một lá: đặt anchor rồi extend tới focus', () => {
    expect(planLeaf(sel(4, 1), leaf(0, 9), true)).toEqual([
      { op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: 4 }, { op: 'extend', at: 'focus', offset: 1 },
    ]);
  });

  it('chọn xuôi qua hai lá', () => {
    expect(planLeaf(sel(3, 14), leaf(0, 9), true)).toEqual([{ op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: 3 }]);
    expect(planLeaf(sel(3, 14), leaf(9, 17), true)).toEqual([{ op: 'extend', at: 'focus', offset: 5 }]);
  });

  it('chọn ngược qua hai lá: lá focus đặt điểm tạm, lá anchor extend về', () => {
    expect(planLeaf(sel(14, 3), leaf(0, 9), true)).toEqual([{ op: 'removeAll' }, { op: 'collapse', at: 'focus', offset: 3 }]);
    expect(planLeaf(sel(14, 3), leaf(9, 17), true)).toEqual([{ op: 'extendToSaved', offset: 5 }]);
  });

  it('không có extend: đổi thành xuôi', () => {
    expect(normalizeForBrowser(sel(14, 3), false)).toMatchObject({ anchorOffset: 3, focusOffset: 14, isBackward: false });
    expect(planLeaf(sel(14, 3), leaf(0, 9), false)).toEqual([{ op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: 3 }]);
  });

  it('biên tính cả hai đầu, lá ngoài vùng thì không làm gì', () => {
    expect(planLeaf(sel(9, 12), leaf(0, 9), true)).toEqual([{ op: 'removeAll' }, { op: 'collapse', at: 'anchor', offset: 9 }]);
    expect(planLeaf(sel(3, 5), leaf(9, 17), true)).toEqual([]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Selection.setBaseAndExtent`, `Selection.extend`, `Selection.direction`.** `setBaseAndExtent` đặt cả hai đầu có hướng trong một lệnh. `direction` (mới hơn) trả `"forward"`, `"backward"` hoặc `"none"`, thay cho phép so `compareDocumentPosition` trong `selectionDirection`.
- **ProseMirror, Lexical, Slate.** Cả ba gom việc đồng bộ vùng chọn vào một chỗ sau khi vẽ (`selectionToDOM` của ProseMirror, `updateDOMSelection` của Lexical) và dùng `setBaseAndExtent` khi có.
- **EditContext API.** Đề xuất mới để trình soạn thảo tự quản lý vùng chọn và nhập liệu mà không dựa vào `contenteditable`.
- Trong series: [#143 khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar), [#156 xoá chữ quanh thực thể trong Draft.js](/blogs/facebook-draft-entity-mutability), [#149 dán HTML vào trình soạn thảo](/blogs/facebook-draft-paste-html), [#125 chặn bão log](/blogs/facebook-log-suppressor).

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
- **#196 Vùng chọn ngược trong Draft.js** (bài này)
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




