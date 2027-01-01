/**
 * Mỗi dòng trong danh sách có phần nhẹ (kích thước, chữ) giữ mãi, và phần nặng (ảnh đã giải mã) chỉ giữ quanh
 * vùng đang xem. Theo ý tưởng registerHeavyViewPart / unloadHeavyViewParts của Telegram Desktop. Viết lại từ đầu.
 */
export interface HeavyRow {
  top: number;
  bottom: number;
  /** thả phần nặng. Chiều cao không được đổi. */
  unload(): void;
}

export class HeavyParts<Row extends HeavyRow> {
  /** CHỈ những dòng đang giữ thứ gì nặng, không phải cả danh sách */
  private heavy = new Set<Row>();
  private pages: number;

  /** pages: giữ thêm bao nhiêu màn hình ở mỗi phía */
  constructor(pages = 2) {
    this.pages = pages;
  }

  get size() {
    return this.heavy.size;
  }

  /** Dòng tự báo khi nó vừa nạp phần nặng. */
  register(row: Row) {
    this.heavy.add(row);
  }
  forget(row: Row) {
    this.heavy.delete(row);
  }

  /** Gọi khi cuộn. Chi phí theo số dòng đang nặng, không theo độ dài danh sách. */
  scrolled(top: number, bottom: number) {
    const margin = this.pages * (bottom - top);
    for (const row of this.heavy) {
      if (row.bottom >= top - margin && row.top <= bottom + margin) continue;
      this.heavy.delete(row);
      row.unload();
    }
  }

  clear() {
    for (const row of this.heavy) row.unload();
    this.heavy.clear();
  }
}
