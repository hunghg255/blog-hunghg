---
title: 'Học từ Facebook #225: Xoá một vùng chọn trong cây khối của Draft.js, và ba chỗ con trỏ anh em bị lệch khi Backspace qua khối cha'
description: 'Ở chế độ cây của Draft.js, mỗi khối nhớ cha, danh sách con, anh trước và em sau. removeRangeFromContentState xoá các khối nằm trong vùng chọn, giữ lại tổ tiên còn con cháu bên ngoài, rồi nối lại vài con trỏ quanh chỗ cắt. Bài này đọc từng bước, chạy thử trường hợp Backspace ở đầu con đầu tiên và thấy liên kết anh em không còn đối xứng, con bị đưa lên gốc dù cha nằm trong một khối khác, rồi viết lại bản dựng lại liên kết từ danh sách con.'
date: '2026-12-15T13:10'
series: facebook
seriesOrder: 225
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-tree-remove-range.png
tags: ['facebook', 'draft-js', 'editor', 'tree', 'javascript']
---

Một trình soạn thảo có danh sách lồng nhau hay khối trích dẫn chứa đoạn văn cần biểu diễn tài liệu dạng cây. Draft.js có chế độ thử nghiệm làm việc đó: `ContentBlockNode` thay cho `ContentBlock`, mỗi khối giữ bốn con trỏ `parent`, `children`, `prevSibling`, `nextSibling`, còn thứ tự trong `blockMap` vẫn là thứ tự đọc từ trên xuống. Thao tác khó nhất trên cấu trúc này là xoá: bôi đen từ giữa khối này tới giữa khối kia, có khi cắt ngang hai tầng, rồi bấm Delete.

Bản Draft.js trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) có `removeRangeFromContentState` với đủ nhánh cho khối cây; `DraftModifier` gọi tới nó. Draft.js là mã nguồn mở theo giấy phép MIT, nên bài này trích và chuyển khá sát từ bản trên GitHub. Bài [#207](/blogs/facebook-draft-rekey-block-tree) đã đọc chiều ngược lại: dán một đoạn cây vào và đổi khoá mà không đứt liên kết.

> [!TIP]
> **Tóm tắt**
> - Chữ: khối đầu giữ phần trước điểm đầu và nối với phần sau điểm cuối của khối cuối. Khối: mọi khối từ khối đầu (không tính) tới khối cuối (tính) bị xoá theo thứ tự đọc.
> - Ngoại lệ để không bỏ rơi con cháu: giữ tổ tiên của khối cuối nếu khối cuối còn em, giữ cả khối cuối và tổ tiên nếu nó có con, và giữ tổ tiên của khối "phân cách" kế tiếp.
> - Backspace ở đầu con đầu tiên của một khối cha (vùng từ đầu cha tới đầu con, cả hai offset bằng 0) không nối chữ mà xoá khối cha và đưa các con lên.
> - Nối lại liên kết chỉ đụng các khối quanh chỗ cắt. Chạy thử nhánh Backspace ở trên cho ba lỗi: một bước "chỉ xảy ra khi khối đầu là khối cuối" vẫn chạy và đặt sai `prevSibling`; cha mới lấy từ anh trước nên khi không có anh trước thì các con thành gốc; danh sách con của cha mới còn khối đã xoá và các con bị nối vào cuối.
> - Khối cuối có con được ghi vào danh sách "giữ lại" nhưng vẫn bị xoá, nên con của nó trỏ về một cha không còn.
> - Bản sửa làm cùng các bước xoá, đưa con vào đúng chỗ của cha, rồi dựng lại mọi `prevSibling`/`nextSibling` từ danh sách con.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/tree-remove-range" title="Demo tree remove range" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/tree-remove-range" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/treeRemoveRange.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/treeRemoveRange.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có năm tình huống. Mỗi tình huống in cây trước và sau khi xoá, bảng bốn con trỏ của từng khối, và danh sách chỗ không khớp mà `checkTree` tìm thấy. Chọn "Backspace ở đầu mục con đầu tiên (gốc)": với bản như Draft.js, danh sách báo `C ↔ A` và `L2 ↔ C` không đối xứng, con trỏ soạn thảo nằm ở khối đã xoá. Bật "Dùng bản sửa" để thấy cùng thao tác cho cây sạch. Tình huống đầu (xoá cắt ngang hai khối) cho cùng kết quả ở cả hai bản; tình huống cuối cho thấy con bị bỏ rơi khi khối cuối có con.

## Facebook làm thế nào?

```js
// removeRangeFromContentState (Draft.js, MIT, rút gọn)
let parentAncestors = [];
if (isExperimentalTreeBlock) {
  const endAncestors = getAncestorsKeys(endKey, blockMap);
  if (endBlock.getNextSiblingKey()) parentAncestors.push(...endAncestors);       // khối cuối còn em
  if (!endBlock.getChildKeys().isEmpty()) parentAncestors.push(...endAncestors, endKey); // khối cuối có con
  parentAncestors.push(...getAncestorsKeys(getNextDelimiterBlockKey(endBlock, blockMap), blockMap));
}

const modifiedStart = startBlock.merge({
  text: startBlock.getText().slice(0, startOffset) + endBlock.getText().slice(endOffset),
});

// con trỏ ở đầu con đầu tiên: xoá cha thay vì con
const shouldDeleteParent = isExperimentalTreeBlock && startOffset === 0 && endOffset === 0 &&
  endBlock.getParentKey() === startKey && endBlock.getPrevSiblingKey() == null;

const newBlocks = shouldDeleteParent
  ? Map([[startKey, null]])
  : blockMap.toSeq().skipUntil((_, k) => k === startKey).takeUntil((_, k) => k === endKey)
      .filter((_, k) => parentAncestors.indexOf(k) === -1)
      .concat(Map([[endKey, null]]))
      .map((_, k) => (k === startKey ? modifiedStart : null));

let updated = blockMap.merge(newBlocks).filter(b => !!b);
if (isExperimentalTreeBlock && startBlock !== endBlock) updated = updateBlockMapLinks(updated, startBlock, endBlock, blockMap);
// selectionAfter: anchor = focus = (startKey, startOffset)
```

```js
// updateBlockMapLinks (rút gọn): nối lại quanh chỗ cắt
fix(startKey,  b => ({ next: nextValid(b), prev: prevValid(b) }));
fix(endKey,    b => ({ next: nextValid(b), prev: prevValid(b) }));
ancestors(startKey).forEach(k => fix(k, b => ({ children: b.children.filter(alive), next: nextValid(b), prev: prevValid(b) })));
// "update start block next - can only happen if startBlock == endBlock"
fix(start.next, b => ({ prev: start.prev }));
fix(start.prev, b => ({ next: nextValid(b) }));
fix(end.next,   b => ({ prev: prevValid(b) }));
fix(end.prev,   b => ({ next: end.next }));
ancestors(endKey).forEach(/* như trên */);
nextDelimiters(end).forEach(k => fix(k, b => ({ next: nextValid(b), prev: prevValid(b) })));

if (deleted(start) && alive(end) && end.parent === startKey && end.prev == null) {
  const prevKey = start.prev;
  fix(endKey, b => ({ prev: prevKey }));
  fix(prevKey, b => ({ next: endKey }));
  const newParentKey = prevKey ? blockMap.get(prevKey).getParentKey() : null;
  start.children.forEach(c => fix(c, b => ({ parent: newParentKey })));
  if (newParentKey != null) fix(newParentKey, b => ({ children: blockMap.get(newParentKey).children.concat(start.children) }));
  fix(start.children.find(c => blockMap.get(c).next === null), b => ({ next: start.next }));
}
```

`nextValid`/`prevValid` đi theo chuỗi em (hoặc anh) trong bản *cũ* cho tới khi gặp khối còn sống trong bản *mới*. "Khối phân cách kế tiếp" của một khối là em gần nhất của nó hoặc của tổ tiên gần nhất có em, tức khối gốc hay khối con kế tiếp theo thứ tự đọc khi đi ngược lên cây.

## Bên trong: chạy thử nhánh Backspace

Lấy cây ba khối gốc, khối giữa có hai con:

```
A "aa"
L
  L1 "x"
  L2 "y"
C "cc"
```

Con trỏ ở đầu `L1`, bấm Backspace. Vùng xoá là `(L, 0) → (L1, 0)`: khối đầu là `L`, khối cuối là `L1`, khác nhau. `shouldDeleteParent` đúng, nên chỉ `L` bị xoá. Rồi tới phần nối lại, theo thứ tự trong mã:

1. Bước "start block next": `C.prevSibling = L.prevSibling = A`. Chú thích nói bước này chỉ xảy ra khi khối đầu là khối cuối, nhưng cả hàm chỉ được gọi khi chúng khác nhau, và không có điều kiện nào bọc nó.
2. Nhánh "cha bị xoá": `L1.prevSibling = A`, `A.nextSibling = L1`, `L1` và `L2` nhận cha mới là cha của `A`, tức `null` (gốc). Con cuối `L2` nhận `nextSibling = L.nextSibling = C`.

Kết quả thứ tự đọc đúng (`A, L1, L2, C`) nhưng `L2.nextSibling = C` trong khi `C.prevSibling = A`. Đi xuôi từ `A` qua `L1`, `L2` tới `C`; đi ngược từ `C` thì nhảy thẳng về `A`. Code nào duyệt anh em theo chiều ngược (Shift+mũi tên lên trên danh sách, tìm khối trước để gộp) sẽ thấy hai khối biến mất.

Hai biến thể làm lộ thêm:

- **`L` là con đầu của một khối `X`.** `L` không có anh, nên `newParentKey = null`: `L1`, `L2` thành khối gốc dù chúng nằm giữa con của `X`. Cha mới đáng lẽ là cha của `L`.
- **`L` có anh `A` cùng nằm trong `X`.** Cha mới là `X` (đúng), nhưng `X.children` được lấy từ `blockMap` ngay trước bước sửa, lúc nó vẫn là `[A, L, C]`, rồi nối thêm: kết quả `[A, L, C, L1, L2]`. Vẫn còn `L` đã xoá, và hai con nằm sau `C` dù thứ tự đọc đặt chúng trước.

Cuối cùng `selectionAfter` mà hàm trả về đặt con trỏ ở `(L, 0)`, khối vừa bị xoá. Tôi chưa đọc hết lớp gọi để biết lệnh Backspace có đặt lại con trỏ sau đó hay không, nên chỉ nói được về giá trị hàm này trả.

Chế độ cây được đánh dấu thử nghiệm trong Draft.js, và các trường hợp xoá cắt ngang nhiều khối mà tôi chạy (từ giữa `A` tới giữa `L1`, từ giữa `A` tới giữa `L2`, từ giữa `L1` tới giữa `C`) đều cho cây khớp ở cả hai bản. Lỗi nằm ở nhánh Backspace đầu con, và ở trường hợp khối cuối có con (xem phần Edge case).

## Viết lại

::: spoiler `src/lib/treeRemoveRange.ts`: bản như Draft.js, bản sửa và hàm kiểm tra cây

```ts /**
 * Xoá một vùng chọn trong tài liệu dạng cây khối (mỗi khối có cha, danh sách con, anh trước, em sau),
 * như chế độ cây của Draft.js.
 *
 * - Chữ: khối đầu giữ phần trước điểm đầu, nối với phần sau điểm cuối của khối cuối.
 * - Khối: mọi khối từ sau khối đầu tới hết khối cuối bị xoá, trừ các khối phải giữ vì còn con cháu
 *   nằm ngoài vùng (tổ tiên của khối cuối khi khối cuối còn em, tổ tiên của khối "phân cách" kế tiếp).
 * - Sau khi xoá, các con trỏ cha/con/anh/em quanh chỗ cắt trỏ vào khối không còn, nên phải nối lại.
 * - Trường hợp riêng: Backspace ở đầu con đầu tiên (vùng từ đầu khối cha rỗng tới đầu con đầu) thì
 *   chỉ xoá khối cha và đưa các con lên một bậc.
 *
 * `removeRangeLikeDraft` chuyển gần như từng bước từ removeRangeFromContentState của Draft.js
 * (giấy phép MIT), trên Map thường thay cho Immutable, bỏ phần metadata từng ký tự.
 * `removeRange` là bản sửa: làm các bước xoá như trên rồi dựng lại mọi liên kết anh/em từ danh sách con.
 * `checkTree` liệt kê các con trỏ không khớp, để thấy chỗ khác nhau giữa hai bản.
 */

export interface Block {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prevSibling: string | null;
  nextSibling: string | null;
}

/** Thứ tự chèn của Map là thứ tự tài liệu (cha trước con, duyệt sâu trước). */
export type BlockMap = Map<string, Block>;

export interface Range {
  startKey: string;
  startOffset: number;
  endKey: string;
  endOffset: number;
}

export interface RemoveResult {
  blocks: BlockMap;
  caret: { key: string; offset: number };
}

type Patch = (b: Block) => Block;

function patch(key: string | null | undefined, m: BlockMap, fn: Patch): void {
  if (!key) return;
  const b = m.get(key);
  if (!b) return;
  m.set(key, fn(b));
}

export function ancestorsOf(key: string | null, m: BlockMap): string[] {
  const out: string[] = [];
  if (!key) return out;
  let b = m.get(key);
  while (b && b.parent) {
    out.push(b.parent);
    b = m.get(b.parent);
  }
  return out;
}

/** Khối "phân cách" kế tiếp: em của khối, hoặc em của tổ tiên gần nhất có em. */
export function nextDelimiterKey(block: Block, m: BlockMap): string | null {
  if (block.nextSibling) return block.nextSibling;
  let b = block.parent ? m.get(block.parent) : undefined;
  while (b && !b.nextSibling) b = b.parent ? m.get(b.parent) : undefined;
  return b ? b.nextSibling : null;
}

function delimiterChain(block: Block, m: BlockMap): string[] {
  const out: string[] = [];
  let k = nextDelimiterKey(block, m);
  while (k && m.get(k)) {
    const b = m.get(k)!;
    out.push(k);
    k = b.parent ? nextDelimiterKey(b, m) : null;
  }
  return out;
}

/** Đi theo em trong bản cũ cho tới khối còn tồn tại trong bản mới. */
function nextAlive(b: Block, now: BlockMap, before: BlockMap): string | null {
  let k = before.get(b.key)?.nextSibling ?? null;
  while (k && !now.get(k)) k = before.get(k)?.nextSibling ?? null;
  return k;
}

function prevAlive(b: Block, now: BlockMap, before: BlockMap): string | null {
  let k = before.get(b.key)?.prevSibling ?? null;
  while (k && !now.get(k)) k = before.get(k)?.prevSibling ?? null;
  return k;
}

function relink(now: BlockMap, before: BlockMap): Patch {
  return (b) => ({ ...b, nextSibling: nextAlive(b, now, before), prevSibling: prevAlive(b, now, before) });
}

function relinkWithChildren(now: BlockMap, before: BlockMap): Patch {
  return (b) => ({ ...relink(now, before)(b), children: b.children.filter((c) => now.get(c)) });
}

/** Bước sửa liên kết của Draft.js: chỉ đụng các khối quanh chỗ cắt. */
function updateTreeLikeDraft(afterDelete: BlockMap, start: Block, end: Block, before: BlockMap): BlockMap {
  const e = new Map(afterDelete);
  patch(start.key, e, relink(e, before));
  patch(end.key, e, relink(e, before));
  for (const k of ancestorsOf(start.key, before)) patch(k, e, relinkWithChildren(e, before));
  patch(start.nextSibling, e, (b) => ({ ...b, prevSibling: start.prevSibling }));
  patch(start.prevSibling, e, (b) => ({ ...b, nextSibling: nextAlive(b, e, before) }));
  patch(end.nextSibling, e, (b) => ({ ...b, prevSibling: prevAlive(b, e, before) }));
  patch(end.prevSibling, e, (b) => ({ ...b, nextSibling: end.nextSibling }));
  for (const k of ancestorsOf(end.key, before)) patch(k, e, relinkWithChildren(e, before));
  for (const k of delimiterChain(end, before)) patch(k, e, relink(e, before));

  // Backspace ở đầu con đầu tiên: khối cha đã bị xoá, đưa các con lên
  if (afterDelete.get(start.key) == null && afterDelete.get(end.key) != null && end.parent === start.key && end.prevSibling == null) {
    const prev = start.prevSibling;
    patch(end.key, e, (b) => ({ ...b, prevSibling: prev }));
    patch(prev, e, (b) => ({ ...b, nextSibling: end.key }));
    const prevBlock = prev ? afterDelete.get(prev) : null;
    const newParent = prevBlock ? prevBlock.parent : null; // lấy cha của anh trước, không phải cha của khối bị xoá
    for (const c of start.children) patch(c, e, (b) => ({ ...b, parent: newParent }));
    if (newParent != null) {
      const p = afterDelete.get(newParent)!; // đọc từ bản trước khi sửa: danh sách con vẫn còn khối bị xoá
      patch(newParent, e, (b) => ({ ...b, children: p.children.concat(start.children) }));
    }
    patch(
      start.children.find((c) => afterDelete.get(c)!.nextSibling === null),
      e,
      (b) => ({ ...b, nextSibling: start.nextSibling }),
    );
  }
  return e;
}

function cutText(start: Block, end: Block, r: Range): string {
  return start === end
    ? start.text.slice(0, r.startOffset) + start.text.slice(r.endOffset)
    : start.text.slice(0, r.startOffset) + end.text.slice(r.endOffset);
}

/** Tính tập khối bị xoá (null) và khối đầu đã cắt chữ, giống phần đầu của bản Draft.js. */
function deletions(m: BlockMap, r: Range, tree: boolean): { updates: Map<string, Block | null>; firstChildBackspace: boolean } {
  const start = m.get(r.startKey)!;
  const end = m.get(r.endKey)!;
  const keep: string[] = [];
  if (tree) {
    const up = ancestorsOf(r.endKey, m);
    if (end.nextSibling) keep.push(...up);
    if (end.children.length) keep.push(...up, r.endKey);
    keep.push(...ancestorsOf(nextDelimiterKey(end, m), m));
  }
  const merged: Block = { ...start, text: cutText(start, end, r) };
  const firstChildBackspace =
    tree && r.startOffset === 0 && r.endOffset === 0 && end.parent === r.startKey && end.prevSibling == null;
  const updates = new Map<string, Block | null>();
  if (firstChildBackspace) {
    updates.set(r.startKey, null);
    return { updates, firstChildBackspace };
  }
  let inside = false;
  for (const k of m.keys()) {
    if (k === r.startKey) inside = true;
    if (k === r.endKey) break;
    if (inside && !keep.includes(k)) updates.set(k, null);
  }
  updates.set(r.endKey, null);
  updates.set(r.startKey, merged); // khối đầu luôn còn, mang chữ đã nối
  return { updates, firstChildBackspace };
}

function applyUpdates(m: BlockMap, updates: Map<string, Block | null>): BlockMap {
  const out: BlockMap = new Map();
  for (const [k, b] of m) {
    const u = updates.has(k) ? updates.get(k) : b;
    if (u) out.set(k, u);
  }
  return out;
}

function isCollapsed(r: Range): boolean {
  return r.startKey === r.endKey && r.startOffset === r.endOffset;
}

export function removeRangeLikeDraft(m: BlockMap, r: Range, tree = true): RemoveResult {
  if (isCollapsed(r)) return { blocks: m, caret: { key: r.startKey, offset: r.startOffset } };
  const start = m.get(r.startKey)!;
  const end = m.get(r.endKey)!;
  let out = applyUpdates(m, deletions(m, r, tree).updates);
  if (tree && start !== end) out = updateTreeLikeDraft(out, start, end, m);
  // giống bản gốc: con trỏ đặt ở khối đầu, kể cả khi khối đầu vừa bị xoá (trường hợp Backspace đầu con)
  return { blocks: out, caret: { key: r.startKey, offset: r.startOffset } };
}

/** Bản sửa: xoá như trên, đưa con lên đúng chỗ của cha, rồi dựng lại liên kết anh/em từ danh sách con. */
export function removeRange(m: BlockMap, r: Range, tree = true): RemoveResult {
  if (isCollapsed(r)) return { blocks: m, caret: { key: r.startKey, offset: r.startOffset } };
  const start = m.get(r.startKey)!;
  const { updates, firstChildBackspace } = deletions(m, r, tree);
  let out = applyUpdates(m, updates);
  if (!tree) return { blocks: out, caret: { key: r.startKey, offset: r.startOffset } };

  out = new Map([...out].map(([k, b]) => [k, { ...b, children: [...b.children] }]));
  if (firstChildBackspace) {
    // các con của khối cha bị xoá thế vào đúng vị trí của nó, dưới cha của nó
    for (const c of start.children) patch(c, out, (b) => ({ ...b, parent: start.parent }));
    if (start.parent) {
      patch(start.parent, out, (b) => {
        const i = b.children.indexOf(start.key);
        const children = [...b.children];
        children.splice(i, 1, ...start.children);
        return { ...b, children };
      });
    }
  }
  // khối còn lại mà cha đã mất: gắn lên tổ tiên gần nhất còn sống
  for (const b of out.values()) {
    let p = b.parent;
    while (p && !out.has(p)) p = m.get(p)?.parent ?? null;
    if (p !== b.parent) {
      b.parent = p;
      if (p && !out.get(p)!.children.includes(b.key)) out.get(p)!.children.push(b.key);
    }
  }
  rebuildSiblings(out);
  const caret = out.has(r.startKey)
    ? { key: r.startKey, offset: r.startOffset }
    : { key: start.children[0] ?? r.endKey, offset: 0 };
  return { blocks: out, caret };
}

/** Danh sách con theo thứ tự tài liệu, rồi nối anh/em theo danh sách đó. */
function rebuildSiblings(m: BlockMap): void {
  const order = [...m.keys()];
  const pos = new Map(order.map((k, i) => [k, i]));
  for (const b of m.values()) b.children = b.children.filter((c) => m.has(c)).sort((a, c) => pos.get(a)! - pos.get(c)!);
  const groups: string[][] = [order.filter((k) => m.get(k)!.parent === null)];
  for (const b of m.values()) if (b.children.length) groups.push(b.children);
  for (const g of groups) {
    g.forEach((k, i) => {
      const b = m.get(k)!;
      b.prevSibling = g[i - 1] ?? null;
      b.nextSibling = g[i + 1] ?? null;
    });
  }
}

/** Liệt kê con trỏ hỏng: trỏ vào khối không còn, cha và con không khớp, anh/em không đối xứng. */
export function checkTree(m: BlockMap): string[] {
  const issues: string[] = [];
  for (const b of m.values()) {
    if (b.parent && !m.has(b.parent)) issues.push(`${b.key}: cha ${b.parent} không còn`);
    if (b.parent && m.has(b.parent) && !m.get(b.parent)!.children.includes(b.key)) issues.push(`${b.key}: cha ${b.parent} không liệt kê nó`);
    for (const c of b.children) {
      if (!m.has(c)) issues.push(`${b.key}: con ${c} không còn`);
      else if (m.get(c)!.parent !== b.key) issues.push(`${b.key}: con ${c} lại nhận cha khác`);
    }
    if (new Set(b.children).size !== b.children.length) issues.push(`${b.key}: danh sách con bị trùng`);
    for (const [dir, back] of [
      ['nextSibling', 'prevSibling'],
      ['prevSibling', 'nextSibling'],
    ] as const) {
      const k = b[dir];
      if (!k) continue;
      if (!m.has(k)) issues.push(`${b.key}: ${dir === 'nextSibling' ? 'em' : 'anh'} ${k} không còn`);
      else if (m.get(k)![back] !== b.key) issues.push(`${b.key} ↔ ${k}: liên kết anh/em không đối xứng`);
      else if (m.get(k)!.parent !== b.parent) issues.push(`${b.key} ↔ ${k}: anh/em mà khác cha`);
    }
  }
  return issues;
}

// ---------- dựng cây nhanh cho demo và test ----------

export interface Node {
  key: string;
  text?: string;
  children?: Node[];
}

export function buildTree(nodes: Node[]): BlockMap {
  const m: BlockMap = new Map();
  const walk = (list: Node[], parent: string | null) => {
    list.forEach((n, i) => {
      m.set(n.key, {
        key: n.key,
        text: n.text ?? '',
        parent,
        children: (n.children ?? []).map((c) => c.key),
        prevSibling: list[i - 1]?.key ?? null,
        nextSibling: list[i + 1]?.key ?? null,
      });
      walk(n.children ?? [], n.key);
    });
  };
  walk(nodes, null);
  return m;
}

/** In cây theo thứ tự tài liệu, thụt lề theo độ sâu (độ sâu tính theo con trỏ cha). */
export function printTree(m: BlockMap): string[] {
  return [...m.values()].map((b) => {
    let depth = 0;
    let p = b.parent;
    while (p && depth < 10) {
      depth++;
      p = m.get(p)?.parent ?? null;
    }
    return `${'  '.repeat(depth)}${b.key}${b.text ? ` "${b.text}"` : ''}`;
  });
}
```

:::

## Đi qua code

**Kiểu dữ liệu** là `Map<string, Block>` thường; thứ tự chèn của `Map` là thứ tự đọc, đúng vai trò của `OrderedMap` trong Immutable. Mỗi khối là object bất biến, mọi bước sửa đi qua `patch(key, map, fn)` tạo bản mới, giống `transformBlock`.

**`deletions`** tính tập khối bị xoá đúng như phần đầu của bản gốc: danh sách `keep` (tổ tiên phải giữ), nhánh `firstChildBackspace`, rồi duyệt `m.keys()` từ khối đầu tới trước khối cuối. Khối đầu luôn còn, mang chữ đã nối; khối cuối luôn bị xoá trừ khi nó nằm trong `keep`.

**`removeRangeLikeDraft`** áp các thay đổi rồi gọi `updateTreeLikeDraft`, chuyển từng dòng của `updateBlockMapLinks`, kể cả chỗ đọc `afterDelete.get(newParent)` thay vì bản đang sửa. Giữ nguyên để demo và test chỉ ra đúng chỗ.

**`removeRange`** là bản sửa, ba thay đổi:

1. Ở nhánh Backspace đầu con, các con của khối bị xoá được chèn vào đúng vị trí của nó trong danh sách con của *cha nó* (hoặc thành gốc nếu nó là gốc).
2. Con cháu mất cha vì lý do khác được gắn vào tổ tiên gần nhất còn sống.
3. Thay vì vá vài con trỏ, `rebuildSiblings` đặt lại `prevSibling`/`nextSibling` cho mọi khối từ danh sách con của cha (khối gốc lấy theo thứ tự đọc). Tốn O(n) mỗi lần xoá, đổi lại không còn trường hợp nào quên vá. Con trỏ soạn thảo chuyển sang con đầu khi khối đầu bị xoá.

**`checkTree`** liệt kê các kiểu không khớp: cha không tồn tại, con không tồn tại, cha không liệt kê con, con có cha khác, con bị liệt kê hai lần, anh em không đối xứng hoặc "anh em mà khác cha". Hàm này đáng giữ trong test của bất kỳ trình soạn thảo cây nào.

## Tại sao không làm cách khác?

- **Sao Draft.js vá cục bộ mà không dựng lại?** Tài liệu dùng Immutable, mỗi khối thay đổi là một bản sao. Vá vài khối quanh chỗ cắt rẻ hơn đụng tới mọi khối, và giữ được tham chiếu cũ cho khối không đổi để React bỏ qua render. Bản sửa ở đây cũng chỉ tạo khối mới khi con trỏ thực sự đổi.
- **Sao không lưu cây bằng danh sách con, bỏ hẳn con trỏ anh em?** Đó là cách của ProseMirror và Slate: tài liệu là cây lồng nhau thật, vị trí là đường đi. Draft.js giữ `blockMap` phẳng để không phải viết lại phần lớn mã cũ, nên thêm con trỏ để dựng lại cây.
- **Sao Backspace đầu con lại xoá cha?** Trong danh sách lồng, khối cha thường rỗng (nó chỉ là vỏ). Nối chữ của con vào vỏ rồi xoá con sẽ mất cấu trúc; xoá vỏ và đưa con lên gần với ý người dùng hơn: "bỏ một bậc thụt lề".

## Edge case và cạm bẫy

- **Khối cha không rỗng.** `shouldDeleteParent` không kiểm tra chữ của khối cha. Nếu cha có chữ, Backspace đầu con sẽ xoá luôn chữ đó. Bản sửa giữ đúng điều kiện của Draft.js; nếu trình soạn thảo của bạn cho cha có chữ thì nên thêm điều kiện `start.text === ''`.
- **Khối cuối có con.** Bản gốc đưa khối cuối vào `parentAncestors` để giữ nó, nhưng danh sách giữ chỉ lọc dãy từ khối đầu tới *trước* khối cuối; ngay sau đó `.concat(Map([[endKey, null]]))` xoá khối cuối vô điều kiện. Chạy thử với `B1 "world"` có con `Q`, xoá từ giữa `A` tới giữa `B1`: `B1` biến mất, `Q` còn trỏ `parent: 'B1'`. Bản sửa gắn `Q` lên tổ tiên gần nhất còn sống (`B`).
- **Vùng chọn ngược.** Hàm nhận `start`/`end` đã chuẩn hoá. Selection của trình duyệt có thể ngược chiều; chuẩn hoá trước khi gọi.
- **Khối phân cách ở nhiều tầng.** `delimiterChain` đi lên tới gốc. Cây sâu năm tầng thì năm khối được vá thêm.
- **Metadata từng ký tự.** Bản viết lại bỏ `characterList` (kiểu chữ, entity theo từng ký tự). Bản gốc nối hai danh sách y như nối chữ, có tối ưu khi xoá ở đầu hoặc cuối để giữ cấu trúc dùng chung.

## Dùng trong dự án

Chạy `checkTree` sau mọi thao tác trong chế độ phát triển, và ném lỗi sớm:

```ts
import { checkTree, removeRange, type BlockMap, type Range } from './treeRemoveRange';

export function deleteSelection(doc: BlockMap, sel: Range) {
  const { blocks, caret } = removeRange(doc, sel);
  if (import.meta.env.DEV) {
    const issues = checkTree(blocks);
    if (issues.length) throw new Error('cây hỏng sau khi xoá:\n' + issues.join('\n'));
  }
  return { blocks, caret };
}
```

Nếu bạn đang dùng chế độ cây của Draft.js, hàm kiểm tra này chạy được trên `ContentState` sau khi đổi `blockMap` sang `Map` các object thường: đủ để viết test hồi quy cho nhánh Backspace.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { buildTree, checkTree, printTree, removeRange, removeRangeLikeDraft } from './treeRemoveRange';

const rootCase = () =>
  buildTree([{ key: 'A', text: 'aa' }, { key: 'L', children: [{ key: 'L1', text: 'x' }, { key: 'L2', text: 'y' }] }, { key: 'C', text: 'cc' }]);
const backspace = { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 };

describe('treeRemoveRange', () => {
  it('bản như Draft.js để lại anh em không đối xứng', () => {
    const r = removeRangeLikeDraft(rootCase(), backspace);
    expect(r.blocks.get('C')!.prevSibling).toBe('A');
    expect(r.blocks.get('L2')!.nextSibling).toBe('C');
    expect(checkTree(r.blocks).length).toBeGreaterThan(0);
    expect(r.caret.key).toBe('L');
  });

  it('bản sửa cho cây sạch và con trỏ ở con đầu', () => {
    const r = removeRange(rootCase(), backspace);
    expect(checkTree(r.blocks)).toEqual([]);
    expect(printTree(r.blocks)).toEqual(['A "aa"', 'L1 "x"', 'L2 "y"', 'C "cc"']);
    expect(r.caret).toEqual({ key: 'L1', offset: 0 });
  });

  it('cha nằm trong khối khác: con ở lại đúng chỗ', () => {
    const doc = buildTree([{ key: 'X', children: [{ key: 'A', text: 'a' }, { key: 'L', children: [{ key: 'L1', text: 'x' }] }, { key: 'C', text: 'c' }] }]);
    expect(removeRangeLikeDraft(doc, { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 }).blocks.get('X')!.children).toEqual(['A', 'L', 'C', 'L1']);
    const fixed = removeRange(doc, { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 }).blocks;
    expect(fixed.get('X')!.children).toEqual(['A', 'L1', 'C']);
    expect(checkTree(fixed)).toEqual([]);
  });

  it('khối cuối có con: bản gốc bỏ rơi con, bản sửa gắn lên tổ tiên', () => {
    const doc = buildTree([{ key: 'A', text: 'hello' }, { key: 'B', children: [{ key: 'B1', text: 'world', children: [{ key: 'Q', text: 'q' }] }, { key: 'B2', text: 'zz' }] }]);
    const range = { startKey: 'A', startOffset: 2, endKey: 'B1', endOffset: 3 };
    expect(removeRangeLikeDraft(doc, range).blocks.get('Q')!.parent).toBe('B1');
    const fixed = removeRange(doc, range).blocks;
    expect(fixed.get('Q')!.parent).toBe('B');
    expect(checkTree(fixed)).toEqual([]);
  });

  it('xoá cắt ngang nhiều khối: hai bản như nhau', () => {
    const doc = buildTree([{ key: 'A', text: 'hello' }, { key: 'B', children: [{ key: 'B1', text: 'world' }, { key: 'B2', text: 'zz' }] }, { key: 'C', text: 'cc' }]);
    const range = { startKey: 'A', startOffset: 2, endKey: 'B2', endOffset: 1 };
    expect(printTree(removeRange(doc, range).blocks)).toEqual(printTree(removeRangeLikeDraft(doc, range).blocks));
    expect(printTree(removeRange(doc, range).blocks)).toEqual(['A "hez"', 'C "cc"']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **ProseMirror.** Tài liệu là cây thật, `Transform.delete` tính lại cấu trúc bằng "replace step" có kiểm tra schema, nên không có con trỏ anh em để lệch.
- **Slate.** Cũng là cây; các thao tác gốc (`remove_node`, `merge_node`, `move_node`) được ghi lại để làm lại và cộng tác, và `normalizeNode` sửa cây sau mỗi thao tác.
- **Lexical.** Mỗi node có `__prev`, `__next`, `__parent`, `__first`, `__last`, gần với Draft.js chế độ cây; mọi thay đổi đi qua các hàm của node (`remove`, `insertAfter`) nên con trỏ được nối lại ở một chỗ.
- **`contenteditable` với `execCommand('delete')`.** Trình duyệt tự gộp khối, và mỗi trình duyệt gộp một kiểu; đó là lý do các trình soạn thảo tự giữ mô hình tài liệu.
- Trong series: [#149 dán HTML vào trình soạn thảo](/blogs/facebook-draft-paste-html), [#199 cây lá của khối chữ](/blogs/facebook-draft-block-tree-leaves), [#207 dán lại một đoạn cây block](/blogs/facebook-draft-rekey-block-tree).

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
- **#225 Xoá vùng chọn trong cây khối của Draft.js** (bài này)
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




