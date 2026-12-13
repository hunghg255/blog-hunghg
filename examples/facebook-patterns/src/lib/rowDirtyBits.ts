/**
 * Nguồn dữ liệu bất biến cho danh sách có nhóm (section): mỗi lần đổi dữ liệu tạo một bản mới,
 * và bản mới tính sẵn một "dirty bit" cho từng hàng bằng cách so với bản cũ.
 *
 * - Hàng bẩn khi: nhóm của nó mới xuất hiện, hoặc id hàng mới xuất hiện trong nhóm, hoặc
 *   `rowHasChanged(cũ, mới)` trả true. Header nhóm bẩn khi nhóm mới, hoặc `sectionHeaderHasChanged`.
 * - Danh sách khi vẽ chỉ render lại hàng bẩn; hàng sạch giữ nguyên kết quả lần trước
 *   (bản web của Facebook bọc mỗi hàng trong một component có shouldComponentUpdate = dirty bit).
 * - Có các hàm đổi chỉ số phẳng → id hàng / id nhóm, đếm hàng, độ dài từng nhóm.
 *
 * Bẫy được mô phỏng trong `renderRows`: dirty bit tính theo ID hàng, nhưng nếu key React tính
 * theo VỊ TRÍ (bản web dùng `section_row`), chèn một hàng lên đầu làm các hàng sạch phía dưới
 * nhận key của hàng khác mà không render lại, nên màn hình hiện nội dung cũ.
 *
 * Port gần từ ListViewDataSource của React Native (giấy phép MIT, © Meta Platforms, Inc. and
 * affiliates), viết lại bằng TypeScript, bỏ invariant/warning.
 */

export type Blob<T> = Record<string, Record<string, T>>;

export interface DataSourceOptions<T, H = unknown> {
  rowHasChanged: (prev: T, next: T) => boolean;
  sectionHeaderHasChanged?: (prev: H, next: H) => boolean;
  getRowData?: (blob: Blob<T>, sectionId: string, rowId: string) => T;
  getSectionHeaderData?: (blob: Blob<T>, sectionId: string) => H;
}

function toSet(ids: readonly string[]): Set<string> {
  return new Set(ids);
}

export class RowDataSource<T, H = unknown> {
  sectionIdentities: string[] = [];
  rowIdentities: string[][] = [];
  private blob: Blob<T> | null = null;
  private dirtyRows: boolean[][] = [];
  private dirtySections: boolean[] = [];
  private rowCount = 0;
  private opts: Required<Omit<DataSourceOptions<T, H>, 'sectionHeaderHasChanged'>> & {
    sectionHeaderHasChanged?: (prev: H, next: H) => boolean;
  };

  constructor(opts: DataSourceOptions<T, H>) {
    if (typeof opts?.rowHasChanged !== 'function') throw new Error('rowHasChanged là bắt buộc');
    this.opts = {
      rowHasChanged: opts.rowHasChanged,
      sectionHeaderHasChanged: opts.sectionHeaderHasChanged,
      getRowData: opts.getRowData ?? ((b, s, r) => b[s][r]),
      getSectionHeaderData: opts.getSectionHeaderData ?? ((b, s) => b[s] as unknown as H),
    };
  }

  /** Danh sách một nhóm: `rows` là object id → dữ liệu (thứ tự theo `rowIds` nếu có). */
  cloneWithRows(rows: Record<string, T>, rowIds?: string[]): RowDataSource<T, H> {
    if (!this.opts.sectionHeaderHasChanged) this.opts.sectionHeaderHasChanged = () => false;
    return this.cloneWithRowsAndSections({ s1: rows }, ['s1'], rowIds ? [rowIds] : undefined);
  }

  cloneWithRowsAndSections(blob: Blob<T>, sectionIds?: string[], rowIds?: string[][]): RowDataSource<T, H> {
    if (typeof this.opts.sectionHeaderHasChanged !== 'function') throw new Error('cần sectionHeaderHasChanged khi có nhiều nhóm');
    if (sectionIds && rowIds && sectionIds.length !== rowIds.length) throw new Error('sectionIds và rowIds phải cùng độ dài');
    const next = new RowDataSource<T, H>(this.opts);
    next.blob = blob;
    next.sectionIdentities = sectionIds ?? Object.keys(blob);
    next.rowIdentities = rowIds ?? next.sectionIdentities.map((s) => Object.keys(blob[s]));
    next.rowCount = next.rowIdentities.reduce((n, r) => n + r.length, 0);
    next.computeDirty(this.blob, this.sectionIdentities, this.rowIdentities);
    return next;
  }

  private computeDirty(prevBlob: Blob<T> | null, prevSections: string[], prevRows: string[][]) {
    const prevSectionSet = toSet(prevSections);
    const prevRowSets = new Map<string, Set<string>>();
    prevSections.forEach((s, i) => prevRowSets.set(s, toSet(prevRows[i])));
    const { rowHasChanged, getRowData, getSectionHeaderData, sectionHeaderHasChanged } = this.opts;
    this.dirtySections = [];
    this.dirtyRows = [];
    this.sectionIdentities.forEach((s, si) => {
      let dirty = !prevSectionSet.has(s);
      if (!dirty && sectionHeaderHasChanged) dirty = sectionHeaderHasChanged(getSectionHeaderData(prevBlob!, s), getSectionHeaderData(this.blob!, s));
      this.dirtySections.push(!!dirty);
      this.dirtyRows[si] = this.rowIdentities[si].map((r) => {
        if (!prevSectionSet.has(s) || !prevRowSets.get(s)!.has(r)) return true;
        return !!rowHasChanged(getRowData(prevBlob!, s, r), getRowData(this.blob!, s, r));
      });
    });
  }

  getRowCount() {
    return this.rowCount;
  }
  getRowAndSectionCount() {
    return this.rowCount + this.sectionIdentities.length;
  }
  rowShouldUpdate(sectionIndex: number, rowIndex: number): boolean {
    return this.dirtyRows[sectionIndex][rowIndex];
  }
  sectionHeaderShouldUpdate(sectionIndex: number): boolean {
    return this.dirtySections[sectionIndex];
  }
  getRowData(sectionIndex: number, rowIndex: number): T {
    return this.opts.getRowData(this.blob!, this.sectionIdentities[sectionIndex], this.rowIdentities[sectionIndex][rowIndex]);
  }
  getSectionLengths() {
    return this.rowIdentities.map((r) => r.length);
  }
  /** Chỉ số phẳng (đếm qua mọi nhóm) → id hàng. */
  getRowIDForFlatIndex(index: number): string | null {
    let i = index;
    for (let s = 0; s < this.sectionIdentities.length; s++) {
      if (i >= this.rowIdentities[s].length) i -= this.rowIdentities[s].length;
      else return this.rowIdentities[s][i];
    }
    return null;
  }
  getSectionIDForFlatIndex(index: number): string | null {
    let i = index;
    for (let s = 0; s < this.sectionIdentities.length; s++) {
      if (i >= this.rowIdentities[s].length) i -= this.rowIdentities[s].length;
      else return this.sectionIdentities[s];
    }
    return null;
  }
}

export interface RenderedRow {
  key: string;
  shown: string;
  /** Có chạy render cho hàng này ở lượt này không. */
  rendered: boolean;
  /** Nội dung đúng lẽ ra phải hiện. */
  expected: string;
}

/**
 * Mô phỏng cách React xử lý danh sách: hàng có key đã tồn tại và dirty bit = false thì giữ nguyên
 * nội dung cũ (shouldComponentUpdate trả false). `keyBy: 'position'` giống bản web của Facebook,
 * `'id'` giống React Native gốc.
 */
export function renderRows<T>(
  ds: RowDataSource<T>,
  previous: Map<string, string>,
  show: (row: T) => string,
  keyBy: 'position' | 'id',
): { rows: RenderedRow[]; next: Map<string, string> } {
  const rows: RenderedRow[] = [];
  const next = new Map<string, string>();
  ds.sectionIdentities.forEach((sid, si) => {
    ds.rowIdentities[si].forEach((rid, ri) => {
      const key = keyBy === 'position' ? `${si}_${ri}` : `${sid}_${rid}`;
      const expected = show(ds.getRowData(si, ri));
      const had = previous.has(key);
      const rendered = !had || ds.rowShouldUpdate(si, ri);
      const shown = rendered ? expected : previous.get(key)!;
      next.set(key, shown);
      rows.push({ key, shown, rendered, expected });
    });
  });
  return { rows, next };
}
