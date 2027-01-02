/**
 * Danh sách "N dòng mới nhất" tự cập nhật bằng cách phát lại thay đổi, không truy vấn lại.
 * Theo ý tưởng MessageHistoryView.replay của Telegram iOS (submodules/Postbox). Viết lại từ đầu.
 */
export interface Row {
  id: number;
  tag: number;
}
export type Change<T extends Row> = { type: 'put'; row: T } | { type: 'remove'; id: number };

/** Kho dữ liệu: các dòng xếp theo id tăng dần. Đếm số dòng đã phải đọc. */
export class Table<T extends Row> {
  rows: T[] = [];
  reads = 0;

  /** Vị trí đầu tiên có id >= `id`. */
  private seek(id: number) {
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle].id < id) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** Ghi vào kho, trả lại chính danh sách thay đổi để phát cho các view. */
  commit(changes: Change<T>[]) {
    for (const change of changes) {
      const id = change.type === 'put' ? change.row.id : change.id;
      const at = this.seek(id);
      const exists = this.rows[at]?.id === id;
      if (change.type === 'put') this.rows.splice(at, exists ? 1 : 0, change.row);
      else if (exists) this.rows.splice(at, 1);
    }
    return changes;
  }

  /** Đọc lùi từ ngay trước `before`, tối đa `limit` dòng khớp. */
  fetch(match: (row: T) => boolean, before: number, limit: number) {
    const found: T[] = [];
    for (let i = this.seek(before) - 1; i >= 0 && found.length < limit; i--) {
      this.reads++;
      if (match(this.rows[i])) found.push(this.rows[i]);
    }
    return found;
  }
}

export class LiveView<T extends Row> {
  /** mới nhất đứng đầu */
  rows: T[] = [];
  /** mọi dòng khớp có id >= floor đều đang nằm trong `rows`; dưới mốc này thì view không biết gì */
  private floor = Infinity;

  constructor(
    private table: Table<T>,
    private match: (row: T) => boolean,
    private limit: number,
  ) {
    this.fill();
  }

  /** Gọi sau khi kho đã ghi xong. Trả về true nếu danh sách đổi. */
  replay(changes: Change<T>[]) {
    let changed = false;
    for (const change of changes) {
      const id = change.type === 'put' ? change.row.id : change.id;
      if (id < this.floor) continue; // ngoài khung nhìn, không liên quan
      const at = this.find(id);
      const shown = this.rows[at]?.id === id;
      const wanted = change.type === 'put' && this.match(change.row);
      if (!shown && !wanted) continue;
      this.rows.splice(at, shown ? 1 : 0, ...(wanted ? [change.row] : []));
      changed = true;
    }
    if (this.rows.length > this.limit) {
      this.rows.length = this.limit;
      this.floor = this.rows[this.limit - 1].id;
    }
    this.fill();
    return changed;
  }

  /** Chỉ chạm tới kho khi bị hụt, và chỉ xin đúng số dòng thiếu. */
  private fill() {
    const missing = this.limit - this.rows.length;
    if (!missing || this.floor === -Infinity) return;
    const older = this.table.fetch(this.match, this.floor, missing);
    this.rows.push(...older);
    this.floor = older.length < missing ? -Infinity : this.rows[this.rows.length - 1].id;
  }

  private find(id: number) {
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle].id > id) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
