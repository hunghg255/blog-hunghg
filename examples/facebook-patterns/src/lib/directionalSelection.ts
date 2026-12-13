/**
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
