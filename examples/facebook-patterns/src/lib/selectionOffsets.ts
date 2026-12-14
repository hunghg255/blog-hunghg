/**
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
