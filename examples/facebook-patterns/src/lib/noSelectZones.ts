/**
 * Chặn bôi đen chữ theo vùng: vùng nào chặn, vùng nào mở lại, quyết định theo tổ tiên gần nhất.
 * Dùng cho thanh kéo, bảng kéo cột, danh sách kéo thả, nơi nhấn giữ chuột không nên bôi xanh cả trang.
 *
 * Viết lại từ FBNoSelect của Facebook. Bản gốc giữ hai bảng đếm class (chặn và mở lại) cùng danh sách
 * thẻ luôn được chọn (input, select, textarea, object, embed), nghe `selectstart` trên document và
 * đi ngược cây DOM từ phần tử bị bấm: tầng nào có class chặn thì chặn, có class mở thì cho, gặp thẻ
 * trong danh sách thì cho. `legacy: true` giữ đúng cách đó: không miễn `contenteditable`, dừng ở ranh
 * giới shadow DOM, gọi gỡ hai lần là trừ hai lần.
 */

/** Phần tối thiểu của một nút DOM mà bộ quyết định cần, để test không cần trình duyệt. */
export interface NodeLike {
  nodeType?: number;
  tagName?: string;
  classList?: { contains(c: string): boolean };
  isContentEditable?: boolean;
  parentNode?: NodeLike | null;
  /** Có ở ShadowRoot: phần tử chủ. */
  host?: NodeLike;
}

export interface Decision {
  blocked: boolean;
  /** Lý do ngắn, kèm tầng quyết định tính từ phần tử bị bấm (0 là chính nó). */
  reason: string;
  depth: number;
}

const DEFAULT_FREE_TAGS = ['input', 'select', 'textarea', 'object', 'embed'];

export class SelectionGuard {
  private block = new Map<string, number>();
  private unblock = new Map<string, number>();
  private freeTags = new Set(DEFAULT_FREE_TAGS);
  private readonly legacy: boolean;

  constructor(options: { legacy?: boolean } = {}) {
    this.legacy = !!options.legacy;
  }

  private add(table: Map<string, number>, cls: string): () => void {
    table.set(cls, (table.get(cls) ?? 0) + 1);
    let released = false;
    return () => {
      if (released && !this.legacy) return;
      released = true;
      const n = table.get(cls) ?? 0;
      if (n <= 1) table.delete(cls);
      else table.set(cls, n - 1);
    };
  }

  /** Thêm một vùng chặn theo class. Trả hàm gỡ; nhiều chủ cùng class thì đếm. */
  addBlockClass(cls: string): () => void {
    return this.add(this.block, cls);
  }

  addUnblockClass(cls: string): () => void {
    return this.add(this.unblock, cls);
  }

  addFreeTag(tag: string): void {
    this.freeTags.add(tag.toLowerCase());
  }

  /** Số chủ đang giữ một class chặn (để demo và test). */
  blockCount(cls: string): number {
    return this.block.get(cls) ?? 0;
  }

  private parentOf(node: NodeLike): NodeLike | null {
    if (node.parentNode) return node.parentNode;
    // Bản mới đi qua ranh giới shadow DOM: ShadowRoot không có parentNode nhưng có host.
    return this.legacy ? null : (node.host ?? null);
  }

  explain(target: NodeLike | null): Decision {
    let depth = 0;
    for (let n = target; n; n = this.parentOf(n), depth++) {
      if (n.nodeType === 9) break; // document
      const list = n.classList;
      if (list) {
        for (const c of this.block.keys()) if (list.contains(c)) return { blocked: true, reason: `class chặn "${c}"`, depth };
        for (const c of this.unblock.keys()) if (list.contains(c)) return { blocked: false, reason: `class mở "${c}"`, depth };
      }
      const tag = n.tagName?.toLowerCase();
      if (tag && this.freeTags.has(tag)) return { blocked: false, reason: `thẻ <${tag}>`, depth };
      if (!this.legacy && n.isContentEditable) return { blocked: false, reason: 'vùng soạn thảo (contenteditable)', depth };
    }
    return { blocked: false, reason: 'không có quy tắc nào', depth };
  }

  shouldBlock(target: NodeLike | null): boolean {
    return this.explain(target).blocked;
  }

  /**
   * Gắn vào một gốc (document hoặc phần tử): chặn `selectstart` khi cần.
   * Quyết định một lần cho mỗi lần nhấn chuột, như bản gốc: trình duyệt có thể phát
   * `selectstart` nhiều lần trong một lần kéo.
   */
  install(root: Document | HTMLElement): () => void {
    let decided: boolean | null = null;
    const reset = () => {
      decided = null;
    };
    const onSelectStart = (e: Event) => {
      if (decided === null) {
        const path = e.composedPath?.() ?? [];
        const target = (this.legacy ? e.target : (path[0] ?? e.target)) as NodeLike | null;
        decided = this.shouldBlock(target);
      }
      if (decided) e.preventDefault();
    };
    root.addEventListener('selectstart', onSelectStart);
    root.addEventListener('pointerdown', reset, true);
    root.addEventListener('pointerup', reset, true);
    // Bôi đen bằng phím (Shift + mũi tên) không có lần nhấn chuột nào để xoá quyết định cũ.
    if (!this.legacy) root.addEventListener('keydown', reset, true);
    return () => {
      root.removeEventListener('keydown', reset, true);
      root.removeEventListener('selectstart', onSelectStart);
      root.removeEventListener('pointerdown', reset, true);
      root.removeEventListener('pointerup', reset, true);
    };
  }
}
