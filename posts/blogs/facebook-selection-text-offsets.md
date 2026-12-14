---
title: 'Học từ Facebook #201: Đổi vùng chọn của trình duyệt thành hai con số, và đổi ngược lại'
description: 'Trình duyệt báo con trỏ bằng "nút nào, offset bao nhiêu trong nút". Một ô nhập ghi lại toàn bộ chữ mỗi lần cập nhật thì các nút cũ biến mất, con trỏ nhảy về đầu. Ô nhập chữ thường của facebook.com giữ con trỏ bằng hai hàm nhỏ: getSelectionOffsets đổi vùng chọn thành "ký tự thứ mấy", setSelectionOffsets đặt lại từ hai số đó. Bài này đọc hai hàm, chỉ ra hai lỗi nhỏ và viết lại.'
date: '2026-12-14T10:10'
series: facebook
seriesOrder: 201
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-selection-text-offsets.png
tags: ['facebook', 'selection', 'contenteditable', 'dom', 'javascript']
---

Một ô nhập dựng trên `contenteditable` có hai cách giữ chữ: để DOM giữ, hoặc giữ chữ trong state rồi ghi vào DOM. Cách thứ hai dễ đồng bộ với phần còn lại của ứng dụng, nhưng mỗi lần ghi `innerText = text`, mọi nút chữ cũ bị thay bằng nút mới. Vùng chọn của trình duyệt trỏ vào nút cũ, nên con trỏ nhảy về đầu ô.

Ô nhập chữ thường `CometPlaintextEditor` của facebook.com (trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) giải quyết bằng hai hàm ngắn. `getSelectionOffsets(root)` đổi vùng chọn thành `{ start, end }`, tính bằng số ký tự từ đầu ô. `setSelectionOffsets(root, { start, end })` làm ngược lại. Hai con số sống sót qua việc ghi lại DOM, còn nút thì không.

> [!TIP]
> **Tóm tắt**
> - **Đọc**: đi qua cây DOM theo thứ tự trước bằng vòng lặp, cộng độ dài các nút chữ. Gặp nút anchor hoặc focus thì ghi lại vị trí. Offset trên một phần tử nghĩa là "sau con thứ k", nên được ghi khi đi ra khỏi con thứ k.
> - **Ghi**: tìm nút chữ chứa ký tự thứ n (ở biên hai nút thì lấy nút trước), tạo `Range`. Vùng chọn ngược dùng `addRange` cho một điểm rồi `extend` tới điểm kia.
> - `start` là offset của anchor, `end` của focus, nên vùng chọn ngược có `start > end`.
> - Chỉ nút chữ được đếm: `<br>` có độ dài 0.
> - Bản gốc có hai chỗ không làm đúng ý: điều kiện đổi chiều khi không có `extend` luôn sai, và vòng tìm nút có thể đi ra ngoài ô. Bản viết lại sửa cả hai.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/selection-offsets" title="Demo selection-offsets" loading="lazy" style="height: 660px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/selection-offsets" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/selectionOffsets.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/selectionOffsets.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bôi đen trong ô (có chữ đậm, chữ nghiêng, span lồng nhau và một thẻ `br`). Dòng dưới ô cho thấy trình duyệt báo gì: nút nào, offset bao nhiêu. Hai ô `start`, `end` cho thấy cùng vùng chọn đó sau khi đổi thành số. Bôi từ phải sang trái thì `start > end`. Nhập hai số rồi bấm "Đặt vùng chọn" để đi chiều ngược lại. Hai nút "Đổi hoa/thường" ghi lại toàn bộ chữ của ô: một nút đặt lại vùng chọn từ hai số đã đọc, nút kia không, và con trỏ nhảy về đầu.

## Facebook làm thế nào?

### Ô nhập dùng hai hàm ở đâu

```js
// CometPlaintextEditor.react (rút gọn)
onSelect = (e) => {
  if (!e.isDefaultPrevented() && root) notify({ ...editorState, selectionOffsets: getSelectionOffsets(root) });
};

syncDomFromState() {
  if (this.hasPendingRead()) return;
  var text = this.props.editorState.text, offsets = this.props.editorState.selectionOffsets;
  if (document.activeElement === root && offsets == null) offsets = getSelectionOffsets(root);
  if (readText() !== text) {
    root.innerText = text;
    if (offsets != null) {
      if (text === "") {
        root.innerText = "\xa0";
        setSelectionOffsets(root, { start: 0, end: 0 });
        document.execCommand("delete", false, null);
      } else setSelectionOffsets(root, offsets);
    }
  }
}

scheduleRead() {   // sau mỗi lần gõ
  this.timer = setTimeout(() => {
    var text = readText();
    if (text !== null && this.props.editorState.text !== text)
      notify({ ...editorState, text, selectionOffsets: getSelectionOffsets(root) });
  }, 0);
}
```

Dòng chảy là: người dùng gõ, trình duyệt sửa DOM, `setTimeout(0)` đọc chữ và vùng chọn vào state. Khi state đổi từ bên ngoài (xoá ô sau khi gửi, chèn chữ), ô ghi lại `innerText` và đặt lại vùng chọn. Trong lúc đang chờ đọc thì không ghi, để không đè lên chữ vừa gõ.

Nhánh chữ rỗng đáng chú ý: ghi một khoảng trắng không ngắt (`\xa0`), đặt con trỏ ở 0, rồi xoá bằng `execCommand("delete")`. Tôi đoán mục đích là để con trỏ nằm trong một nút chữ thật trước khi ô trở về rỗng, vì đặt con trỏ trong một phần tử không có con là chỗ các trình duyệt xử lý khác nhau. Mã không có chú thích, nên đây là suy luận.

### Đọc

```js
// getSelectionOffsets (rút gọn, đổi tên biến)
function getSelectionOffsets(root) {
  var sel = window.getSelection();
  if (sel == null || sel.rangeCount === 0) return null;
  var { anchorNode, anchorOffset, focusNode, focusOffset } = sel;
  var pos = 0, start = -1, end = -1, anchorKids = 0, focusKids = 0, node = root, parent = null;
  outer: while (true) {
    var next = null;
    while (true) {                                   // đi xuống
      if (node === anchorNode && (anchorOffset === 0 || node.nodeType === Node.TEXT_NODE)) start = pos + anchorOffset;
      if (node === focusNode && (focusOffset === 0 || node.nodeType === Node.TEXT_NODE)) end = pos + focusOffset;
      if (node.nodeType === Node.TEXT_NODE) pos += node.nodeValue.length;
      if ((next = node.firstChild) === null) break;
      parent = node; node = next;
    }
    while (true) {                                   // đi lên
      if (node === root) break outer;
      if (parent === anchorNode && ++anchorKids === anchorOffset) start = pos;
      if (parent === focusNode && ++focusKids === focusOffset) end = pos;
      if ((next = node.nextSibling) !== null) break;
      node = parent; parent = node.parentNode;
    }
    node = next;
  }
  return start === -1 || end === -1 ? null : { start, end, isCollapsed: anchorNode === focusNode && anchorOffset === focusOffset };
}
```

### Ghi

```js
// setSelectionOffsets (rút gọn)
function findPoint(root, offset) {
  var n = deepestFirst(root), pos = 0;
  while (n != null) {
    if (n.nodeType === Node.TEXT_NODE) {
      var endPos = pos + n.textContent.length;
      if (pos <= offset && endPos >= offset) return { node: n, offset: offset - pos };
      pos = endPos;
    }
    var after = nextAfter(n);            // anh em kế tiếp, hoặc anh em của tổ tiên
    n = after != null ? deepestFirst(after) : null;
    if (n != null && n.contains(root)) return null;
  }
  return null;
}

function setSelectionOffsets(root, offsets) {
  var sel = window.getSelection(), len = root.textContent.length;
  var start = Math.min(offsets.start, len), end = Math.min(offsets.end, len);
  if (!sel.extend == null && start > end) { [start, end] = [end, start]; }
  var a = findPoint(root, start), b = findPoint(root, end);
  if (a != null && b != null) {
    var range = document.createRange();
    range.setStart(a.node, a.offset);
    sel.removeAllRanges();
    if (start > end) { sel.addRange(range); sel.extend(b.node, b.offset); }
    else { range.setEnd(b.node, b.offset); sel.addRange(range); }
  }
}
```

## Bên trong: hai cách nói về một vị trí

Trình duyệt mô tả một điểm bằng cặp (nút, offset), và offset có hai nghĩa:

- Nếu nút là nút chữ, offset là số ký tự tính từ đầu nút đó.
- Nếu nút là phần tử, offset là số con đứng trước điểm. `(<p>, 2)` là "ngay sau con thứ hai của `<p>`".

Hàm đọc xử lý cả hai trong một lượt đi. Với nút chữ, vị trí là `pos + offset` lúc đi xuống, khi `pos` là tổng độ dài các nút chữ đã qua. Với phần tử và offset k > 0, vị trí là `pos` tại thời điểm vừa đi hết con thứ k, nên phải đếm con lúc đi lên (`++anchorKids === anchorOffset`). Offset 0 trên phần tử thì ghi ngay lúc đi xuống, vì "trước con đầu tiên" là vị trí hiện tại.

Hai vòng `while` lồng trong một nhãn `outer` là cách viết duyệt cây theo thứ tự trước mà không đệ quy và không cần ngăn xếp: đi xuống bằng `firstChild`, đi ngang bằng `nextSibling`, hết anh em thì đi lên bằng `parentNode`. Cây có sâu bao nhiêu cũng không lo tràn ngăn xếp.

Hàm ghi đi theo thứ tự lá (chỉ dừng ở nút không có con), và chỉ chọn nút chữ. Điều kiện `pos <= offset && endPos >= offset` cho phép offset nằm ngay cuối một nút, nên ở biên hai nút, nút **trước** được chọn. Gõ tiếp ở đó, chữ mới đi vào nút trước. Nếu nút trước là `<b>chào</b>` thì chữ mới in đậm, giống cách các trình soạn thảo chữ giàu định dạng thường làm.

### Hai chỗ không làm đúng ý

**`!d.extend == null`**. Toán tử `!` chạy trước `==`, nên biểu thức là `(!d.extend) == null`, tức `true == null` hoặc `false == null`, luôn `false`. Phần đổi chiều không bao giờ chạy. Ý định rõ ràng là "nếu không có `extend` thì đổi thành vùng chọn xuôi". Hậu quả nhỏ vì các trình duyệt hiện nay đều có `Selection.extend`; trên trình duyệt thiếu nó, nhánh `start > end` gọi `sel.extend(...)` và ném lỗi.

**`n.contains(root)`**. Điều kiện dừng này chỉ đúng khi nút tiếp theo là **tổ tiên** của ô. Nhưng `deepestFirst` luôn trả một nút lá, và sau khi đi hết ô, nút tiếp theo thường là nút đứng cạnh ô hoặc con của nó. Vì `offset` đã bị kẹp bằng độ dài chữ, với ô có chữ thì nút đúng luôn được tìm thấy trước khi ra khỏi ô. Với ô **rỗng** và offset 0, vòng lặp đi tiếp ra ngoài và trả về nút chữ đầu tiên phía sau ô. Tôi đã thử điều này trên cây giả: bản gốc trả nút chữ "ngoài" đứng cạnh ô rỗng. Ô nhập của Comet không gặp trường hợp này nhờ nhánh `\xa0` ở trên, nên tôi đoán đây là một lý do của nhánh đó, nhưng không có gì trong mã xác nhận.

## Viết lại

::: spoiler `src/lib/selectionOffsets.ts`: đọc và ghi vùng chọn theo số ký tự

```ts /**
 * Viết lại ý tưởng của `getSelectionOffsets` + `setSelectionOffsets` (facebook.com, ô nhập chữ thường
 * dựng trên contenteditable của Comet): đổi vùng chọn của trình duyệt (nút + offset) thành hai số
 * "ký tự thứ mấy trong ô", và ngược lại.
 * - Đọc: đi qua cây DOM theo thứ tự trước (cha rồi con, trái sang phải) bằng vòng lặp, cộng dồn độ
 *   dài các nút chữ. Gặp nút anchor/focus thì ghi lại vị trí. Offset trên một phần tử (không phải nút
 *   chữ) nghĩa là "sau con thứ k", nên được tính khi đi ra khỏi con thứ k;
 * - ghi: tìm nút chữ chứa ký tự thứ n (ở biên thì lấy nút đứng trước), rồi tạo Range. Vùng chọn
 *   ngược (start > end) dùng `addRange` + `extend` để giữ hướng.
 * Khác bản gốc: nhận cây và vùng chọn qua tham số (kiểm thử được ngoài trình duyệt); khi không có
 * `extend` thì đổi thành vùng chọn xuôi. Bản gốc định làm vậy nhưng điều kiện `!d.extend == null`
 * luôn sai, nên không bao giờ đổi (xem bài). Khi tìm nút, dừng ngay khi đi ra khỏi `root`.
 */

export const TEXT_NODE = 3;

/** Phần của Node mà file này dùng. Node thật của DOM thoả kiểu này. */
export interface MiniNode {
  nodeType: number;
  nodeValue: string | null;
  textContent: string | null;
  firstChild: MiniNode | null;
  nextSibling: MiniNode | null;
  parentNode: MiniNode | null;
  contains(other: MiniNode | null): boolean;
}

export interface SelectionPoints {
  anchorNode: MiniNode | null;
  anchorOffset: number;
  focusNode: MiniNode | null;
  focusOffset: number;
}

export interface Offsets {
  start: number;
  end: number;
  isCollapsed: boolean;
}

/**
 * `start` là offset của anchor, `end` của focus (như bản gốc), nên vùng chọn ngược có start > end.
 * Trả null nếu một đầu nằm ngoài `root`.
 */
export function getOffsets(root: MiniNode, sel: SelectionPoints): Offsets | null {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = sel;
  if (anchorNode == null || focusNode == null) return null;
  let pos = 0;
  let start = -1;
  let end = -1;
  let anchorChildren = 0;
  let focusChildren = 0;
  let node: MiniNode | null = root;
  let parent: MiniNode | null = null;
  outer: for (;;) {
    let next: MiniNode | null;
    // đi xuống: ghi vị trí khi gặp anchor/focus, cộng độ dài nút chữ
    for (;;) {
      if (node === anchorNode && (anchorOffset === 0 || node.nodeType === TEXT_NODE)) start = pos + anchorOffset;
      if (node === focusNode && (focusOffset === 0 || node.nodeType === TEXT_NODE)) end = pos + focusOffset;
      if (node!.nodeType === TEXT_NODE) pos += (node!.nodeValue ?? '').length;
      next = node!.firstChild;
      if (next === null) break;
      parent = node;
      node = next;
    }
    // đi lên: mỗi lần ra khỏi một con của anchor/focus thì đếm con
    for (;;) {
      if (node === root) break outer;
      if (parent === anchorNode && ++anchorChildren === anchorOffset) start = pos;
      if (parent === focusNode && ++focusChildren === focusOffset) end = pos;
      next = node!.nextSibling;
      if (next !== null) break;
      node = parent;
      parent = node?.parentNode ?? null;
    }
    node = next;
  }
  if (start === -1 || end === -1) return null;
  return { start, end, isCollapsed: anchorNode === focusNode && anchorOffset === focusOffset };
}

function deepestFirst(n: MiniNode | null): MiniNode | null {
  while (n != null && n.firstChild != null) n = n.firstChild;
  return n;
}

function nextAfter(n: MiniNode | null): MiniNode | null {
  while (n != null) {
    if (n.nextSibling != null) return n.nextSibling;
    n = n.parentNode;
  }
  return null;
}

/** Nút chữ chứa ký tự thứ `offset` và offset bên trong nút đó. Ở biên giữa hai nút thì lấy nút trước. */
export function findPoint(root: MiniNode, offset: number): { node: MiniNode; offset: number } | null {
  let n = deepestFirst(root);
  let pos = 0;
  while (n != null) {
    if (n.nodeType === TEXT_NODE) {
      const endPos = pos + (n.textContent ?? '').length;
      if (pos <= offset && endPos >= offset) return { node: n, offset: offset - pos };
      pos = endPos;
    }
    const after = nextAfter(n);
    n = after != null ? deepestFirst(after) : null;
    // Bản gốc kiểm tra `n.contains(root)`, chỉ đúng khi n là tổ tiên của root. Nút kế tiếp sau khi ra
    // khỏi root thường là nút bên cạnh, nên bản gốc có thể đi tiếp ra ngoài ô (xem bài).
    if (n != null && !root.contains(n)) return null;
  }
  return null;
}

/** Phần của Selection + Range mà `setOffsets` cần. */
export interface SelectionWriter {
  removeAllRanges(): void;
  /** đặt vùng chọn từ (a) tới (b) */
  addRange(a: { node: MiniNode; offset: number }, b: { node: MiniNode; offset: number }): void;
  /** có thì giữ được hướng ngược */
  extend?: (node: MiniNode, offset: number) => void;
}

export function setOffsets(root: MiniNode, offsets: { start: number; end: number }, sel: SelectionWriter): 'forward' | 'backward' | 'flipped' | 'missing' {
  const len = (root.textContent ?? '').length;
  let start = Math.min(offsets.start, len);
  let end = Math.min(offsets.end, len);
  let flipped = false;
  if (!sel.extend && start > end) {
    [start, end] = [end, start];
    flipped = true;
  }
  const a = findPoint(root, start);
  const b = findPoint(root, end);
  if (a == null || b == null) return 'missing';
  sel.removeAllRanges();
  if (start > end) {
    sel.addRange(a, a);
    sel.extend!(b.node, b.offset);
    return 'backward';
  }
  sel.addRange(a, b);
  return flipped ? 'flipped' : 'forward';
}

/** Bộ chuyển cho trình duyệt thật. */
export function domSelectionWriter(win: Window = window): SelectionWriter {
  const s = win.getSelection();
  if (!s) throw new Error('không có Selection');
  return {
    removeAllRanges: () => s.removeAllRanges(),
    addRange: (a, b) => {
      const r = win.document.createRange();
      r.setStart(a.node as unknown as Node, a.offset);
      r.setEnd(b.node as unknown as Node, b.offset);
      s.addRange(r);
    },
    extend: typeof s.extend === 'function' ? (n, o) => s.extend(n as unknown as Node, o) : undefined,
  };
}

export function readDomSelection(win: Window = window): SelectionPoints | null {
  const s = win.getSelection();
  if (!s || s.rangeCount === 0) return null;
  return { anchorNode: s.anchorNode, anchorOffset: s.anchorOffset, focusNode: s.focusNode, focusOffset: s.focusOffset };
}
```

:::

## Đi qua code

- **`MiniNode`** là phần của `Node` mà hai hàm dùng. `Node` thật thoả kiểu này, nên trong trình duyệt chỉ cần ép kiểu; trong test thì dựng một cây giả vài chục dòng.
- **`getOffsets(root, sel)`** nhận vùng chọn qua tham số thay vì gọi `window.getSelection()`. Phần thân chép gần như nguyên vòng lặp của bản gốc.
- **`findPoint`** dừng bằng `!root.contains(n)`: nút tiếp theo không nằm trong ô thì thôi.
- **`setOffsets`** nhận một `SelectionWriter` (ba hàm `removeAllRanges`, `addRange`, `extend`). Thiếu `extend` thì đổi thành vùng chọn xuôi và trả `'flipped'`; kết quả `'missing'` khi không tìm được điểm. Bản gốc không báo gì.
- **`domSelectionWriter`, `readDomSelection`** nối hai hàm với `Selection` thật. Demo bật ô "Giả lập trình duyệt không có extend" bằng cách bỏ hàm `extend` khỏi writer.

## Tại sao không làm cách khác?

**Lưu chính `Range`.** Range trỏ vào nút; ghi lại `innerText` là nút biến mất, và trình duyệt dời Range về chỗ nút cũ bị gỡ, tức đầu ô. Chỉ số ký tự là thứ duy nhất còn ý nghĩa sau khi ghi lại.

**Dùng `range.toString().length`.** Tạo một Range từ đầu ô tới điểm cần đổi rồi lấy độ dài chuỗi, ngắn hơn nhiều. Nhưng phải làm hai lần (anchor và focus), phải tự biết hướng, và `toString()` của Range nối `data` của các nút chữ, nên kết quả trùng với cách đếm ở đây. Chiều ngược lại (số → nút) thì vẫn phải tự duyệt cây. Viết một lượt duyệt cho cả hai đầu là lựa chọn hợp lý.

**Dùng `TreeWalker` với `SHOW_TEXT`.** Chiều ghi làm được gọn bằng `document.createTreeWalker(root, NodeFilter.SHOW_TEXT)`, và walker tự dừng ở biên của `root`, tránh được lỗi thứ hai. Chiều đọc thì cần cả phần tử (offset tính theo số con), nên bộ lọc chỉ có nút chữ không đủ.

**Đếm theo `innerText`.** `innerText` có `\n` cho `<br>` và cho các khối, đúng với cái người dùng thấy, nhưng muốn đếm theo nó thì phải tái hiện quy tắc dàn trang của trình duyệt. Đếm nút chữ thì đơn giản và nhất quán giữa đọc và ghi.

## Edge case và cạm bẫy

- **Đơn vị của offset khác đơn vị của `text`.** Ô nhập của Comet đọc chữ bằng `innerText` (có `\n` cho mỗi `<br>`) nhưng offset đếm theo nút chữ (`<br>` bằng 0). Nếu state dùng `selectionOffsets` để cắt `text` thì sẽ lệch một ký tự cho mỗi dòng phía trước. Đọc rồi ghi lại thì vẫn đúng, vì cả hai chiều dùng cùng một cách đếm. Tôi không thấy chỗ nào trong ô nhập dùng offset để cắt chuỗi.
- **Một đầu nằm ngoài ô.** Người dùng bôi từ trong ô ra ngoài trang thì một trong hai nút không bao giờ được gặp, hàm trả `null`. Demo kiểm tra `root.contains(anchor)` trước khi đọc.
- **UTF-16.** Độ dài là số đơn vị UTF-16, nên một emoji nhiều đơn vị có thể bị cắt đôi nếu đặt offset vào giữa nó. Offset đọc từ trình duyệt thì luôn hợp lệ; offset tự tính thì nên làm tròn theo grapheme (xem [#55 tách cụm emoji](/blogs/facebook-emoji-segmentation) và [#73 cắt chữ an toàn](/blogs/facebook-autolink-safe-truncate)).
- **Ô rỗng.** Không có nút chữ thì không có chỗ đặt con trỏ; bản viết lại trả `'missing'` thay vì đặt vào nút ngoài ô.
- **Chuẩn hoá DOM của trình duyệt.** Sau khi người dùng xoá hết chữ, có trình duyệt để lại một `<br>` trong ô. `textContent` vẫn rỗng, nhưng ô có con. Hàm đọc vẫn đúng vì nó đếm theo nút chữ.

## Dùng trong dự án

```ts
import { domSelectionWriter, getOffsets, readDomSelection, setOffsets, type MiniNode } from './selectionOffsets';

function replaceText(el: HTMLElement, text: string) {
  const sel = readDomSelection();
  const before = sel && el.contains(sel.anchorNode) ? getOffsets(el as unknown as MiniNode, sel) : null;
  el.textContent = text;
  if (before && document.activeElement === el) setOffsets(el as unknown as MiniNode, before, domSelectionWriter());
}
```

Dùng được cho ô nhập kiểu "chữ thường trên contenteditable" (ô bình luận có tô màu mention, ô chat có emoji ảnh), và cho thứ khác cần nhớ vùng chọn qua một lần vẽ lại: hoàn tác, lưu nháp kèm vị trí con trỏ, đồng bộ con trỏ giữa hai tab.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { findPoint, getOffsets, setOffsets, TEXT_NODE, type MiniNode } from './selectionOffsets';

function mk(nodeType: number, value: string | null, kids: MiniNode[] = []): MiniNode {
  const n: any = { nodeType, nodeValue: value, firstChild: kids[0] ?? null, nextSibling: null, parentNode: null };
  kids.forEach((k: any, i) => {
    k.parentNode = n;
    k.nextSibling = kids[i + 1] ?? null;
  });
  Object.defineProperty(n, 'textContent', { get: () => (nodeType === TEXT_NODE ? value : kids.map((k) => k.textContent).join('')) });
  n.contains = (o: MiniNode | null) => {
    for (let x = o; x; x = x.parentNode) if (x === n) return true;
    return false;
  };
  return n;
}
const T = (s: string) => mk(TEXT_NODE, s);
const E = (...k: MiniNode[]) => mk(1, null, k);

describe('selectionOffsets', () => {
  const t1 = T('Xin ');
  const t2 = T('chào');
  const br = E();
  const t3 = T(' bạn');
  const b = E(t2);
  const root = E(t1, b, br, t3);

  it('offset trên nút chữ và trên phần tử', () => {
    expect(getOffsets(root, { anchorNode: t2, anchorOffset: 1, focusNode: t3, focusOffset: 2 })).toEqual({ start: 5, end: 10, isCollapsed: false });
    // (root, 2) = sau con thứ hai = sau "Xin chào"
    expect(getOffsets(root, { anchorNode: root, anchorOffset: 2, focusNode: root, focusOffset: 2 })).toEqual({ start: 8, end: 8, isCollapsed: true });
  });

  it('ở biên hai nút thì lấy nút trước, br không được đếm', () => {
    expect(findPoint(root, 4)).toEqual({ node: t1, offset: 4 });
    expect(findPoint(root, 8)).toEqual({ node: t2, offset: 4 });
    expect(findPoint(root, 9)).toEqual({ node: t3, offset: 1 });
  });

  it('vùng chọn ngược cần extend, không có thì đổi chiều', () => {
    const calls: string[] = [];
    const w = { removeAllRanges: () => {}, addRange: () => calls.push('add'), extend: () => calls.push('extend') };
    expect(setOffsets(root, { start: 9, end: 2 }, w)).toBe('backward');
    expect(calls).toEqual(['add', 'extend']);
    expect(setOffsets(root, { start: 9, end: 2 }, { removeAllRanges: () => {}, addRange: () => {} })).toBe('flipped');
  });

  it('ô rỗng không đi ra ngoài', () => {
    const empty = E();
    E(empty, T('ngoài'));
    expect(findPoint(empty, 0)).toBeNull();
  });
});
```

:::

## So với thư viện và chuẩn web

- **Selection API.** `getSelection()`, `Range`, `Selection.extend` và `Selection.direction` (mới hơn, cho biết hướng mà không cần so hai đầu). `setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)` đặt được vùng chọn ngược trong một lời gọi, thay cho cặp `addRange` + `extend`.
- **`<input>` và `<textarea>`.** Có sẵn `selectionStart`, `selectionEnd`, `selectionDirection` và `setSelectionRange`, chính là hai con số của bài này. Ô nhập chỉ cần chữ thường mà không cần định dạng thì `<textarea>` là lựa chọn đơn giản hơn.
- **Draft.js, Lexical, ProseMirror.** Đều có lớp đổi giữa điểm DOM và vị trí trong mô hình, nhưng vị trí ở đó là (khối, offset) chứ không phải một số trên cả ô. Draft.js dùng offset key để tìm khối (xem bài gõ bằng bộ gõ bên dưới).
- Trong series: [#196 vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection), [#200 gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition), [#143 thanh công cụ theo vùng chọn](/blogs/facebook-selection-rect-toolbar).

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
- **#201 Vùng chọn thành hai con số** (bài này)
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




