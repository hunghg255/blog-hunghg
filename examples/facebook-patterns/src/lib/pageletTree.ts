/**
 * Vùng trang (pagelet) huỷ theo cây: bản viết lại ý tưởng của PageletSet (Facebook). Viết lại từ đầu.
 * Một vùng huỷ thì mọi vùng nằm trong nó huỷ theo, rồi mới chạy các hàm dọn của chính nó.
 *
 * Để test không cần DOM, "nút" là bất cứ thứ gì có `parent`; `contains(a, b)` đi ngược từ b lên.
 * Trong trình duyệt, truyền `(a, b) => a.contains(b)` và dùng phần tử DOM thật.
 */

export interface TreeNode {
  name: string;
  parent: TreeNode | null;
}

export type Contains<N> = (ancestor: N, node: N) => boolean;

export function containsByParent<N extends { parent: N | null }>(ancestor: N, node: N): boolean {
  for (let p: N | null = node; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

export function node(name: string, parent: TreeNode | null = null): TreeNode {
  return { name, parent };
}

export type Destructor = () => void | (() => void);

/* ---------------- Mô phỏng bản gốc ---------------- */

interface LegacyPagelet<N> {
  id: string;
  root: N | null;
  destructors: Destructor[];
}

/**
 * Mô phỏng PageletSet: vùng con được tìm lúc huỷ bằng cách quét mọi vùng và hỏi DOM xem gốc của nó
 * có nằm trong gốc vùng này không. Hàm dọn chạy theo thứ tự thêm vào, không bắt lỗi.
 */
export class LegacyPageletSet<N> {
  private readonly all = new Map<string, LegacyPagelet<N>>();
  /** Số lần gọi `contains`, để thấy chi phí quét. */
  checks = 0;
  private readonly contains: Contains<N>;
  private readonly onDestroy: (id: string) => void;

  constructor(contains: Contains<N>, onDestroy: (id: string) => void = () => {}) {
    this.contains = contains;
    this.onDestroy = onDestroy;
  }

  getOrCreate(id: string): LegacyPagelet<N> {
    let p = this.all.get(id);
    if (!p) {
      const created: LegacyPagelet<N> = { id, root: null, destructors: [] };
      created.destructors.push(() => this.onDestroy(id));
      this.all.set(id, created);
      p = created;
    }
    return p;
  }

  setRoot(id: string, root: N | null): void {
    this.getOrCreate(id).root = root;
  }

  addDestructor(id: string, fn: Destructor): void {
    this.getOrCreate(id).destructors.push(fn);
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  ids(): string[] {
    return [...this.all.keys()];
  }

  remove(id: string): void {
    const p = this.all.get(id);
    if (!p) return;
    this.all.delete(id);
    this.destroy(p);
  }

  private destroy(p: LegacyPagelet<N>): void {
    const nested: LegacyPagelet<N>[] = [];
    if (p.root) {
      for (const other of this.all.values()) {
        if (other.id === p.id || !other.root) continue;
        this.checks++;
        if (this.contains(p.root, other.root)) nested.push(other);
      }
    }
    for (const child of nested) if (this.all.has(child.id)) this.remove(child.id);
    for (const fn of p.destructors) {
      const after = fn();
      if (after) after();
    }
  }
}

/* ---------------- Bản viết lại ---------------- */

interface Region<N> {
  id: string;
  root: N | null;
  parent: string | null;
  children: Set<string>;
  destructors: Destructor[];
}

export interface DestroyReport {
  /** Các vùng đã huỷ, theo thứ tự huỷ (con trước cha). */
  destroyed: string[];
  /** Lỗi từ hàm dọn; một hàm lỗi không chặn các hàm còn lại. */
  errors: unknown[];
}

/**
 * Quan hệ cha con được chốt khi vùng gắn gốc (hoặc khai báo tường minh), không hỏi lại DOM lúc huỷ.
 * Nhờ vậy vùng con đã bị portal ra chỗ khác vẫn được huỷ theo cha, và huỷ chỉ tốn đúng số vùng bị huỷ.
 */
export class RegionTree<N> {
  private readonly all = new Map<string, Region<N>>();
  private readonly contains: Contains<N>;
  checks = 0;

  constructor(contains: Contains<N>) {
    this.contains = contains;
  }

  /** Tạo vùng. `parent` bỏ trống thì suy ra từ gốc DOM ở `attach`. */
  create(id: string, parent: string | null = null): void {
    if (this.all.has(id)) throw new Error(`Vùng ${id} đã tồn tại`);
    if (parent !== null && !this.all.has(parent)) throw new Error(`Không có vùng cha ${parent}`);
    this.all.set(id, { id, root: null, parent, children: new Set(), destructors: [] });
    if (parent !== null) this.all.get(parent)!.children.add(id);
  }

  /**
   * Gắn gốc. Nếu vùng chưa có cha, tìm vùng có gốc gần nhất chứa gốc này và nhận làm cha.
   * Các vùng mồ côi nằm trong gốc mới cũng được nhận làm con.
   */
  attach(id: string, root: N): void {
    const r = this.get(id);
    r.root = root;
    if (r.parent === null) {
      let best: Region<N> | null = null;
      for (const other of this.all.values()) {
        if (other === r || !other.root || this.isAncestor(r.id, other.id)) continue;
        this.checks++;
        if (this.contains(other.root, root) && (!best || (best.root && this.contains(best.root, other.root)))) best = other;
      }
      if (best) this.link(best.id, r.id);
    }
    for (const other of this.all.values()) {
      if (other === r || other.parent !== null || !other.root || this.isAncestor(other.id, r.id)) continue;
      this.checks++;
      if (this.contains(root, other.root)) this.link(r.id, other.id);
    }
  }

  addDestructor(id: string, fn: Destructor): () => void {
    const list = this.get(id).destructors;
    list.push(fn);
    return () => {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  ids(): string[] {
    return [...this.all.keys()];
  }

  parentOf(id: string): string | null {
    return this.get(id).parent;
  }

  /** Huỷ vùng và mọi vùng con cháu: con trước cha, hàm dọn chạy ngược thứ tự thêm (LIFO). */
  destroy(id: string): DestroyReport {
    const report: DestroyReport = { destroyed: [], errors: [] };
    if (!this.all.has(id)) return report;
    const r = this.all.get(id)!;
    if (r.parent !== null) this.all.get(r.parent)?.children.delete(id);
    this.destroyRec(r, report);
    return report;
  }

  private destroyRec(r: Region<N>, report: DestroyReport) {
    this.all.delete(r.id);
    for (const childId of [...r.children]) {
      const child = this.all.get(childId);
      if (child) this.destroyRec(child, report);
    }
    for (let i = r.destructors.length - 1; i >= 0; i--) {
      try {
        const after = r.destructors[i]();
        if (typeof after === 'function') after();
      } catch (err) {
        report.errors.push(err);
      }
    }
    report.destroyed.push(r.id);
  }

  private get(id: string): Region<N> {
    const r = this.all.get(id);
    if (!r) throw new Error(`Không có vùng ${id}`);
    return r;
  }

  private link(parent: string, child: string) {
    const c = this.get(child);
    if (c.parent !== null) this.all.get(c.parent)?.children.delete(child);
    c.parent = parent;
    this.get(parent).children.add(child);
  }

  /** `a` có phải tổ tiên (theo cây vùng) của `b` không. */
  private isAncestor(a: string, b: string): boolean {
    for (let p = this.all.get(b)?.parent ?? null; p !== null; p = this.all.get(p)?.parent ?? null) if (p === a) return true;
    return false;
  }
}
