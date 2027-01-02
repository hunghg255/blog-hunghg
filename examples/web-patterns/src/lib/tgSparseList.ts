/**
 * Danh sách rất dài mà chỉ biết vài cột mốc: cuộn tới đâu tải chỗ đó, không tải phần ở giữa. Theo ý tưởng
 * SparseMessageList và SparseItemGrid của Telegram iOS. Viết lại từ đầu.
 */
export interface Landmark {
  index: number;
  /** mốc thời gian, để ghi nhãn cho thanh cuộn khi chưa có dữ liệu */
  date: number;
}

export class SparseList<T extends { date: number }> {
  private items = new Map<number, T>();
  private landmarks: Landmark[];
  private loading: [from: number, to: number] | undefined;
  private load: (from: number, to: number) => Promise<T[]>;
  private page: number;
  readonly count: number;
  onChange: () => void = () => {};
  stats = { requests: 0, loaded: 0 };

  /** landmarks: xếp theo index tăng dần, server trả một lần lúc mở */
  constructor(count: number, landmarks: Landmark[], load: (from: number, to: number) => Promise<T[]>, page = 90) {
    this.count = count;
    this.landmarks = landmarks;
    this.load = load;
    this.page = page;
  }

  at(index: number) {
    return this.items.get(index);
  }

  /** Ngày của một ô bất kỳ: của chính nó nếu đã tải, không thì nội suy giữa hai cột mốc gần nhất. */
  dateAt(index: number) {
    const item = this.items.get(index);
    if (item) return item.date;
    let low = 0;
    let high = this.landmarks.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.landmarks[middle].index <= index) low = middle;
      else high = middle - 1;
    }
    const before = this.landmarks[low];
    const after = this.landmarks[low + 1];
    if (!after || index <= before.index) return before.date;
    return before.date + ((after.date - before.date) * (index - before.index)) / (after.index - before.index);
  }

  /**
   * Gọi mỗi khi vùng nhìn thấy đổi. Một lúc chỉ có một yêu cầu. Yêu cầu xong thì hỏi lại vùng nhìn thấy
   * LÚC ĐÓ, nên kéo thanh cuộn vèo qua mười năm không sinh ra một hàng đợi dài.
   */
  async need(visible: () => [from: number, to: number]): Promise<void> {
    if (this.loading) return;
    const [from, to] = visible();
    let hole = Math.max(0, from);
    while (hole < to && this.items.has(hole)) hole++;
    if (hole >= Math.min(to, this.count)) return;
    // tải dư ra hai bên chỗ trống, dừng khi chạm phần đã có
    let start = hole;
    let end = hole + 1;
    while (end - start < this.page && (start > 0 || end < this.count)) {
      const left = start > 0 && !this.items.has(start - 1);
      const right = end < this.count && !this.items.has(end);
      if (!left && !right) break;
      if (right) end++;
      if (left && end - start < this.page) start--;
    }
    this.loading = [start, end];
    this.stats.requests++;
    try {
      const items = await this.load(start, end);
      items.forEach((item, i) => this.items.set(start + i, item));
      this.stats.loaded += items.length;
    } finally {
      this.loading = undefined;
    }
    this.onChange();
    return this.need(visible);
  }
}

/** Lưới ô vuông đều nhau: vị trí của ô thứ một triệu cũng chỉ là một phép nhân. */
export function visibleRange(scrollTop: number, height: number, cell: number, columns: number, count: number): [number, number] {
  const first = Math.max(0, Math.floor(scrollTop / cell)) * columns;
  const last = Math.ceil((scrollTop + height) / cell) * columns;
  return [Math.min(first, count), Math.min(last, count)];
}
